# M-Pesa Daraja integration deployment

This integration uses Safaricom Daraja STK Push. Paystack is not included.

## Payment lifecycle

1. An authenticated Perl Finc staff member selects a pending policy, enters the payer's Kenyan mobile number and amount, then requests an STK Push.
2. The Edge Function creates a pending payment before contacting Daraja and stores the CheckoutRequestID.
3. Safaricom sends the callback to `webhooks-mpesa`.
4. The callback must contain a receipt and an amount matching the requested payment. A mismatch or missing amount is flagged for review and is not verified.
5. A successful, amount-matched callback marks the payment confirmed and verified. The database trigger issues the policy only when the sum of verified payments linked to that policy covers its full premium.
6. A Daraja status query alone does not verify a payment; the callback reconciliation is still required.
7. Paybill/Till/direct payments entered manually remain pending admin verification. Recording a receipt does not itself issue a policy.

## Apply database migrations

Review and apply the repository migrations in order in the Supabase SQL Editor, or through the Supabase CLI migration workflow:

- `20261203000001_initial_schema.sql`
- `20261203000002_private_document_storage.sql`
- `20261204_002_mpesa_payments.sql`
- `20261213_003_pricing_payments_servicing.sql`
- `20261217_004_manual_mpesa_payments.sql`
- `20261220_005_mpesa_verification_hardening.sql`

Take a database backup before applying migrations to an existing project. Do not re-run migrations blindly if the production database has been manually changed. Confirm the migration history first.

## Configure Edge Function secrets

Set these as Supabase Edge Function secrets; never commit them to Git:

- `DARAJA_BASE_URL`: sandbox `https://sandbox.safaricom.co.ke` for testing, then `https://api.safaricom.co.ke` for production.
- `DARAJA_KEY`: Daraja consumer key.
- `DARAJA_SECRET`: Daraja consumer secret.
- `DARAJA_SHORTCODE`: Paybill or Buy Goods shortcode registered for the app.
- `DARAJA_PASSKEY`: STK passkey supplied for that shortcode.
- `CALLBACK_TOKEN`: long, random secret used to protect the callback URL.
- `DARAJA_TRANSACTION_TYPE`: `CustomerPayBillOnline` for Paybill or `CustomerBuyGoodsOnline` for Till.
- `DARAJA_PARTY_B`: receiving shortcode/till when different from `DARAJA_SHORTCODE`.
- `CALLBACK_BASE_URL`: optional; defaults to the Supabase project URL.

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to deployed Edge Functions. Confirm these are available in the project; never expose the service-role key to the browser.

## Deploy Edge Functions

From the repository root, after linking the correct Supabase project:

```bash
supabase functions deploy payments-initiate
supabase functions deploy payments-status
supabase functions deploy payments-record
supabase functions deploy webhooks-mpesa --no-verify-jwt
```

The webhook is the only function deployed without JWT verification. It validates the private callback token instead. Do not disable JWT verification for the staff-facing payment functions.

## Configure Daraja callback

Register the callback URL with Daraja:

```text
https://<SUPABASE_PROJECT_REF>.supabase.co/functions/v1/webhooks-mpesa?token=<CALLBACK_TOKEN>
```

Use the exact same callback token configured as the Edge Function secret. Use HTTPS only.

## Sandbox acceptance test

Do not switch to production credentials until all checks pass:

1. Initiate an STK Push using a Daraja sandbox test number.
2. Confirm a pending payment row is created and has a CheckoutRequestID.
3. Complete the test prompt and confirm the callback is received in Edge Function logs.
4. Confirm the receipt and amount match the payment request.
5. Confirm the payment is marked `confirmed` and `verified`.
6. Confirm a policy is set to `issued` only when verified payments cover its full premium.
7. Test cancellation/failure, callback retry, duplicate receipt, amount mismatch and delayed callback.
8. Confirm a manual Paybill/Till entry remains unverified until an admin verifies it.
9. Confirm the browser can check status without exposing any Daraja or service-role secrets.

A successful frontend build is not proof of a successful Daraja transaction. Production payments must remain disabled until this sandbox test and the live Daraja onboarding/configuration are complete.
