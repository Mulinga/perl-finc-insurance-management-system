# Development Setup

## Prerequisites

- Node.js current LTS release and npm.
- Git.
- GitHub access to this private repository.
- Supabase project access (after it has been provisioned).

## Repository workflow

1. Clone the repository.
2. Create a feature branch from `main`.
3. Make one focused change.
4. Run formatting, linting, tests and production build.
5. Push the branch and open a pull request.
6. Request review from the other developer.
7. Merge only after review and checks pass.

Example branch names:
- `feature/app-shell`
- `feature/authentication`
- `feature/client-management`
- `feature/daraja-integration`

## Environment variables

Create a local `.env.local` file (never commit it). A future frontend setup may require:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Privileged secrets (for example Supabase service-role key, Daraja consumer secret, email provider key) must never use a `VITE_*` variable or be exposed to the browser. Store these in the secured backend/Edge Function environment.

## Initial application scaffold

The application scaffold will be added after the team confirms the repository is ready and Supabase project configuration has been agreed. Keep database changes in version-controlled migration files.
