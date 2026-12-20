// POST /functions/v1/payments-initiate
// Body: { clientId, phone, amount, quotationId?, policyId? }
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireStaff } from "../_shared/auth.ts";
import { normalisePhone, stkPush } from "../_shared/daraja.ts";
import { StartPaymentRequest } from "../_shared/schemas/payments.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const correlationId = crypto.randomUUID();
  try {
    const caller = await requireStaff(req);
    if (!caller) return json({ error: "Unauthorized" }, 401);

    const parsed = StartPaymentRequest.safeParse(await req.json());
    if (!parsed.success) return json({ error: "Invalid request" }, 400);

    const phone = normalisePhone(parsed.data.phone);
    if (!phone) return json({ error: "Enter a Kenyan number, e.g. 0712345678" }, 400);

    // Create the pending payment with a unique reference BEFORE calling Daraja
    const reference = `PAY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const { data: payment, error } = await caller.admin
      .from("payments")
      .insert({
        client_id: parsed.data.clientId,
        quotation_id: parsed.data.quotationId ?? null,
        policy_id: parsed.data.policyId ?? null,
        amount: parsed.data.amount,
        payment_method: "mpesa",
        payment_status: "pending",
        mpesa_channel: "stk",
        phone,
        reference,
        recorded_by: caller.user.id,
      })
      .select("id")
      .single();
    if (error) {
      console.error(correlationId, "insert failed", error.message);
      // 23503 = the client, quotation or policy id does not exist
      return json({ error: error.code === "23503" ? "Unknown client, quotation or policy" : "Could not create payment" },
        error.code === "23503" ? 400 : 500);
    }

    const stk = await stkPush({ phone, amount: parsed.data.amount, reference });
    if (!stk.ok) {
      await caller.admin.from("payments").update({ payment_status: "failed", provider_response: stk.raw }).eq("id", payment.id);
      return json({ status: "failed", reference, error: stk.message }, 502);
    }

    const { error: checkoutSaveError } = await caller.admin.from("payments")
      .update({ checkout_request_id: stk.checkoutRequestId })
      .eq("id", payment.id);
    if (checkoutSaveError) {
      console.error(correlationId, "checkout id save failed", checkoutSaveError.message);
      await caller.admin.from("payments").update({
        payment_status: "failed",
        provider_response: { reason: "checkout_request_id_save_failed" },
      }).eq("id", payment.id).eq("payment_status", "pending");
      return json({ error: "Could not save the Safaricom request. Please try again." }, 500);
    }
    // The browser only learns "pending". Success is decided by the callback or a status check.
    return json({ status: "pending", reference });
  } catch (e) {
    console.error(correlationId, "payments-initiate error", (e as Error).message);
    return json({ error: "Something went wrong", correlationId }, 500);
  }
});
