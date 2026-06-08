/**
 * Synchro Pulse — RLS smoke test
 * -----------------------------------------------------------------------------
 * Drives the critical security path end-to-end and reports, line by line,
 * whether any of the `synchro` RLS policies block (or wrongly allow) a step:
 *
 *   Sign-up  ->  Onboarding (center + Médecin/doctor role)  ->  create Patient
 *            ->  create Encounter (SOAP)  ->  read-back  ->  cross-tenant denial
 *
 * The onboarding bootstrap is performed with the service role (exactly like
 * /api/auth/onboard), then every clinical write is attempted with the *user's*
 * JWT so the policies are actually exercised. A second, unaffiliated user proves
 * tenant isolation (expected to be blocked / see nothing).
 *
 * Run (no server needed — talks straight to Supabase):
 *   node --experimental-strip-types smoke-test.ts
 *   # or:  npx tsx smoke-test.ts   /   pnpm smoke-test
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
 * SUPABASE_SERVICE_ROLE_KEY from the environment or .env.local. If they are
 * absent it prints a clear notice and exits 0 (skipped, never crashes).
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

// ---------------------------------------------------------------------------
// env
// ---------------------------------------------------------------------------
function loadEnv(): Record<string, string> {
  const env: Record<string, string> = { ...process.env } as Record<string, string>;
  try {
    const raw = readFileSync(new URL('./.env.local', import.meta.url), 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!(key in env) || !env[key]) env[key] = value;
    }
  } catch {
    // .env.local is optional; rely on process.env.
  }
  return env;
}

// ---------------------------------------------------------------------------
// pretty logging
// ---------------------------------------------------------------------------
const C = {
  reset: '\x1b[0m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m',
  yellow: '\x1b[33m', cyan: '\x1b[36m', bold: '\x1b[1m',
};
let passed = 0;
let failed = 0;
let blocked = 0;

function step(n: number, label: string): void {
  console.log(`\n${C.bold}${C.cyan}[${n}] ${label}${C.reset}`);
}
function pass(msg: string): void {
  passed += 1;
  console.log(`   ${C.green}✓ PASS${C.reset} ${msg}`);
}
function fail(msg: string): void {
  failed += 1;
  console.log(`   ${C.red}✗ FAIL${C.reset} ${msg}`);
}
/** An expected RLS denial — the policy did its job. */
function blockedOk(msg: string): void {
  blocked += 1;
  console.log(`   ${C.yellow}⛔ RLS BLOCK (expected)${C.reset} ${msg}`);
}

