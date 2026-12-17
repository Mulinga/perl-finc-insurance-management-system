// POST /functions/v1/payments-status
// Body: { reference: string }
// Returns the stored status. If still pending, asks Daraja and updates once.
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
    const reference = parsed.data.reference;

    const { data: p } = await caller.admin
      .from("payments")
      .select("id, payment_status, needs_review, checkout_request_id, transaction_reference")
      .eq("reference", reference)
      .maybeSingle();
    if (!p) return json({ error: "Payment not found" }, 404);

    const stored = { status: toApiStatus(p), reference, receipt: p.transaction_reference ?? null };
    // Already final, flagged for review, or no Daraja request to check yet
    if (p.payment_status !== "pending" || p.needs_review || !p.checkout_request_id) return json(stored);

    try {
      const q = await stkQuery(p.checkout_request_id);
      if (q.state === "pending") return json(stored);

      // Only a pending, unreviewed payment can change, so repeat checks cannot overwrite a final state
      await caller.admin
        .from("payments")
        .update(q.state === "paid"
          ? { payment_status: "confirmed", payment_date: new Date().toISOString(), provider_response: q.raw }
          : { payment_status: "failed", provider_response: q.raw })
        .eq("id", p.id).eq("payment_status", "pending").eq("needs_review", false);
      // The M-Pesa receipt number arrives later with the callback
      return json({ status: q.state, reference, receipt: null });
    } catch (e) {
      console.error(correlationId, "stk query failed", (e as Error).message);
      return json(stored);
    }
  } catch (e) {
    console.error(correlationId, "payments-status error", (e as Error).message);
    return json({ error: "Something went wrong", correlationId }, 500);
  }
});
