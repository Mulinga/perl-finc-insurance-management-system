# Perl Finc Insurance Management System

Internal web app for Perl Finc Solutions: clients, motor and medical quotations, policies, cover checks and M-Pesa payments.

Built with React, TypeScript, Vite and Supabase.

| Environment | URL | Branch |
|---|---|---|
| Staging | https://demo.perlfincsolutions.co.ke | `staging` |
| Production | https://app.perlfincsolutions.co.ke | `main` |

Changes go to `staging` first, are tested on the demo site, then merge to `main`.

## Run locally

Requires Node.js 22. Create `.env.local` with the **staging** `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then:

```bash
npm ci
npm run dev
```

## Documentation

- [System documentation](docs/SYSTEM.md): start here. Signed-in users can also read it at `/documentation` on each site
- [M-Pesa Daraja deployment](docs/mpesa-daraja-deployment.md)
- [Requirements (SRS)](docs/SRS.md)
- [Project plan](docs/PROJECT_PLAN.md)
