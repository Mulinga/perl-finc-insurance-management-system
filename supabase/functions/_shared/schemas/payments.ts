// Shared contract for payments (M-Pesa STK push).
// Imported by BOTH the Edge Functions (Deno) and the React app (Vite).
// Only dependency: zod v3. Change a shape here and both sides fail to compile.
import { z } from "zod";

export const PaymentStatus = z.enum(["pending", "paid", "failed", "unknown"]);
export type PaymentStatus = z.infer<typeof PaymentStatus>;

/* ---------- App <-> Edge Functions (what the frontend calls) ---------- */

export const ApiError = z.object({ error: z.string(), correlationId: z.string().optional() });
export type ApiError = z.infer<typeof ApiError>;

// POST payments-initiate
export const StartPaymentRequest = z.object({
  clientId: z.string().uuid(), // required: payments.client_id is NOT NULL
  phone: z.string().min(9).max(16), // 0712345678, +254712345678 or 254712345678
  amount: z.number().positive().max(250000),
  quotationId: z.string().uuid().optional(),
  policyId: z.string().uuid().optional(),
});
export type StartPaymentRequest = z.infer<typeof StartPaymentRequest>;

export const StartPaymentResponse = z.object({
  status: PaymentStatus, // always "pending" on success; success is decided server-side
  reference: z.string(),
  error: z.string().optional(),
});
export type StartPaymentResponse = z.infer<typeof StartPaymentResponse>;

// POST payments-status
export const CheckPaymentRequest = z.object({ reference: z.string().min(4).max(40) });
export type CheckPaymentRequest = z.infer<typeof CheckPaymentRequest>;

export const CheckPaymentResponse = z.object({
  status: PaymentStatus,
  reference: z.string(),
  receipt: z.string().nullable(), // M-Pesa receipt, set by the callback
});
export type CheckPaymentResponse = z.infer<typeof CheckPaymentResponse>;

/* ---------- Provider-neutral adapter DTOs (server side) ---------- */

export const PaymentRequestDTO = z.object({
  reference: z.string(),
  phone: z.string().regex(/^254[17]\d{8}$/), // normalised
  amount: z.number().positive(),
  description: z.string().optional(),
});
export type PaymentRequestDTO = z.infer<typeof PaymentRequestDTO>;

export const PaymentAttemptDTO = z.object({
  reference: z.string(),
  providerRequestId: z.string(), // Daraja CheckoutRequestID
  status: PaymentStatus,
});
export type PaymentAttemptDTO = z.infer<typeof PaymentAttemptDTO>;

export const PaymentStatusDTO = z.object({
  reference: z.string(),
  status: PaymentStatus,
  receipt: z.string().nullable(),
  amount: z.number().nullable(),
});
export type PaymentStatusDTO = z.infer<typeof PaymentStatusDTO>;

export const WebhookEventDTO = z.object({
  provider: z.literal("mpesa"),
  eventId: z.string(), // dedupe key (Daraja sends no event ID, so CheckoutRequestID)
  providerRequestId: z.string(),
  status: PaymentStatus,
  receipt: z.string().nullable(),
  amount: z.number().nullable(),
  phone: z.string().nullable(),
  transactionDate: z.string().nullable(), // Daraja format yyyymmddhhmmss
  raw: z.unknown(),
});
export type WebhookEventDTO = z.infer<typeof WebhookEventDTO>;

/* ---------- Daraja STK callback (incoming webhook body) ---------- */

export const StkCallbackBody = z.object({
  Body: z.object({
    stkCallback: z.object({
      MerchantRequestID: z.string(),
      CheckoutRequestID: z.string(),
      ResultCode: z.number(),
      ResultDesc: z.string(),
      CallbackMetadata: z
        .object({
          Item: z.array(z.object({ Name: z.string(), Value: z.union([z.string(), z.number()]).optional() })),
        })
        .optional(),
    }),
  }),
});
export type StkCallbackBody = z.infer<typeof StkCallbackBody>;

// Throws (ZodError) if the body is not a valid STK callback
export function stkCallbackToEvent(input: unknown): WebhookEventDTO {
  const cb = StkCallbackBody.parse(input).Body.stkCallback;
  const items = cb.CallbackMetadata?.Item ?? [];
  const get = (name: string) => items.find((i) => i.Name === name)?.Value;
  const receipt = get("MpesaReceiptNumber");
  const amount = get("Amount");
  const phone = get("PhoneNumber");
  const date = get("TransactionDate");
  return {
    provider: "mpesa",
    eventId: cb.CheckoutRequestID,
    providerRequestId: cb.CheckoutRequestID,
    status: cb.ResultCode === 0 && receipt != null ? "paid" : "failed",
    receipt: receipt != null ? String(receipt) : null,
    amount: typeof amount === "number" ? amount : null,
    phone: phone != null ? String(phone) : null,
    transactionDate: date != null ? String(date) : null,
    raw: input,
  };
}

/* ---------- Manual M-Pesa recording (Paybill / Till / direct): POST payments-record ---------- */
export const MpesaChannel = z.enum(["direct", "paybill", "till"]);
export type MpesaChannel = z.infer<typeof MpesaChannel>;

export const RecordPaymentRequest = z.object({
  paymentId: z.string().uuid().optional(), // an existing pending payment; otherwise one is created
  clientId: z.string().uuid().optional(),
  quotationId: z.string().uuid().optional(),
  policyId: z.string().uuid().optional(),
  channel: MpesaChannel,
  receipt: z.string().regex(/^[A-Za-z0-9]{10}$/), // M-Pesa confirmation code, e.g. NLJ7RT61SV
  amount: z.number().positive().max(1000000),
  paidOn: z.string().datetime({ offset: true }),   // e.g. 2026-12-17T10:15:00+03:00
  phone: z.string().min(9).max(16).optional(),     // payer's number, if known
  acceptMismatch: z.boolean().optional(),          // staff confirmed the amount differs on purpose
}).refine((v) => v.paymentId || (v.clientId && (v.quotationId || v.policyId)),
  { message: "Send paymentId, or clientId with a quotationId or policyId" });
export type RecordPaymentRequest = z.infer<typeof RecordPaymentRequest>;

export const RecordPaymentResponse = z.object({
  status: PaymentStatus,
  reference: z.string(),
  policiesIssued: z.number().int().nonnegative(), // 0 means no matching policy was found: tell the user
});
export type RecordPaymentResponse = z.infer<typeof RecordPaymentResponse>;