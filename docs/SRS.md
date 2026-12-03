# System Requirements Specification (SRS)

## 1. Purpose

Define the requirements for a lightweight Insurance Brokerage Management System for Perl Finc Solutions. The MVP will support day-to-day brokerage administration and provide traceable records from client registration through quotation, payment tracking, policy recording and renewal follow-up.

## 2. Users and roles

Proposed roles (confirm names and permissions with the client):
- **Administrator:** user management, configuration and access to operational records.
- **Broker / Sales Officer:** manage clients, quotations, comparisons and client communications.
- **Accounts / Finance Officer:** record and reconcile payments, receipts and payment references.
- **Read-only / Management:** view dashboards and reports without editing operational records.

Use least-privilege access. Final permissions must be agreed before RLS policies are considered complete.

## 3. Functional requirements

### FR-01 Dashboard
Display useful operational summaries: client count, quotation counts/status, active/expired policies, pending payments and upcoming renewals. Metrics must be calculated from persisted records.

### FR-02 Client management
Create, view, update and search individual and corporate client records. Capture only data needed for brokerage operations and protect personal data by role.

### FR-03 Insurance products and categories
Maintain insurance categories and products, including active/inactive status and relevant descriptive fields.

### FR-04 Insurer management
Maintain insurer directory entries and relevant contact/integration notes.

### FR-05 Quotation management
Create and update quotations linked to a client, product/category and insurer. Support manual entry as the baseline. Capture premium, taxes, levies, fees, total, currency, validity period, status and source. Support more than one insurer quote for comparison.

### FR-06 Quotation comparison and sharing
Present comparable insurer options to staff. Generate a shareable PDF or controlled client link. Track sent, viewed (where measurable), accepted and rejected states. Avoid exposing other clients' data or internal notes.

### FR-07 Payment tracking
Record payment amount, method, date, reference, payer/client, related quotation or policy, status and receipt. Integrated payment state must be based on verified provider callbacks or reconciliation, not a browser redirect alone.

### FR-08 Policy management
Record insurer, policy number, client, product, start/end dates, premium, status and related quotation/payment. Support upload of issued policy documents. The system records policies; it does not underwrite risk or issue policies on an insurer's behalf.

### FR-09 Document management
Store quotations, receipts, invoices and policy documents in private storage. Apply authorisation checks to uploads and downloads.

### FR-10 Notifications and renewals
Support email messages and upcoming-renewal reminders. Record notification status and avoid claiming delivery where only an attempt was made.

### FR-11 Reports
Provide basic reports for clients, quotations, policies, payments and renewals, with sensible date/status filters and export where practical.

### FR-12 User and access management
Authenticate users and enforce role-based access through server-side checks and database Row Level Security.

## 4. Core workflow

Register client → choose insurance category/product → capture one or more insurer quotations → compare options → share quotation → record client decision → record/verify payment → record policy details and upload insurer-issued policy → share documents → monitor renewals.

## 5. Non-functional requirements

- Security: least privilege, RLS, private storage, secure secrets and validated server-side integrations.
- Privacy: minimise personal data, restrict access and avoid real client data in development/test fixtures.
- Reliability: validate inputs, handle integration failures and preserve audit-relevant events.
- Usability: clear forms, status indicators, search and responsive layouts.
- Maintainability: migrations, documented environment setup, modular code and pull-request review.
- Testability: acceptance scenarios for critical workflows and integrations.

## 6. Proposed data entities

Initial entities for design review (not yet a final schema):
- profiles / user roles
- clients
- insurance_categories
- insurance_products
- insurers
- quotations
- quotation_items or insurer_quotes
- quotation_documents / shared_quotes
- payments
- policies
- documents
- notification_logs
- audit_events

Define keys, relationships, status enums, currency/decimal precision, deletion rules and RLS policies before applying production migrations.

## 7. Out of scope for this MVP

- Insurer underwriting or risk pricing.
- Guaranteed API connectivity to every insurer.
- Automated policy issuance by the brokerage platform.
- Advanced claims management, reinsurance or a full accounting/ERP suite.
- Any integration for which access, documentation or authorisation is unavailable.

## 8. Acceptance principle

A requirement is complete only when implemented, tested against an agreed scenario, reviewed, and demonstrated. Manual fallback must be clearly labelled; it must not be presented as an automated integration.
