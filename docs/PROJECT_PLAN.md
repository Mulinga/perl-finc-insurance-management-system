# Project Plan and Milestones

## Delivery approach

Plan: 15 working days across three weeks. The original target window was 3–23 December 2026. The delivery date must be reconfirmed against the actual start of implementation and receipt of required client inputs, credentials and approvals.

## Team and ownership

| Workstream | Charles — Project Lead | Jessy — Integration Lead |
|---|---|---|
| Scope, SRS and client coordination | Accountable / lead | Review |
| Frontend and brokerage workflows | Lead | Support / API contract review |
| Database and access model | Lead | Review integration data needs |
| M-Pesa Daraja | Coordinate client access and test cases | Lead discovery and implementation |
| Email delivery | Approve workflow and templates | Lead provider setup and delivery integration |
| Insurer APIs | Confirm insurer workflows and fallback | Lead feasibility, access and implementation where supported |
| Webhooks and callback security | Review end-to-end behaviour | Lead implementation |
| QA, deployment and handover | Lead | Integration test support |
| Security and acceptance | Shared | Shared |

## Milestone 1 — Project initiation and technical foundation (Day 1)

**Objective:** agree the product baseline and prepare a safe, shared development workflow.

Deliverables:
- Confirmed SRS, scope boundaries and acceptance criteria.
- Private GitHub repository and collaborator access for Jessy.
- Supabase project provisioned, with access shared securely.
- Initial architecture and data-flow decisions recorded.
- Integration readiness report covering Daraja, email and insurer APIs.
- Client request list for branding, product/insurer lists, sample documents, staff roles and integration credentials.

Acceptance checks:
- Both developers can access the private repository.
- Repository branch and pull-request conventions are agreed.
- Supabase project exists and authorised developers can access it.
- No secrets are committed to the repository.
- Each integration has a documented status: available, awaiting access, technically unavailable, or manual fallback.

## Milestone 2 — Application foundation (Days 2–3)

Deliverables:
- React + Vite + TypeScript application scaffold.
- Tailwind CSS and shared layout/navigation.
- Supabase client configuration using environment variables.
- Authentication entry and protected application shell.
- Initial PostgreSQL schema and migration files.
- Role model and Row Level Security design.
- Local development instructions and initial CI/build check.

Acceptance checks:
- App installs and runs locally from documented steps.
- Build completes without errors.
- Unauthenticated access to protected pages is blocked.
- Test users can sign in and sign out.
- Initial database migration applies cleanly.
- RLS policies are enabled and tested for the initial tables.

## Milestone 3 — Core brokerage modules (Days 4–7)

Deliverables:
- Dashboard shell and summary metrics.
- Client management (individual and corporate).
- Insurance product/category management.
- Insurer directory.
- Quotation creation, editing, status tracking and multi-insurer comparison.
- Manual quotation capture, with clear provenance for imported/API-derived information.

Acceptance checks:
- Staff can create, view, edit and search clients.
- Staff can manage products/categories and insurers.
- A quotation can be linked to a client, product and insurer.
- Premium, taxes, levies, fees and total are represented separately.
- Comparison output is consistent with saved quotation data.

## Milestone 4 — Communication, payment and policy workflows (Days 8–10)

Deliverables:
- Quotation PDF/export and client sharing workflow.
- Client acceptance/rejection status.
- Payment record and receipt workflow.
- Daraja sandbox integration, only if access and credentials are available; otherwise documented manual payment capture.
- Policy register and uploaded policy documents.
- Email notifications and renewal reminder workflow.

Acceptance checks:
- A quotation can be shared and its status recorded.
- Payments can be recorded with reference, amount, date and status.
- Payment callbacks are authenticated/validated, idempotent and auditable where integrated.
- Policy details and documents can be recorded against a client/quotation.
- Email sending is testable, or the provider dependency and fallback are documented.
- Renewal dates are stored and reminders can be generated.

## Milestone 5 — Reporting, integration hardening and QA (Days 11–13)

Deliverables:
- Reports for clients, quotations, policies, payments and renewals.
- Integration error handling, logs and retry behaviour.
- Role and permission testing.
- End-to-end workflow tests.
- Data validation, usability and responsive checks.
- Defect register and remediation.

Acceptance checks:
- Core workflow passes from client registration to policy record.
- Users cannot access records outside their permissions.
- Integration failures do not create duplicate payments or inconsistent records.
- Reports reconcile to the underlying records.
- Critical and high-severity defects are resolved or explicitly accepted by the client.

## Milestone 6 — Deployment, UAT and handover (Days 14–15)

Deliverables:
- Production deployment and configuration.
- Client UAT session and signed acceptance record.
- Admin/user quick-start guide.
- Source code, environment/configuration handover and backup guidance.
- Known limitations and deferred items register.
- Final handover and support contact process.

Acceptance checks:
- Production URL is reachable over HTTPS.
- Production secrets are configured outside source control.
- Client-approved UAT scenarios pass.
- Admin account and staff access are configured securely.
- Handover documents are delivered.
- Remaining balance and handover payment milestone are recorded as per agreement.

## Day-to-day collaboration

- Create one GitHub Issue per task or defect.
- Use branches such as `feature/client-management` and `feature/daraja-callback`.
- Keep pull requests focused; require review by the other developer before merging.
- Update issue status and blockers daily.
- Demo at the end of each milestone.
- Document API contracts, required fields, error responses and callback examples before parallel implementation.

## Scope control and dependencies

Insurer API integration is not guaranteed for every insurer. It depends on provider access, usable documentation, credentials and approvals. Manual quotation capture remains in scope as the fallback.

Daraja integration depends on client business details and access to the relevant Safaricom developer/business services. Until sandbox credentials and callback configuration are verified, do not describe the integration as live.

Any request outside the agreed MVP scope must be recorded, estimated and approved before implementation.
