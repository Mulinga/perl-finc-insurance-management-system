# Perl Finc Insurance Management System: System Documentation

| | |
|---|---|
| Status | First draft, 28 December 2026 |
| Code described | `staging` and `main` as released on 28 December 2026 |
| Checked against | Repository, plus the live production and staging Supabase projects |

This document describes the system **as built**. The [SRS](SRS.md) and [project plan](PROJECT_PLAN.md) describe what was intended. Where they differ, section 10 lists the gap.

## 1. What the system does

An internal web app for Perl Finc Solutions staff. It holds client records, prepares motor and medical comparison quotations, tracks policies and M-Pesa payments, and answers "is this vehicle or client covered?".

It does not underwrite, issue insurer documents or connect to any insurer API. An `issued` policy here means that the full premium has been received and verified, not that the insurer has issued a contract.

## 2. Architecture

```text
Browser (React app)
  |-- static files ------> Truehost cPanel hosting (demo. / app.)
  |-- sign-in, data -----> Supabase Auth + Postgres (row level security)
  '-- payment actions ---> Supabase Edge Functions ---> Safaricom Daraja
                                    ^                          |
                                    '---- webhooks-mpesa <-----'
```

| Layer | Technology | Location |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | `src/` |
| PDF output | jsPDF, generated in the browser | `src/components/*QuoteCalculator.tsx` |
| Rate tables | Excel workbooks read with SheetJS | `src/data/` |
| Database, auth, file storage | Supabase (Postgres 17, ap-south-1) | `supabase/migrations/` |
| Payment backend | Four Deno Edge Functions | `supabase/functions/` |
| Build and deploy | GitHub Actions, FTPS to cPanel | `.github/workflows/` |

There is no separate application server. Access control is enforced by the database's row level security, not by the React app.

## 3. Production and staging

Both environments are built from the same application code once a release has been merged from `staging` to `main`. The lasting differences are configuration and data.