interface PgErr { message?: string; code?: string; details?: string | null }
function isRlsDenial(err: PgErr | null): boolean {
  if (!err) return false;
  const m = (err.message ?? '').toLowerCase();
  return err.code === '42501'
    || m.includes('row-level security')
    || m.includes('row level security')
    || m.includes('permission denied')
    || m.includes('violates row-level');
}
function describe(err: PgErr | null): string {
  if (!err) return '';
  return `${err.code ? `[${err.code}] ` : ''}${err.message ?? 'unknown error'}`;
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = env.SUPABASE_SERVICE_ROLE_KEY;

  console.log(`${C.bold}Synchro Pulse · RLS smoke test${C.reset}`);

  if (!url || !anon) {
    console.warn(`${C.yellow}⚠ NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY absents — test ignoré.${C.reset}`);
    process.exit(0);
  }
  if (!service) {
    console.warn(`${C.yellow}⚠ SUPABASE_SERVICE_ROLE_KEY absent — onboarding ne peut pas être provisionné, test ignoré.${C.reset}`);
    process.exit(0);
  }

  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const admin = createClient(url, service, { db: { schema: 'synchro' }, auth: { persistSession: false, autoRefreshToken: false } });

  const userA = { email: `dr.smoke+${stamp}@synchro.test`, password: `Pw!${stamp}aA1` };
  const userB = { email: `intruder.smoke+${stamp}@synchro.test`, password: `Pw!${stamp}bB2` };

  // Track created resources for cleanup.
  let centerId: string | null = null;
  let userAId: string | null = null;
  let userBId: string | null = null;

  try {
    // ---- 1. Inscription -------------------------------------------------------
    step(1, 'Inscription (sign-up) du Dr. utilisateur A');
    const signUp = await createClient(url, anon, { auth: { persistSession: false } })
      .auth.signUp({ email: userA.email, password: userA.password });
    if (signUp.error) {
      // Fall back to a confirmed admin-created user (project may require email confirm).
      console.log(`   ${C.dim}signUp: ${signUp.error.message} → bascule sur admin.createUser (email confirmé)${C.reset}`);
    }
    if (!signUp.data.user) {
      const created = await admin.auth.admin.createUser({ email: userA.email, password: userA.password, email_confirm: true });
      if (created.error || !created.data.user) {
        fail(`Impossible de créer l'utilisateur A: ${created.error?.message ?? 'inconnu'}`);
        return;
      }
      userAId = created.data.user.id;
    } else {
      userAId = signUp.data.user.id;
    }
    pass(`Utilisateur A créé (${userAId})`);

    // Authenticate A on a user-scoped client (carries A's JWT for all calls).
    const clientA = createClient(url, anon, { db: { schema: 'synchro' }, auth: { persistSession: false, autoRefreshToken: false } });
    const signInA = await clientA.auth.signInWithPassword(userA);
    if (signInA.error || !signInA.data.session) {
      fail(`Connexion A impossible: ${signInA.error?.message ?? 'pas de session'}`);
      return;
    }
    pass('Session JWT obtenue pour A');

    // ---- 2. Onboarding (center + rôle Médecin) -------------------------------
    step(2, 'Onboarding — création du centre + rôle Médecin (service role, comme /api/auth/onboard)');
    const centerIns = await admin.from('centers')
      .insert({ name: `Clinique Smoke ${stamp}`, type: 'clinic', country: 'FR' })
      .select().single();
    if (centerIns.error || !centerIns.data) {
      fail(`Création centre: ${describe(centerIns.error)}`);
      return;
    }
    centerId = centerIns.data.id as string;
    pass(`Centre créé (${centerId})`);

    const staffIns = await admin.from('staff')
      .insert({ user_id: userAId, center_id: centerId, full_name: 'Dr A Smoke', initials: 'AS', email: userA.email, color: '#38bdf8', active: true })
      .select().single();
    if (staffIns.error || !staffIns.data) {
      fail(`Création staff: ${describe(staffIns.error)}`);
      return;
    }
    const staffAId = staffIns.data.id as string;
    const roleIns = await admin.from('role_assignments').insert({ staff_id: staffAId, role: 'doctor' });
    if (roleIns.error) {
      fail(`Attribution rôle doctor: ${describe(roleIns.error)}`);
      return;
    }
    pass('Rôle "doctor" (Médecin) attribué à A');

    // ---- 3. Création Patient (JWT du Dr A, soumis aux RLS) -------------------
    step(3, 'Création d’un Patient en tant que Dr A (RLS patients_insert)');
    const patIns = await clientA.from('patients')
      .insert({ center_id: centerId, mrn: `MRN-${stamp}`, first_name: 'Jean', last_name: 'Test', gender: 'male' })
      .select().single();
    if (patIns.error || !patIns.data) {
      if (isRlsDenial(patIns.error)) fail(`RLS a bloqué un Médecin légitime: ${describe(patIns.error)}`);
      else fail(`Création patient: ${describe(patIns.error)}`);
      return;
    }
    const patientId = patIns.data.id as string;
    pass(`Patient créé par le Médecin (${patientId})`);

    // ---- 4. Création Encounter SOAP (JWT du Dr A) ---------------------------
    step(4, 'Création d’une Encounter SOAP en tant que Dr A (RLS encounters_write)');
    const encIns = await clientA.from('encounters')
      .insert({
        center_id: centerId, patient_id: patientId, provider_id: staffAId, status: 'draft',
        chief_complaint: 'Toux fébrile depuis 3 jours',
        subjective: 'Patient rapporte fièvre à 38.5°C, toux productive.',
        objective: 'Auscultation: râles bronchiques base droite. SpO2 96%.',
        assessment: 'Suspicion de bronchite aiguë.',
        plan: 'Repos, hydratation, contrôle à 72h.',
      })
      .select().single();
    if (encIns.error || !encIns.data) {
      if (isRlsDenial(encIns.error)) fail(`RLS a bloqué une Encounter légitime: ${describe(encIns.error)}`);
      else fail(`Création encounter: ${describe(encIns.error)}`);
      return;
    }
    pass(`Encounter SOAP créée (${encIns.data.id as string})`);

    // ---- 5. Lecture (le Médecin doit voir son patient) ----------------------
    step(5, 'Relecture du patient par Dr A (RLS patients_select)');
    const readA = await clientA.from('patients').select('id, first_name').eq('id', patientId);
    if (readA.error) fail(`Lecture patient par A: ${describe(readA.error)}`);
    else if ((readA.data?.length ?? 0) === 0) fail('A ne voit pas son propre patient (RLS trop stricte).');
    else pass(`A voit ${readA.data.length} patient(s) de son centre`);

    // ---- 6. Isolation tenant — utilisateur B sans affiliation ---------------
    step(6, 'Isolation: un utilisateur B non-affilié ne doit RIEN voir ni écrire');
    const createdB = await admin.auth.admin.createUser({ email: userB.email, password: userB.password, email_confirm: true });
    if (createdB.error || !createdB.data.user) {
      fail(`Création utilisateur B: ${createdB.error?.message ?? 'inconnu'}`);
    } else {
      userBId = createdB.data.user.id;
      const clientB = createClient(url, anon, { db: { schema: 'synchro' }, auth: { persistSession: false, autoRefreshToken: false } });
      const signInB = await clientB.auth.signInWithPassword(userB);
      if (signInB.error || !signInB.data.session) {
        fail(`Connexion B impossible: ${signInB.error?.message ?? 'pas de session'}`);
      } else {
        // 6a. B tente de LIRE les patients du centre de A → doit renvoyer 0 ligne.
        const readB = await clientB.from('patients').select('id').eq('center_id', centerId);
        if (readB.error && isRlsDenial(readB.error)) blockedOk(`Lecture refusée à B: ${describe(readB.error)}`);
        else if ((readB.data?.length ?? 0) === 0) blockedOk('B ne voit aucun patient du centre de A (0 ligne).');
        else fail(`FUITE: B voit ${readB.data?.length} patient(s) d’un autre centre !`);

        // 6b. B tente d'ÉCRIRE un patient dans le centre de A → doit être bloqué.
        const writeB = await clientB.from('patients')
          .insert({ center_id: centerId, mrn: `HACK-${stamp}`, first_name: 'Mal', last_name: 'Icious', gender: 'unknown' })
          .select().single();
        if (writeB.error && isRlsDenial(writeB.error)) blockedOk(`Écriture refusée à B: ${describe(writeB.error)}`);
        else if (writeB.error) blockedOk(`Écriture refusée à B: ${describe(writeB.error)}`);
        else fail('FUITE: B a pu créer un patient dans le centre de A !');
      }
    }
  } finally {
    // ---- Cleanup ------------------------------------------------------------
    step(7, 'Nettoyage (service role)');
    if (centerId) {
      const del = await admin.from('centers').delete().eq('id', centerId);
      console.log(del.error ? `   ${C.dim}centre non supprimé: ${describe(del.error)}${C.reset}` : `   ${C.dim}centre + données liées supprimés${C.reset}`);
    }
    for (const id of [userAId, userBId]) {
      if (id) await admin.auth.admin.deleteUser(id).catch(() => undefined);
    }
    console.log(`   ${C.dim}utilisateurs de test supprimés${C.reset}`);

    // ---- Bilan --------------------------------------------------------------
    console.log(`\n${C.bold}Bilan:${C.reset} ${C.green}${passed} PASS${C.reset} · ${C.yellow}${blocked} RLS BLOCK attendus${C.reset} · ${C.red}${failed} FAIL${C.reset}`);
    if (failed > 0) {
      console.log(`${C.red}${C.bold}RLS smoke test ÉCHOUÉ${C.reset}`);
      process.exit(1);
    }
    console.log(`${C.green}${C.bold}RLS smoke test OK — les politiques laissent passer le légitime et bloquent l’intrus.${C.reset}`);
  }
}

main().catch((err: unknown) => {
  console.error('\nErreur inattendue du smoke test:', err);
  process.exit(1);
});
