# Perl Finc Insurance Brokerage Management System

A three-week MVP project for Perl Finc Solutions, delivered by Pencraft Solutions.

## Project baseline

- **Client:** Perl Finc Solutions
- **Project lead:** Charles Kyalo Mulinga (Pencraft Solutions)
- **Integration lead:** Jessy
- **Contract value:** KES 60,000
- **Deposit received:** KES 40,000
- **Outstanding balance:** KES 20,000
- **Delivery target:** 15 working days, subject to timely client inputs, credentials, provider approvals and UAT feedback.

## MVP scope

The MVP supports brokerage operations: client records, insurance products/categories, insurer directory, quotation capture and comparison, quotation sharing, payment tracking, policy records and documents, renewal reminders, reports, and role-based access.

Manual quotation entry is the required fallback where an insurer API is unavailable. Any third-party integration is conditional on technical documentation, sandbox/production access, client authorisation and provider approval.

## Proposed technology

- Frontend: React, Vite, TypeScript, Tailwind CSS
- Backend and data: Supabase, PostgreSQL, Supabase Auth, Row Level Security and private Storage
- Integrations: Safaricom Daraja (subject to access), email provider, insurer APIs (where available)
- Source control and delivery: GitHub, pull requests and GitHub Actions

## Working agreements

1. Keep the repository private.
2. Work on short-lived feature branches; do not commit directly to `main` for feature work.
3. Use pull requests and review before merging.
4. Never commit API keys, passwords, service-role keys, client personal data or production credentials.
5. Keep integration secrets server-side (for example, Supabase Edge Functions or another secured backend).
6. Record requirements, decisions, blockers and scope changes in GitHub Issues.
7. Demonstrate working functionality at each milestone; mark a feature complete only after its acceptance checks pass.

## Project documents

- [Project initiation and milestone plan](docs/PROJECT_PLAN.md)
- [System Requirements Specification](docs/SRS.md)
- [Integration readiness checklist](docs/INTEGRATION_READINESS.md)
- [Environment setup](docs/DEVELOPMENT_SETUP.md)

## Current status

**Milestone 1 — Project initiation and technical foundation.** Repository created. Supabase provisioning, collaborator access, client sample documents and integration discovery must be verified separately before being marked complete.
