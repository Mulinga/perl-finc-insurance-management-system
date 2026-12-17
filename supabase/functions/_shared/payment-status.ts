//The app contract uses pending/paid/failed/unknown.
import type { PaymentStatus } from "./schemas/payments.ts";

export function toApiStatus(row: { payment_status: string; needs_review: boolean }): PaymentStatus {
  if (row.needs_review) return "unknown"; // amount mismatch, waiting for a human
  switch (row.payment_status) {
    case "confirmed": return "paid";
    case "failed": return "failed";
    case "pending": return "pending";
    default: return "unknown"; // e.g. refunded
  }
}
