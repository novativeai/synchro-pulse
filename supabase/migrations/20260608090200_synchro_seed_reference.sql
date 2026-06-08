-- =============================================================================
-- Synchro Pulse — 0003 · Reference catalog seed (global, no PHI, no center)
-- -----------------------------------------------------------------------------
-- Populates the shared lookup tables the UI reads from: lab tests, a starter
-- formulary, and the core CVX vaccine catalog. Idempotent — safe to re-run.
-- Center-scoped clinical data is created by the application, not seeded here.
-- =============================================================================

-- Lab tests (code = LOINC) ---------------------------------------------------
insert into synchro.lab_tests (code, name, unit, ref_low, ref_high, category) values
  ('718-7',   'Hemoglobin',                 'g/dL',    13.5, 17.5, 'Hematology'),
  ('4544-3',  'Hematocrit',                 '%',       38.8, 50.0, 'Hematology'),
  ('6690-2',  'Leukocytes (WBC)',           '10*3/uL', 4.5,  11.0, 'Hematology'),
  ('777-3',   'Platelets',                  '10*3/uL', 150,  400,  'Hematology'),
  ('2345-7',  'Glucose',                    'mg/dL',   70,   99,   'Chemistry'),
  ('2160-0',  'Creatinine',                 'mg/dL',   0.7,  1.3,  'Chemistry'),
  ('3094-0',  'Urea nitrogen (BUN)',        'mg/dL',   7,    20,   'Chemistry'),
  ('2951-2',  'Sodium',                     'mmol/L',  135,  145,  'Chemistry'),
  ('2823-3',  'Potassium',                  'mmol/L',  3.5,  5.1,  'Chemistry'),
  ('2075-0',  'Chloride',                   'mmol/L',  98,   107,  'Chemistry'),
  ('1920-8',  'Aspartate aminotransferase', 'U/L',     10,   40,   'Liver'),
  ('1742-6',  'Alanine aminotransferase',   'U/L',     7,    56,   'Liver'),
  ('2093-3',  'Cholesterol, total',         'mg/dL',   0,    200,  'Lipids'),
  ('2571-8',  'Triglycerides',              'mg/dL',   0,    150,  'Lipids'),
  ('4548-4',  'Hemoglobin A1c',             '%',       4.0,  5.6,  'Endocrine'),
  ('3016-3',  'Thyroid stimulating hormone','mIU/L',   0.4,  4.0,  'Endocrine'),
  ('1988-5',  'C-reactive protein',         'mg/L',    0,    5,    'Inflammation'),
  ('2160-0B', 'Troponin I',                 'ng/mL',   0,    0.04, 'Cardiac')
on conflict (code) do nothing;

-- Vaccines (cvx_code = CDC CVX) ----------------------------------------------
insert into synchro.vaccines (cvx_code, name, short_name, vaccine_group, schedule_doses, min_age_months, max_age_months, routes) values
  ('08',  'Hepatitis B, pediatric',            'HepB',    'Hepatitis B',  3, 0,   216,  array['IM']),
  ('20',  'DTaP',                              'DTaP',    'DTaP',         5, 2,   84,   array['IM']),
  ('10',  'Inactivated poliovirus (IPV)',      'IPV',     'Polio',        4, 2,   216,  array['IM','SC']),
  ('03',  'MMR',                               'MMR',     'MMR',          2, 12,  null, array['SC']),
  ('21',  'Varicella',                         'VAR',     'Varicella',    2, 12,  null, array['SC']),
  ('83',  'Hepatitis A, pediatric/adolescent', 'HepA',    'Hepatitis A',  2, 12,  216,  array['IM']),
  ('48',  'Hib (PRP-T)',                       'Hib',     'Hib',          4, 2,   60,   array['IM']),
  ('133', 'Pneumococcal conjugate PCV13',      'PCV13',   'Pneumococcal', 4, 2,   null, array['IM']),
  ('116', 'Rotavirus, pentavalent',           'RV5',     'Rotavirus',    3, 2,   8,    array['PO']),
  ('150', 'Influenza, quadrivalent injectable','IIV4',    'Influenza',    1, 6,   null, array['IM']),
  ('208', 'COVID-19 mRNA',                     'COVID-19','COVID-19',     2, 6,   null, array['IM']),
  ('115', 'Tdap',                              'Tdap',    'Tdap',         1, 132, null, array['IM']),
  ('62',  'HPV9',                              'HPV9',    'HPV',          3, 108, 312,  array['IM']),
  ('114', 'Meningococcal MCV4',                'MCV4',    'Meningococcal',2, 132, null, array['IM'])
on conflict (cvx_code) do nothing;

-- Starter formulary — only when the catalog is empty (no natural unique key).
insert into synchro.medications (name, generic_name, form, strength, route, category, controlled)
select * from (values
  ('Amoxicillin',       'amoxicillin',          'capsule', '500 mg', 'PO', 'Antibiotic',      false),
  ('Azithromycin',      'azithromycin',         'tablet',  '250 mg', 'PO', 'Antibiotic',      false),
  ('Lisinopril',        'lisinopril',           'tablet',  '10 mg',  'PO', 'Antihypertensive',false),
  ('Amlodipine',        'amlodipine',           'tablet',  '5 mg',   'PO', 'Antihypertensive',false),
  ('Metformin',         'metformin',            'tablet',  '500 mg', 'PO', 'Antidiabetic',    false),
  ('Atorvastatin',      'atorvastatin',         'tablet',  '20 mg',  'PO', 'Statin',          false),
  ('Levothyroxine',     'levothyroxine',        'tablet',  '50 mcg', 'PO', 'Thyroid',         false),
  ('Albuterol',         'albuterol',            'inhaler', '90 mcg', 'INH','Bronchodilator',  false),
  ('Omeprazole',        'omeprazole',           'capsule', '20 mg',  'PO', 'PPI',             false),
  ('Ibuprofen',         'ibuprofen',            'tablet',  '400 mg', 'PO', 'NSAID',           false),
  ('Acetaminophen',     'acetaminophen',        'tablet',  '500 mg', 'PO', 'Analgesic',       false),
  ('Prednisone',        'prednisone',           'tablet',  '10 mg',  'PO', 'Corticosteroid',  false),
  ('Insulin glargine',  'insulin glargine',     'vial',    '100 U/mL','SC','Insulin',         false),
  ('Ondansetron',       'ondansetron',          'tablet',  '4 mg',   'PO', 'Antiemetic',      false),
  ('Morphine sulfate',  'morphine',             'vial',    '10 mg/mL','IV','Opioid analgesic', true),
  ('Oxycodone',         'oxycodone',            'tablet',  '5 mg',   'PO', 'Opioid analgesic', true),
  ('Lorazepam',         'lorazepam',            'tablet',  '1 mg',   'PO', 'Benzodiazepine',   true),
  ('Fentanyl',          'fentanyl',             'patch',   '25 mcg/h','TD','Opioid analgesic', true)
) as m(name, generic_name, form, strength, route, category, controlled)
where not exists (select 1 from synchro.medications);