| | Staging | Production |
|---|---|---|
| URL | https://demo.perlfincsolutions.co.ke | https://app.perlfincsolutions.co.ke |
| Git branch | `staging` | `main` |
| Supabase project | Perl Finc Staging | Perl Finc Insurance Management System |
| Project ref | `bfqcnrkzjfvjskvjuvdm` | `isqmyicjxqfkmrsrqmki` |
| STK Push in the app | Shown | Hidden (`VITE_ENABLE_STK=false`) |
| Supabase build secrets | `STAGING_VITE_SUPABASE_URL`, `STAGING_VITE_SUPABASE_PUBLISHABLE_KEY` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` |
| FTP secrets | `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD` | `PROD_FTP_SERVER`, `PROD_FTP_USERNAME`, `PROD_FTP_PASSWORD` |

### State on 28 December 2026

- **Same in both:** table columns, row level security policies, the private `perl-finc-documents` bucket and the four Edge Functions.
- **Production only:** a `connection_test` table and an `rls_auto_enable()` function, both created by hand. The app does not use either.
- **Production still holds demonstration data:** all 3 clients, both policies and 3 of the 4 quotations are demo records. Clear these before real client records go in.
- **Migration histories differ:** see section 8 before running any migration command against production.

### Branches

| Branch | Purpose | State on 28 December 2026 |
|---|---|---|
| `staging` | Deploys to the demo site | Receives every change first |
| `main` | Deploys to the live site | Receives releases from `staging` |
| `jesy/integrations` | M-Pesa integration work | Fully merged into `main` |
| `fix/login-password-recovery` | Password reset and sign-in errors | One commit not merged; password reset is already in the app |

GitHub can show `staging` and `main` as "ahead" and "behind" each other even when their files are the same. Each release adds a merge commit to `main` that `staging` does not have. To see real differences, compare the files:

```bash
git fetch origin
git diff --stat origin/staging origin/main
```

No output means the two branches contain the same files.

## 4. Application screens

| Screen | What staff can do now |
|---|---|
| Overview | See counts and recent quotations; use shortcuts |
| Clients | Register, list and search individual and corporate clients |
| Quotations | Run the motor and medical calculators, create a manual draft, list and search |
| Policies | List and search; add or edit the vehicle registration |
| Cover Check | Search by registration, policy number, client name, phone, insurer or notes |
| Payments | Record a Paybill, Till or direct receipt; view details; request STK Push (staging only); admins verify or reject |
| Renewals, Insurers, Products | View and search only |

This documentation is at `/documentation` on each site, for signed-in users, with a link in the sidebar. The page is built from `docs/SYSTEM.md`: edit that file and deploy to update it. Never put passwords, keys or client data in it, because the text is part of the website's files.

Records can't currently be created in the app for policies, renewals, insurers or products. They are added in Supabase.

### Cover Check results

| Result | When |
|---|---|
| Covered | Status is `issued` or `active`, and the end date is today, later or blank |
| Expired | Status is `issued` or `active`, but the end date has passed |
| Not covered yet | Status is `pending` |
| Not in force | Any other status |

Cover Check does not look at the **start date**. A policy that begins next week shows as Covered as soon as it is issued, so staff must read the period shown on the card.

## 5. Users and access

There are two roles, `admin` and `staff`. Creating a user in Supabase Auth automatically creates a matching `profiles` row with the `staff` role. An existing admin or a database operator changes `role` or `is_active` in Supabase; the app has no user management screen.

| Data | Staff | Admin |
|---|---|---|
| Clients, quotations, policies, documents, renewals | Full access | Full access |
| Insurers, categories, products, rate and pricing tables | View | Full access |
| Payments | View, record | View, record, amend, verify, delete |
| Payment plans | View, create, edit own drafts | Full access |
| Endorsements | View, create, update | View, create, update |
| Cancellations, remittances | View, create | View, create, update |
| Refunds | View | Full access |
| `mpesa_events` | None | None (Edge Functions only) |

The table shows what the database allows. Several of these areas have no screen yet (section 10).

Password reset uses the "Forgot password?" link, which emails a Supabase reset link that returns to the site it was requested from. Each environment's URL must be on that project's Auth redirect list.

## 6. Quotations and pricing

Both calculators read the Excel workbooks in `src/data/`. The database rate tables (`motor_comprehensive_rates`, `health_rates` and others) exist but are empty and unused. **To change a rate today, replace the workbook and redeploy.** Sheet names and column headings must stay the same.

All rates are reference rates and need insurer confirmation.

### Motor

Insurers: Definite, Kenya Orient, Monarch, Pioneer and Directline.

- **Comprehensive:** the higher of (sum insured x rate) and the minimum premium, plus excess protector and PVT where the workbook has them.
- **Third party:** the listed premium, plus any per-tonne amount, plus PLL on annual cover.
- **Charges:** 0.45% levy and KES 40 stamp duty. These are fixed in the code and marked as awaiting validation.
- **Broker adjustment:** a commission percentage for comprehensive, or a fixed fee in KES for third party, added to the client total.
- **Directline** rates are net of commission, so they are held as internal. They can go to a client only on third-party cover with a broker fee entered.

Saving a comparison creates a `draft` quotation. Its total is the **lowest** selected option, and the full calculation is stored as JSON in the `notes` field. It does not create `quotation_items` rows.

### Medical

Covers APA Jamii Plus, Jubilee J-Care and J-Senior, and Old Mutual Afya Imara variants. Premiums are looked up by member, age band, family size and benefit limit. Children are priced at age 10. The levy and stamp duty are the same as for motor.

Medical comparisons can be downloaded as a PDF but are **not saved** to the quotation register.

### Reference numbers

| Prefix | Source |
|---|---|
| `PFQ-YYYYMMDD-NNNN` | Motor comparison or manual draft |
| `PFM-YYYYMMDD-NNNN` | Medical comparison |
| `PAY-XXXXXXXX` | Payment created through an Edge Function |

## 7. Payments and policy issue

A policy moves to `issued` only when confirmed **and** verified payments linked to it cover the full premium. Database triggers apply this rule.

### Manual receipt (staging and production)

1. Staff select a pending policy and enter the channel, 10-character M-Pesa code, amount and date.
2. `payments-record` saves the payment as `confirmed`, with verification `pending`.
3. An admin opens the payment and verifies or rejects it, giving a reason. The decision is written to `approval_history`.
4. Once verified payments cover the premium, the policy becomes `issued`.

A duplicate M-Pesa code is refused.

### STK Push (staging only)

1. Staff select a pending policy and enter a phone number and amount.
2. `payments-initiate` creates a pending payment, then sends the prompt through Daraja.
3. Safaricom calls `webhooks-mpesa`. A matching amount and a receipt mark the payment verified.
4. A missing receipt or a different amount sets `needs_review`, and the payment is not verified.

A status check alone never verifies a payment. Setup and test steps are in [mpesa-daraja-deployment.md](mpesa-daraja-deployment.md).

### Edge Functions

| Function | Called by | Purpose |
|---|---|---|
| `payments-initiate` | App, signed-in user | Start an STK Push (up to KES 250,000) |
| `payments-status` | App, signed-in user | Check an STK request |
| `payments-record` | App, signed-in user | Record a manual receipt (up to KES 1,000,000) |
| `webhooks-mpesa` | Safaricom, secret token | Receive the payment result |

### Status values

| Field | Values |
|---|---|
| Policy `status` | `pending`, `active`, `issued`, `expired`, `cancelled`, `lapsed` |
| Quotation `status` | `draft`, `pending`, `shared`, `accepted`, `rejected`, `expired`, `converted` |
| Payment `payment_status` | `pending`, `confirmed`, `failed`, `refunded` |
| Payment `verification_status` | `pending`, `verified`, `rejected` |

## 8. Deployment

### Frontend (automatic)

1. Branch from `staging` and open a pull request into `staging`. The build runs against the staging project.
2. Merging deploys to demo.perlfincsolutions.co.ke. Test there.
3. Open a pull request from `staging` into `main`. Merging deploys to app.perlfincsolutions.co.ke.

The workflow stops if the Supabase secrets are missing. It does not run lint or automated tests, and it does not enforce staging-first; that is a team rule.

**To roll back**, revert the merge commit on the affected branch and push. This restores the frontend only, not the database.

### Database and Edge Functions (manual)

GitHub Actions does **not** apply migrations or deploy functions. Do both by hand, staging first, before merging frontend code that depends on them.

```bash
supabase link --project-ref <project-ref>
supabase migration list
supabase db push
supabase functions deploy payments-initiate
supabase functions deploy payments-status
supabase functions deploy payments-record
supabase functions deploy webhooks-mpesa --no-verify-jwt
```

> **Do not run `supabase db push` against production yet.** Ten of the eleven repository migrations are not recorded there under their repository version numbers, although their changes are present. The CLI would see them as not applied. Production also has one migration, `revoke_policy_guard_execute`, that is not in the repository; its single change is already covered by `20261222174346`. Back up, then align the history with `supabase migration repair` first.

### Edge Function secrets

Set separately in each Supabase project: `DARAJA_BASE_URL`, `DARAJA_KEY`, `DARAJA_SECRET`, `DARAJA_SHORTCODE`, `DARAJA_PASSKEY` and `CALLBACK_TOKEN`. Optional: `DARAJA_TRANSACTION_TYPE`, `DARAJA_PARTY_B`, `CALLBACK_BASE_URL`. Never put these in a `VITE_` variable, because those are published in the browser code.

## 9. Local development

Requires Node.js 22 and npm.

```bash
git clone git@github.com:Mulinga/perl-finc-insurance-management-system.git
cd perl-finc-insurance-management-system
git switch staging
npm ci
npm run dev
```

Create `.env.local` first. Local work always uses **staging**:

```text
VITE_SUPABASE_URL=https://bfqcnrkzjfvjskvjuvdm.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<staging publishable key>
VITE_ENABLE_STK=true
```

| Command | Purpose |
|---|---|
| `npm run build` | Type-check and build to `dist/` |
| `npm run lint` | Run ESLint |
| `npm run preview` | Serve the built app locally |

Demo data is in `supabase/seeds/20261211_demo_data.sql`. It needs an `admin@perlfincsolutions.co.ke` user to exist first. Run it on staging only.

## 10. Known gaps

### Not built yet

- Creating policies, renewals, insurers, products and users in the app
- Editing clients, or moving a quotation past `draft`
- Document upload and download (the bucket and table exist)
- Payment plans, endorsements, cancellations, refunds and remittances (tables only)
- Renewal reminders and email. The payment screen looks for an `email_log` table that does not exist, so it always shows "No emails logged"
- Automatic policy expiry
- Reports and exports
- Insurer API connections

### Behaviour to correct

- The Overview "Active policies" count includes only `issued`. Production has one `active` policy, which is not counted.
- "Demo workspace" and the demo data notice also appear in production.
- The quick client form treats last name as optional, but the database requires it for individuals.
- The frontend uses `zod` without listing it in `package.json`. It works only because a development package installs it, and at version 4, while the Edge Functions use version 3.
- `src/features/motor/motorPricing.ts` and `src/lib/connectionTest.ts` are unused.

### Older documents to update

- `DEVELOPMENT_SETUP.md` says to branch from `main` and names the wrong key variable.
- `mpesa-daraja-deployment.md` lists old migration file names and omits the five latest.
- `scripts/test-record.sh` expects a manual receipt to issue a policy immediately and calls an `expire_policies` function that does not exist.

## 11. Database reference

| Group | Tables |
|---|---|
| People | `profiles`, `clients` |
| Catalogue | `insurers`, `insurance_categories`, `insurance_products` |
| Sales | `quotations`, `quotation_items` |
| Policies | `policies`, `renewals`, `documents` |
| Payments | `payments`, `mpesa_events`, `payment_plans`, `payment_installments`, `insurer_remittances` |
| Servicing | `policy_endorsements`, `endorsement_items`, `policy_cancellations`, `refunds`, `approval_history` |
| Pricing (unused) | `pricing_rate_versions`, `motor_comprehensive_rates`, `motor_third_party_rates`, `motor_addon_rates`, `health_rates`, `commission_rules`, `selling_price_rules`, `statutory_charge_rules` |

The main links are client > quotation > policy > payment. A payment must be linked to a **policy** to count towards issuing it; one linked only to a quotation does not.

## 12. To be completed

- Support contacts and who holds the Supabase, GitHub, Truehost and Safaricom accounts
- Backup schedule and a tested restore procedure
- Which Edge Function secrets are set in each project
- Email sender configured for password resets
- A user guide for Perl Finc staff
