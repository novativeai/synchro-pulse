# Synchro Pulse — database (`synchro` schema)

Reproducible Postgres schema, Row Level Security, and reference seed for the
`synchro` schema, reverse-engineered from `src/lib/database.types.ts` and the
queries each module runs.

## Migrations (apply in order)

| File | Contents |
|---|---|
| `20260608090000_synchro_schema.sql` | Schema, 13 enums, 33 tables, FKs, indexes, `updated_at` triggers |
| `20260608090100_synchro_rls.sql` | RLS helper functions, RLS on every table (83 policies), grants, PostgREST exposure |
| `20260608090200_synchro_seed_reference.sql` | Global reference catalogs — lab tests (LOINC), CVX vaccines, starter formulary |

### Apply with the Supabase CLI

```bash
supabase db push          # against a linked project
# or, against any Postgres connection string:
for f in supabase/migrations/*.sql; do psql "$DATABASE_URL" -f "$f"; done
```

The files are idempotent (`if not exists`, `on conflict do nothing`, guarded
enum/trigger creation) and safe to re-run.

## Security model

- **Tenant isolation.** A user only reaches rows of centers where they are an
  *active* `staff` member. `anon` is granted nothing → unauthenticated requests
  see nothing.
- **Role gates.** Writes are restricted to the roles that own the matching
  permission in [`src/lib/rbac.ts`](../src/lib/rbac.ts) (e.g. only `admin`/`doctor`
  write encounters; only `admin`/`pharmacist` touch pharmacy; `billing`/`admin`
  for invoices).
- **Sensitive patients.** `patients.sensitive = true` rows are hidden from
  non-clinical roles (receptionist, billing, viewer).
- **Immutable audit.** `audit_log` is append-only — no `UPDATE`/`DELETE` policy
  *and* those privileges are revoked from `authenticated`.

RLS helpers (`is_center_staff`, `has_role`, `current_staff_id`, plus
`has_any_role`, `has_role_any`, `is_active_staff`) are `SECURITY DEFINER` with a
locked `search_path`, so policies that read `staff`/`role_assignments` do not
recurse through RLS.

## Requirements for the app to reach the schema

1. **Exposed schema.** PostgREST must expose `synchro`. The RLS migration sets
   `pgrst.db_schemas = 'public, graphql_public, synchro'` on the `authenticator`
   role automatically (guarded so it is a no-op off Supabase). If you manage
   exposed schemas via the dashboard instead, add `synchro` under
   *Settings → API → Exposed schemas*. The clients pin `db: { schema: 'synchro' }`.
2. **Service role key.** `SUPABASE_SERVICE_ROLE_KEY` is required for first-run
   provisioning (`/api/auth/onboard`) and staff invites (`/api/staff/invite`):
   both create rows the calling user cannot yet see under RLS, so they run with
   the service role after verifying the user's identity.
