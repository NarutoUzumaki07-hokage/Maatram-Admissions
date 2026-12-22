# Maatram OCR Validation Engine — Module 1: Importer

Next.js + TypeScript + Supabase PostgreSQL module for importing Google Forms CSV exports into normalized applicant tables.

## 1. Setup Environment Variables

Copy `.env.example` to `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
IMPORTER_MAX_FILE_BYTES=5242880
```

> `SUPABASE_SERVICE_ROLE_KEY` is only ever read inside server-side Route Handlers and `src/lib/supabase/server.ts`.

## 2. Run Supabase SQL Migration

Run [`supabase/migrations/001_importer_schema.sql`](./supabase/migrations/001_importer_schema.sql) in your Supabase SQL Editor. It creates:
- `import_batches`, `applicants`, `applicant_parents`, `applicant_addresses`, `applicant_academics`, `applicant_documents`, `import_records`
- `import_applicant_atomic(...)` RPC for single-transaction applicant inserts
- Row Level Security (RLS) enabled on all tables

## 3. Run & Test

```bash
npm install
npm test
npm run lint
npm run build
npm run dev
```

## 4. Routes

- `/dashboard` — Total applicants, imported records, latest import status, recent batches
- `/importer` — CSV upload (includes a one-click **Test with Sample CSV** button)
- `/importer/preview` — Field mapping, validation classification, applicant inspector, atomic import & CSV report download
- `/importer/history` — Batch import audit history
- `/applicants` — Search & filter imported applicants
