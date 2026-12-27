# Production deployment

## Architecture

The application runs as a standalone TanStack Start/Nitro Node.js server. PostgreSQL, Auth, and Storage are provided by Supabase Cloud or by a separately managed self-hosted Supabase installation.

The application container does **not** contain PostgreSQL or Supabase.

## Required environment

Copy `.env.example` to `.env` and provide:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

`SUPABASE_SERVICE_ROLE_KEY` is server-only and must never use a `VITE_` prefix.

`GALLERY_GRANT_SECRET` is not currently read by the application, so it is intentionally not required for this build.

## Database

Run every file in `supabase/migrations/` against the target Supabase project in filename order. In particular, the commercial payment migration creates:

`public.studio_quote_payments`

The migration also enables RLS and restricts payment operations to users with the `admin` role.

The target Supabase project must also contain the application's required `media` and `branding` storage buckets and their policies.

Create/register at least one Supabase Auth user and grant it the `admin` role in `public.user_roles`.

## Build without Docker

Requirements: Bun 1.2+ and Node-compatible Linux runtime.

```bash
bun install --frozen-lockfile
bun run typecheck
bun run build:node
bun start
```

The Node production bundle is emitted under `.output/`.

## Docker

```bash
cp .env.example .env
# edit .env

docker compose up -d --build
```

The application listens on port 3000 inside the container.

For a public deployment, put it behind HTTPS (for example Caddy or Nginx) and proxy the public domain to port 3000.

## First deployment checklist

1. Supabase project is reachable from the target machine.
2. All migrations have been applied in order.
3. Storage buckets and policies exist.
4. At least one Auth user has the `admin` role.
5. All production environment variables are present.
6. `bun run typecheck` succeeds.
7. `bun run build:node` succeeds.
8. Start the Nitro server and verify the admin login.
9. Upload one test photo, open its private gallery link, and verify download/favorite behavior.
10. Create one quote, generate its client link, and verify accept/reject/payment flows.
