# Matjari

Multi-store e-commerce SaaS: one Next.js app serving the platform admin, store dashboards and storefronts.

## Getting started

Requires Node 22 and Docker (or any PostgreSQL 16 with databases `matjari` and `matjari_test`).

```bash
docker compose up -d        # PostgreSQL 16 on :5432, creates matjari and matjari_test
cp .env.example .env        # adjust values if needed
npm install
npm run db:migrate          # apply the Prisma migrations to the dev database
npm run db:seed             # reference data (currencies, Syria and its governorates, default plan,
                            # add-ons, product types) and the platform admin
npm run dev
```

Open http://my.matjari.localhost:3000 (`*.localhost` resolves to 127.0.0.1 in modern browsers). The admin
site is http://admin.matjari.localhost:3000; sign in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. The
seeded admin must choose a new password at first login. Re-running the seed never changes an existing
admin's password, so changing `SEED_ADMIN_PASSWORD` later has no effect on an admin that already exists. If the
`SEED_ADMIN_EMAIL` already belongs to a user who is not a platform admin, the seed warns and does not promote them.

## Tests

Unit and end-to-end tests only ever use the test database: its URL comes from `TEST_DATABASE_URL`
(default `postgresql://postgres:postgres@localhost:5432/matjari_test`) and the suites refuse any database
whose name does not end in `_test`.

- `npm test` - Vitest unit tests (`tests/unit`). Global setup resets the test database and applies the migrations.
- `npm run test:e2e` - Playwright (`tests/e2e`, phone viewport 390x844). Global setup recreates and seeds the
  test database, then Playwright starts `npm run dev` against it on port 3000 (stop any dev server first).
  Run it separately from `npm test`, not at the same time. It runs twice: subdomain mode
  (`playwright.config.ts`, also `npm run test:e2e:subdomains`) and then preview path mode
  (`playwright.preview.config.ts`: `ROOT_DOMAIN=localhost:3000`, `PREVIEW_PATH_ROUTING=true`, also
  `npm run test:e2e:preview`).

## Scripts

- `npm run dev` / `build` / `start` - Next.js
- `npm run lint`, `npm run typecheck`
- `npm test`, `npm run test:e2e` - see Tests
- `npm run db:migrate`, `db:reset`, `db:seed` - Prisma (development)
- `npm run db:deploy` - `prisma migrate deploy` (production)
- `npm run vercel-build` - what Vercel runs (`scripts/vercel-build.mjs`): `prisma generate`, then
  `prisma migrate deploy` and `prisma db seed` only when `VERCEL_ENV=production`, then `next build`

## Deploying

Step-by-step guide for Vercel + Neon (no local commands needed): [docs/deploy-vercel.md](docs/deploy-vercel.md).

- `ROOT_DOMAIN`: the base domain (e.g. `matjari.app`). The app routes by host: `admin.ROOT_DOMAIN`,
  `my.ROOT_DOMAIN` and `{slug}.ROOT_DOMAIN`, so point wildcard DNS for `*.ROOT_DOMAIN` (and the root) at the
  app and serve a TLS certificate that covers `*.ROOT_DOMAIN`.
- `PREVIEW_PATH_ROUTING=true` (default `false`): single-host mode for a deployment without its own domain
  (e.g. `ROOT_DOMAIN=matjari-preview.vercel.app`). Every section is on `ROOT_DOMAIN`: `/_dashboard/...`,
  `/_admin/...`, `/_s/{slug}/...`, everything else is marketing. All links and redirects are built by
  `server/routing/urls.ts`, so they follow the mode. Admin and dashboard use separate session cookies
  (`matjari_session_admin`, `matjari_session_dash`), so both can be signed in at once.
- `DATABASE_URL` / `DIRECT_URL`: the app always connects with `DATABASE_URL` (on Neon the pooled `-pooler`
  string). Prisma CLI commands (migrations) and the seed use `DIRECT_URL` when it is set (Neon's direct string).
  On Vercel, scope the database and `SEED_ADMIN_*` variables to Production only. `vercel.json` pins functions
  to `fra1` (Frankfurt, next to the Neon database).
- `TRUSTED_PROXY_HOPS` is required in production: the number of reverse proxies in front of the app that
  append to `X-Forwarded-For` (0 if clients connect directly; 1 on Vercel, which overwrites the header with the
  client IP). Set it per deployment; a wrong value makes the
  client IP used for rate limits and audit logs spoofable or wrong. `next build` runs with
  `NODE_ENV=production`, so the variable must be set wherever the app is built too.
- `AUDIT_SALT`: a long random string. Audit logs and rate limits store `sha256(ip + AUDIT_SALT)`; changing the
  salt breaks continuity with IP hashes recorded before.
- `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`: the first platform admin. The password must be at least 8
  characters and the seed refuses the `.env.example` placeholder in production; the admin is forced to change
  it at first login.
- Apply migrations with `npm run db:deploy`, then `npm run db:seed`, then `npm run build && npm start`.
- The signup rate limiter is in memory, so it only works with a single app instance. Move it to Redis or the
  database before running more than one instance.
