# Synchro Pulse

Healthcare management platform with a built-in AI data pipeline. Clinical workflows for clinics, hospitals, pharmacies, and imaging centers — patients, appointments, encounters (SOAP + ICD-10), vitals, labs, imaging (Cloudflare R2), prescriptions, MAR, immunizations, pharmacy, billing — plus a federated-ready AI Data Lake that curates de-identified training datasets from every clinical surface.

## Stack

- Next.js 16 (App Router, Turbopack)
- React 19
- TypeScript (strict)
- Supabase (Postgres + RLS + Auth + Realtime), `synchro` schema
- Cloudflare R2 (S3-compatible) for imaging files
- pnpm

## Local setup

```bash
pnpm install
cp .env.example .env.local   # fill in your keys
pnpm dev
```

Required env vars:

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=   # optional — required for /api/staff/invite

R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_ENDPOINT=
R2_PUBLIC_URL=
R2_PREFIX=synchro-pulse

DEID_SALT=                    # set a long random string for the AI export pipeline
```

## Modules

| Area | Routes |
|---|---|
| Auth | `/auth/sign-in`, `/auth/sign-up`, `/auth/onboarding` |
| Clinical | `/patients`, `/appointments`, `/encounters`, `/vitals`, `/immunizations` |
| Diagnostics | `/labs`, `/imaging` |
| Operations | `/prescriptions`, `/mar`, `/pharmacy`, `/billing` |
| Intelligence | `/surveillance`, `/ai-data` |
| Admin | `/staff`, `/audit`, `/settings` |

## AI data pipeline (entry side)

Eight de-identified source types in the AI Data Lake:

1. **Imaging studies** + files + annotations + AI findings
2. **Vital trajectories** — longitudinal BP, HR, SpO₂, weight, etc.
3. **Lab trajectories** — longitudinal lab values per test code
4. **Diagnosis sequences** — ordered ICD-10 progression
5. **Encounter SOAP text** — with regex PHI scrub
6. **Immunizations** — CVX + dose number + age band
7. **Medication administrations (MAR)** — per-dose with controlled-substance witness
8. **Encounter attachments** — ECGs, wound photos, scanned documents

Every export applies: SHA-256 salted pseudonyms · HIPAA Safe Harbor §164.514 age generalization · per-patient consistent date shift (±365d) · postal code truncated to 3 chars · free-text PHI regex scrub. Cohort builder, dataset versioning with immutable manifest hash, deterministic train/val/test split by patient, bias/representation stats, and consent-revocation reverse-index all live in `/ai-data/[id]`.

## Build

```bash
pnpm build    # production build
pnpm lint     # eslint (zero errors / zero warnings)
pnpm start    # production server
```

## License

Private — Novative.
