# Matjari

Multi-store e-commerce SaaS: one Next.js app serving the platform admin, store dashboards and storefronts.

## Getting started

Requires Node 22 and Docker (or any PostgreSQL 16 with databases `matjari` and `matjari_test`).

```bash
docker compose up -d        # PostgreSQL 16 on :5432, creates matjari and matjari_test
cp .env.example .env        # adjust values if needed
npm install
npm run db:migrate          # apply migrations (available once Prisma is added)
npm run db:seed             # seed the platform admin
npm run dev
```

Open http://my.matjari.localhost:3000 (`*.localhost` resolves to 127.0.0.1 in modern browsers).

## Scripts

- `npm run dev` / `build` / `start` - Next.js
- `npm run lint`, `npm run typecheck`
- `npm test` - Vitest unit tests (`tests/unit`)
- `npm run test:e2e` - Playwright (`tests/e2e`, phone viewport 390x844)
- `npm run db:migrate`, `db:reset`, `db:seed` - Prisma
