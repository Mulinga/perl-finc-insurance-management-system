// POST /functions/v1/webhooks-mpesa?token=<CALLBACK_TOKEN>
// Called by Safaricom, not by the app. Deploy with --no-verify-jwt (Safaricom has no Supabase login).
// Daraja callbacks are not signed, so we check a secret token, store each event once, and reconcile the amount.
import { createClient } from "npm:@supabase/supabase-js@2";
import { stkCallbackToEvent } from "../_shared/schemas/payments.ts";

const ack = () => Response.json({ ResultCode: 0, ResultDesc: "Accepted" });

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const expected = Deno.env.get("CALLBACK_TOKEN");
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (!expected || !safeEqual(token, expected)) return new Response("Forbidden", { status: 403 });

  const correlationId = crypto.randomUUID();
  try {
    let event;
    try {
      event = stkCallbackToEvent(await req.json());
    } catch {
      return new Response("Bad request", { status: 400 });
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // 1. Store the event. The same event twice hits the unique key and stops here.
    const { error: dup } = await admin.from("mpesa_events").insert({
      event_id: event.eventId, status: event.status, receipt: event.receipt,
      amount: event.amount, payload: event.raw,
    });
    if (dup) {
      if (dup.code === "23505") return ack(); // duplicate callback
      console.error(correlationId, "event insert failed", dup.message);
      return new Response("Error", { status: 500 });
    }

    // 2. Find our payment by the CheckoutRequestID saved when the push was sent
    const { data: payment } = await admin
      .from("payments").select("id, amount")
      .eq("checkout_request_id", event.providerRequestId).maybeSingle();
    if (!payment) {
      console.error(correlationId, "no payment for", event.providerRequestId);
      return ack();
    }

    // 3. Reconcile: a "paid" event must match the amount we asked for, else flag for manual review
    let status: "paid" | "failed" | "review" = event.status === "paid" ? "paid" : "failed";
    if (status === "paid" && event.amount !== Math.round(Number(payment.amount))) status = "review";

    // 4. Only a pending, unreviewed payment can change, so late or repeated callbacks cannot overwrite a final state
    const changes = status === "paid"
      ? { payment_status: "confirmed", payment_date: new Date().toISOString(), transaction_reference: event.receipt,
          transaction_date: event.transactionDate, provider_response: event.raw }
      : status === "failed"
      ? { payment_status: "failed", provider_response: event.raw }
      : { needs_review: true, transaction_reference: event.receipt, provider_response: event.raw };
    const { error } = await admin.from("payments").update(changes)
      .eq("id", payment.id).eq("payment_status", "pending").eq("needs_review", false);
    if (error) console.error(correlationId, "payment update failed", error.message);

    // 5. A status check may have confirmed the payment first. Then only add the receipt that it could not see.
    if (event.status === "paid" && event.receipt) {
      await admin.from("payments")
        .update({ transaction_reference: event.receipt, transaction_date: event.transactionDate, provider_response: event.raw })
        .eq("id", payment.id).eq("payment_status", "confirmed").is("transaction_reference", null);
    }

    await admin.from("mpesa_events").update({ payment_id: payment.id }).eq("event_id", event.eventId);
    return ack(); // always acknowledge quickly
  } catch (e) {
    console.error(correlationId, "webhooks-mpesa error", (e as Error).message);
    return new Response("Error", { status: 500 });
  }
});
