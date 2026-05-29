import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // RLS will only return the patient if the caller is staff at the patient's center.
  const { data: patient } = await supabase.from('patients').select('*').eq('id', id).maybeSingle();
  if (!patient) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // Caller must be staff at the patient's center with patients.export — we cheaply confirm role membership here.
  const { data: callerStaff } = await supabase
    .from('staff')
    .select('id, full_name, title')
    .eq('user_id', user.id)
    .eq('center_id', patient.center_id)
    .eq('active', true)
    .maybeSingle();
  if (!callerStaff) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { data: roleRows } = await supabase
    .from('role_assignments')
    .select('role')
    .eq('staff_id', callerStaff.id);
  const exporterRoles = new Set((roleRows ?? []).map((r) => r.role));
  if (!exporterRoles.has('admin') && !exporterRoles.has('doctor')) {
    return NextResponse.json({ error: 'Only admin or doctor can export a patient record' }, { status: 403 });
  }

  // Pull every clinical surface for this patient.
  const [
    encs, dxs, vit, lab, img, imgFiles, rx, mar, imm,
  ] = await Promise.all([
    supabase.from('encounters').select('*').eq('patient_id', id).order('encounter_date', { ascending: false }),
    supabase.from('diagnoses').select('*').eq('patient_id', id).order('created_at', { ascending: false }),
    supabase.from('vitals').select('*').eq('patient_id', id).order('recorded_at', { ascending: false }),
    supabase.from('lab_orders').select('*, test:lab_tests(name, unit, ref_low, ref_high)').eq('patient_id', id).order('ordered_at', { ascending: false }),
    supabase.from('imaging_studies').select('*').eq('patient_id', id).order('created_at', { ascending: false }),
    supabase.from('imaging_files').select('id, study_id, file_name, mime_type, size_bytes, created_at').in('study_id', []), // placeholder, replaced below
    supabase.from('prescriptions').select('*, medication:medications(name, generic_name, strength, form, route, controlled)').eq('patient_id', id).order('prescribed_at', { ascending: false }),
    supabase.from('medication_administrations').select('*').eq('patient_id', id).order('scheduled_at', { ascending: false, nullsFirst: false }),
    supabase.from('immunizations').select('*, vaccine:vaccines(cvx_code, name, short_name, vaccine_group)').eq('patient_id', id).order('administered_at', { ascending: false }),
  ]);
  void imgFiles; // we re-query with study IDs below

  const studyIds = (img.data ?? []).map((s) => s.id);
  let imagingFilesList: Array<{ id: string; study_id: string; file_name: string; mime_type: string | null; size_bytes: number | null; created_at: string }> = [];
  if (studyIds.length) {
    const { data: files } = await supabase
      .from('imaging_files')
      .select('id, study_id, file_name, mime_type, size_bytes, created_at')
      .in('study_id', studyIds);
    imagingFilesList = files ?? [];
  }

  // Audit the export.
  await supabase.from('audit_log').insert({
    user_id: user.id,
    staff_id: callerStaff.id,
    center_id: patient.center_id,
    action: 'export',
    entity: 'patient',
    entity_id: patient.id,
    metadata: { mrn: patient.mrn, exporter: callerStaff.full_name },
  });

  const payload = {
    document: {
      title: 'Patient Health Record — HIPAA Right of Access Export',
      generated_at: new Date().toISOString(),
      generated_by: { staff_id: callerStaff.id, name: callerStaff.full_name, title: callerStaff.title },
      patient_token: patient.id,
    },
    patient,
    encounters: encs.data ?? [],
    diagnoses: dxs.data ?? [],
    vitals: vit.data ?? [],
    lab_orders: lab.data ?? [],
    imaging_studies: img.data ?? [],
    imaging_files: imagingFilesList,
    prescriptions: rx.data ?? [],
    medication_administrations: mar.data ?? [],
    immunizations: imm.data ?? [],
    notice: 'Imaging files are referenced by ID only. To obtain the binary images, request signed download URLs via the imaging module or include them in a separate transmission per your privacy officer.',
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="patient-${patient.mrn}-record-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
