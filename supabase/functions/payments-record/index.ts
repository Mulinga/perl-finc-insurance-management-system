// POST /functions/v1/payments-record   (staff only)
// Staff record a Paybill / Till / direct M-Pesa payment from the customer's confirmation message.
// Confirms the payment and issues the policy in one database transaction.
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireStaff } from "../_shared/auth.ts";
import { RecordPaymentRequest } from "../_shared/schemas/payments.ts";
import { normalisePhone } from "../_shared/daraja.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const correlationId = crypto.randomUUID();
  try {
    const caller = await requireStaff(req);
    if (!caller) return json({ error: "Unauthorized" }, 401);
    // To limit recording to admins only, add: if (caller.role !== "admin") return json({ error: "Admins only" }, 403);

    const parsed = RecordPaymentRequest.safeParse(await req.json());
    if (!parsed.success) return json({ error: "Invalid request. Check the receipt code, amount and date." }, 400);
    const r = parsed.data;
    const receipt = r.receipt.toUpperCase();

    // No existing pending payment (Paybill / Till): create one to record against
    let paymentId = r.paymentId;
    let createdNew = false;
    let reference = "";
    if (!paymentId) {
      reference = `PAY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const { data: created, error } = await caller.admin.from("payments").insert({
        client_id: r.clientId,
        quotation_id: r.quotationId ?? null,
        policy_id: r.policyId ?? null,
        amount: r.amount,
        payment_method: "mpesa",
        payment_status: "pending",
        mpesa_channel: r.channel,
        phone: r.phone ? normalisePhone(r.phone) : null,
        reference,
        recorded_by: caller.user.id,
      }).select("id").single();
      if (error) {
        console.error(correlationId, "insert failed", error.message);
        return json({ error: error.code === "23503" ? "Unknown client, quotation or policy" : "Could not create payment" },
          error.code === "23503" ? 400 : 500);
      }
      paymentId = created.id;
      createdNew = true;
    }

    const { data, error } = await caller.admin.rpc("record_mpesa_payment", {
      p_payment_id: paymentId,
      p_receipt: receipt,
      p_amount: r.amount,
      p_paid_on: r.paidOn,
      p_channel: r.channel,
      p_recorded_by: caller.user.id,
      p_accept_mismatch: r.acceptMismatch ?? false,
    });

    if (error) {
      // Do not leave an orphan pending row behind when recording a brand-new payment failed
      if (createdNew) await caller.admin.from("payments").delete().eq("id", paymentId);
      const m = error.message;
      if (m.includes("duplicate_receipt")) return json({ error: "This M-Pesa code is already recorded", code: "duplicate_receipt" }, 409);
      if (m.includes("amount_mismatch")) {
        return json({ error: "Amount differs from the payment. Confirm to record it anyway.", code: "amount_mismatch",
          expected: Number(m.split("amount_mismatch:")[1]) }, 409);
      }
      if (m.includes("not_pending")) return json({ error: "This payment is already confirmed or closed", code: "not_pending" }, 409);
      if (m.includes("payment_not_found")) return json({ error: "Payment not found" }, 404);
      console.error(correlationId, "record failed", m);
      return json({ error: "Could not record the payment", correlationId }, 500);
    }

    if (!reference) {
      const { data: row } = await caller.admin.from("payments").select("reference").eq("id", paymentId).maybeSingle();
      reference = row?.reference ?? "";
    }
    return json({ status: "unknown", reference, policiesIssued: (data as { policies_issued: number }).policies_issued });
  } catch (e) {
    console.error(correlationId, "payments-record error", (e as Error).message);
    return json({ error: "Something went wrong", correlationId }, 500);
  }
});