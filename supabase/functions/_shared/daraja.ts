// Daraja (M-Pesa) helpers. All secrets come from Edge Function secrets.
const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Missing secret: ${k}`);
  return v;
};

// Accepts 07XXXXXXXX, 01XXXXXXXX, +2547XXXXXXXX, 2547XXXXXXXX; returns 2547XXXXXXXX or null
export function normalisePhone(input: string): string | null {
  const p = input.replace(/[\s+()-]/g, "");
  if (/^254[17]\d{8}$/.test(p)) return p;
  if (/^0[17]\d{8}$/.test(p)) return "254" + p.slice(1);
  if (/^[17]\d{8}$/.test(p)) return "254" + p;
  return null;
}

async function getToken(): Promise<string> {
  const res = await fetch(`${env("DARAJA_BASE_URL")}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: "Basic " + btoa(`${env("DARAJA_KEY")}:${env("DARAJA_SECRET")}`) },
  });
  if (!res.ok) throw new Error(`Daraja token failed: ${res.status}`);
  return (await res.json()).access_token;
}

function stamp() {
  // Daraja expects the merchant's local time (East Africa Time), not UTC.
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const timestamp = `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
  const password = btoa(env("DARAJA_SHORTCODE") + env("DARAJA_PASSKEY") + timestamp);
  return { timestamp, password };
}

export async function stkPush(args: { phone: string; amount: number; reference: string }) {
  const token = await getToken();
  const { timestamp, password } = stamp();
  const res = await fetch(`${env("DARAJA_BASE_URL")}/mpesa/stkpush/v1/processrequest`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: env("DARAJA_SHORTCODE"),
      Password: password,
      Timestamp: timestamp,
      TransactionType: Deno.env.get("DARAJA_TRANSACTION_TYPE") ?? "CustomerPayBillOnline",
      Amount: Math.round(args.amount),
      PartyA: args.phone,
      PartyB: Deno.env.get("DARAJA_PARTY_B") ?? env("DARAJA_SHORTCODE"),
      PhoneNumber: args.phone,
      CallBackURL: `${Deno.env.get("CALLBACK_BASE_URL") ?? env("SUPABASE_URL")}/functions/v1/webhooks-mpesa?token=${env("CALLBACK_TOKEN")}`,
      AccountReference: args.reference,
      TransactionDesc: "Insurance premium",
    }),
  });
  const raw = await res.json();
  if (raw.ResponseCode !== "0") {
    return { ok: false as const, message: raw.errorMessage ?? raw.ResponseDescription ?? "STK push rejected", raw };
  }
  return { ok: true as const, checkoutRequestId: raw.CheckoutRequestID as string, raw };
}

// Asks Daraja what happened to a push. Used when the callback is late or missing.
export async function stkQuery(checkoutRequestId: string) {
  const token = await getToken();
  const { timestamp, password } = stamp();
  const res = await fetch(`${env("DARAJA_BASE_URL")}/mpesa/stkpushquery/v1/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: env("DARAJA_SHORTCODE"),
      Password: password,
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestId,
    }),
  });
  const raw = await res.json();
  // An errorCode usually means "still being processed", so treat it as pending
  if (raw.ResultCode === undefined) return { state: "pending" as const, raw };
  return { state: String(raw.ResultCode) === "0" ? ("paid" as const) : ("failed" as const), raw };
}
