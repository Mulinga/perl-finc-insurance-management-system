// The app distinguishes provider confirmation from an amount-reconciled, verified payment.
import type { PaymentStatus } from "./schemas/payments.ts";

export function toApiStatus(row: {
  payment_status: string;
  needs_review: boolean;
  verification_status?: string | null;
}): PaymentStatus {
  if (row.needs_review) return "unknown";
  if (row.payment_status === "confirmed" && row.verification_status !== "verified") return "unknown";
  switch (row.payment_status) {
    case "confirmed": return "paid";
    case "failed": return "failed";
    case "pending": return "pending";
    default: return "unknown";
  }
}
