// React side: calls the Edge Functions and checks every response against the shared schemas.
// The path below assumes this file is at src/lib/api.ts in the repo root.
import { supabase } from "./supabase";
import {
  StartPaymentResponse, CheckPaymentResponse, RecordPaymentResponse,
  type StartPaymentRequest, type RecordPaymentRequest, type PaymentStatus,
} from "../../supabase/functions/_shared/schemas/payments";
import { SendEmailResponse, type SendEmailRequest, type EmailStatus } from "../../supabase/functions/_shared/schemas/notifications";
import { QuoteDTO, QuoteRequestDTO } from "../../supabase/functions/_shared/schemas/quotes";

export type { PaymentStatus, EmailStatus };
type QuoteRequest = ReturnType<typeof QuoteRequestDTO.parse>;

// Carries the Edge Function's error code (e.g. duplicate_receipt, amount_mismatch) and reply body.
export class ApiError extends Error {
  code?: string;
  body?: any;
  constructor(message: string, code?: string, body?: any) { super(message); this.code = code; this.body = body; }
}

async function call(name: string, body: any): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let b: any;
    try { b = await (error as any).context?.json(); } catch { /* no JSON body */ }
    const code = typeof b?.code === 'string' ? b.code : typeof b?.error === 'string' ? b.error : undefined;
    throw new ApiError(b?.message || (typeof b?.error === 'string' ? b.error : '') || error.message, code, b);
  }
  return data;
}

/* ---- Payments (M-Pesa STK) ---- */
export const startPayment = async (input: StartPaymentRequest) =>
  StartPaymentResponse.parse(await call("payments-initiate", input));

export const checkPayment = async (reference: string) =>
  CheckPaymentResponse.parse(await call("payments-status", { reference }));

// Staff record a Paybill / Till / direct M-Pesa payment from the customer's confirmation.
// Confirms the payment and sets the policy to "issued".
export const recordMpesaPayment = async (input: RecordPaymentRequest) =>
  RecordPaymentResponse.parse(await call("payments-record", input));

/* ---- Email: quotations, receipts, policies, renewal reminders (API v1) ---- */
export const sendEmail = async (input: SendEmailRequest) =>
  SendEmailResponse.parse(await call("notifications-send", input));

// Delivery status for a client, quotation or policy (reads the email_log table; staff only)
export async function getEmailLog(filter: { clientId?: string; quotationId?: string; policyId?: string }) {
  let q = supabase
    .from("email_log")
    .select("id, template, to_emails, subject, status, error, attachments, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (filter.clientId) q = q.eq("client_id", filter.clientId);
  if (filter.quotationId) q = q.eq("quotation_id", filter.quotationId);
  if (filter.policyId) q = q.eq("policy_id", filter.policyId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data;
}

/* ---- Insurer quotes (adapter layer; falls back to a pending manual quote) ---- */
export const requestQuote = async (input: QuoteRequest) => QuoteDTO.parse(await call("quotes-request", input));