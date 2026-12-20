// POST /functions/v1/payments-status
// Returns provider status without treating an un-reconciled payment as verified.
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireStaff } from "../_shared/auth.ts";
import { stkQuery } from "../_shared/daraja.ts";
import { CheckPaymentRequest } from "../_shared/schemas/payments.ts";
import { toApiStatus } from "../_shared/payment-status.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const correlationId = crypto.randomUUID();
  try {
    const caller = await requireStaff(req);
    if (!caller) return json({ error: "Unauthorized" }, 401);
    const parsed = CheckPaymentRequest.safeParse(await req.json());
    if (!parsed.success) return json({ error: "Invalid request" }, 400);

    const { data: payment, error } = await caller.admin.from("payments")
      .select("id, payment_status, verification_status, needs_review, checkout_request_id, transaction_reference")
      .eq("reference", parsed.data.reference).maybeSingle();
    if (error) {
      console.error(correlationId, "payment lookup failed", error.message);
      return json({ error: "Could not check payment" }, 500);
    }
    if (!payment) return json({ error: "Payment not found" }, 404);

    const stored = {
      status: toApiStatus(payment),
      reference: parsed.data.reference,
      receipt: payment.transaction_reference ?? null,
    };
    if (payment.payment_status !== "pending" || payment.needs_review || !payment.checkout_request_id) {
      return json(stored);
    }

    try {
      const result = await stkQuery(payment.checkout_request_id);
      if (result.state === "pending") return json(stored);

      if (result.state === "failed") {
        await caller.admin.from("payments").update({
          payment_status: "failed",
          provider_response: result.raw,
        }).eq("id", payment.id).eq("payment_status", "pending").eq("needs_review", false);
        return json({ status: "failed", reference: parsed.data.reference, receipt: null });
      }

      // Daraja query confirms the request, but the callback's amount and receipt are
      // still required before the payment can be verified and a policy can be issued.
      await caller.admin.from("payments").update({
        payment_status: "confirmed",
        provider_response: result.raw,
      }).eq("id", payment.id).eq("payment_status", "pending").eq("needs_review", false);
      return json({ status: "unknown", reference: parsed.data.reference, receipt: null });
    } catch (e) {
      console.error(correlationId, "stk query failed", (e as Error).message);
      return json(stored);
    }
  } catch (e) {
    console.error(correlationId, "payments-status error", (e as Error).message);
    return json({ error: "Something went wrong", correlationId }, 500);
  }
});
