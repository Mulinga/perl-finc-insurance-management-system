// POST /functions/v1/webhooks-mpesa?token=<CALLBACK_TOKEN>
// Safaricom callback. Deploy with --no-verify-jwt; the shared token is checked below.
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
    try { event = stkCallbackToEvent(await req.json()); }
    catch { return new Response("Bad request", { status: 400 }); }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { error: eventError } = await admin.from("mpesa_events").insert({
      event_id: event.eventId, status: event.status, receipt: event.receipt,
      amount: event.amount, payload: event.raw,
    });
    if (eventError) {
      if (eventError.code !== "23505") {
        console.error(correlationId, "event insert failed", eventError.message);
        return new Response("Error", { status: 500 });
      }
      // A previously stored event may not have been linked if the callback arrived
      // before the checkout ID was saved. Retry reconciliation for unlinked events.
      const { data: priorEvent, error: priorError } = await admin.from("mpesa_events")
        .select("payment_id").eq("event_id", event.eventId).maybeSingle();
      if (priorError) {
        console.error(correlationId, "duplicate event lookup failed", priorError.message);
        return new Response("Error", { status: 500 });
      }
      if (priorEvent?.payment_id) return ack();
    }

    const { data: payment, error: lookupError } = await admin.from("payments")
      .select("id, amount, payment_status")
      .eq("checkout_request_id", event.providerRequestId)
      .maybeSingle();
    if (lookupError) {
      console.error(correlationId, "payment lookup failed", lookupError.message);
      return new Response("Error", { status: 500 });
    }
    if (!payment) {
      console.error(correlationId, "no payment for checkout request; callback should be retried", event.providerRequestId);
      return new Response("Payment not yet linked", { status: 503 });
    }

    const amountMatches = event.amount !== null &&
      Math.round(Number(payment.amount)) === Math.round(event.amount);

    if (event.status === "paid" && amountMatches && event.receipt) {
      // A successful, amount-matched Safaricom callback is the verification evidence.
      // The database trigger issues a linked policy only after all verified payments
      // cover the full premium.
      const { error } = await admin.from("payments").update({
        payment_status: "confirmed",
        verification_status: "verified",
        verified_at: new Date().toISOString(),
        verified_by: null, // system verification from provider callback
        needs_review: false,
        payment_date: new Date().toISOString(),
        transaction_reference: event.receipt,
        transaction_date: event.transactionDate,
        provider_response: event.raw,
      }).eq("id", payment.id)
        .in("payment_status", ["pending", "confirmed"])
        .eq("needs_review", false);
      if (error) {
        console.error(correlationId, "verified payment update failed", error.message);
        return new Response("Error", { status: 500 });
      }
    } else if (event.status === "paid") {
      // Never verify a callback with missing/mismatched amount or receipt.
      const { error } = await admin.from("payments").update({
        needs_review: true,
        transaction_reference: event.receipt,
        transaction_date: event.transactionDate,
        provider_response: event.raw,
      }).eq("id", payment.id)
        .in("payment_status", ["pending", "confirmed"]);
      if (error) console.error(correlationId, "review flag failed", error.message);
    } else {
      const { error } = await admin.from("payments").update({
        payment_status: "failed",
        provider_response: event.raw,
      }).eq("id", payment.id).in("payment_status", ["pending", "confirmed"])
        .eq("verification_status", "pending");
      if (error) console.error(correlationId, "failed status update failed", error.message);
    }

    const { error: linkError } = await admin.from("mpesa_events")
      .update({ payment_id: payment.id }).eq("event_id", event.eventId);
    if (linkError) console.error(correlationId, "event link failed", linkError.message);
    return ack();
  } catch (e) {
    console.error(correlationId, "webhooks-mpesa error", (e as Error).message);
    return new Response("Error", { status: 500 });
  }
});
