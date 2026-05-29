// Subset of common ICD-10 codes for in-app picker.
// Production deployments load the full CMS ICD-10 catalog into a `synchro.icd10` table.
export interface Icd10Entry {
  code: string;
  description: string;
  category?: string;
}

export const ICD10_COMMON: Icd10Entry[] = [
  // Infectious
  { code: 'A09', description: 'Infectious gastroenteritis and colitis, unspecified', category: 'Infectious' },
  { code: 'B34.9', description: 'Viral infection, unspecified', category: 'Infectious' },
  { code: 'U07.1', description: 'COVID-19, virus identified', category: 'Infectious' },
  { code: 'J09.X2', description: 'Influenza due to novel A virus with other respiratory manifestations', category: 'Infectious' },
  { code: 'A41.9', description: 'Sepsis, unspecified organism', category: 'Infectious' },
  // Respiratory
  { code: 'J18.9', description: 'Pneumonia, unspecified organism', category: 'Respiratory' },
  { code: 'J45.909', description: 'Unspecified asthma, uncomplicated', category: 'Respiratory' },
  { code: 'J44.9', description: 'Chronic obstructive pulmonary disease, unspecified', category: 'Respiratory' },
  { code: 'J06.9', description: 'Acute upper respiratory infection, unspecified', category: 'Respiratory' },
  { code: 'J20.9', description: 'Acute bronchitis, unspecified', category: 'Respiratory' },
  { code: 'R05.9', description: 'Cough, unspecified', category: 'Respiratory' },
  // Cardiovascular
  { code: 'I10', description: 'Essential (primary) hypertension', category: 'Cardiovascular' },
  { code: 'I25.10', description: 'Atherosclerotic heart disease of native coronary artery', category: 'Cardiovascular' },
  { code: 'I48.91', description: 'Unspecified atrial fibrillation', category: 'Cardiovascular' },
  { code: 'I50.9', description: 'Heart failure, unspecified', category: 'Cardiovascular' },
  { code: 'I21.4', description: 'Non-ST elevation myocardial infarction', category: 'Cardiovascular' },
  // Endocrine / metabolic
  { code: 'E11.9', description: 'Type 2 diabetes mellitus without complications', category: 'Endocrine' },
  { code: 'E10.9', description: 'Type 1 diabetes mellitus without complications', category: 'Endocrine' },
  { code: 'E78.5', description: 'Hyperlipidemia, unspecified', category: 'Endocrine' },
  { code: 'E66.9', description: 'Obesity, unspecified', category: 'Endocrine' },
  { code: 'E03.9', description: 'Hypothyroidism, unspecified', category: 'Endocrine' },
  // Mental
  { code: 'F32.9', description: 'Major depressive disorder, single episode, unspecified', category: 'Mental' },
  { code: 'F41.1', description: 'Generalized anxiety disorder', category: 'Mental' },
  { code: 'F90.9', description: 'Attention-deficit hyperactivity disorder, unspecified type', category: 'Mental' },
  // Musculoskeletal
  { code: 'M54.5', description: 'Low back pain', category: 'Musculoskeletal' },
  { code: 'M17.11', description: 'Osteoarthritis of right knee', category: 'Musculoskeletal' },
  { code: 'M79.3', description: 'Panniculitis, unspecified', category: 'Musculoskeletal' },
  // GI
  { code: 'K21.9', description: 'Gastro-esophageal reflux disease without esophagitis', category: 'Gastrointestinal' },
  { code: 'K59.00', description: 'Constipation, unspecified', category: 'Gastrointestinal' },
  { code: 'K92.2', description: 'Gastrointestinal hemorrhage, unspecified', category: 'Gastrointestinal' },
  // Renal/GU
  { code: 'N39.0', description: 'Urinary tract infection, site not specified', category: 'Renal' },
  { code: 'N18.9', description: 'Chronic kidney disease, unspecified', category: 'Renal' },
  // Symptoms
  { code: 'R10.9', description: 'Unspecified abdominal pain', category: 'Symptoms' },
  { code: 'R51.9', description: 'Headache, unspecified', category: 'Symptoms' },
  { code: 'R07.9', description: 'Chest pain, unspecified', category: 'Symptoms' },
  { code: 'R50.9', description: 'Fever, unspecified', category: 'Symptoms' },
  { code: 'R11.2', description: 'Nausea with vomiting, unspecified', category: 'Symptoms' },
  // Injury
  { code: 'S52.501A', description: 'Unspecified fracture of the lower end of right radius, initial encounter', category: 'Injury' },
  { code: 'S06.0X0A', description: 'Concussion without loss of consciousness, initial encounter', category: 'Injury' },
  { code: 'T78.40XA', description: 'Allergy, unspecified, initial encounter', category: 'Injury' },
  // Preventive / encounter
  { code: 'Z00.00', description: 'General adult medical exam without abnormal findings', category: 'Preventive' },
  { code: 'Z23', description: 'Encounter for immunization', category: 'Preventive' },
  { code: 'Z34.90', description: 'Encounter for supervision of normal pregnancy, unspecified', category: 'Preventive' },
  // Pregnancy
  { code: 'O80', description: 'Encounter for full-term uncomplicated delivery', category: 'Maternity' },
  // Skin
  { code: 'L08.9', description: 'Local infection of the skin and subcutaneous tissue, unspecified', category: 'Skin' },
  { code: 'L40.9', description: 'Psoriasis, unspecified', category: 'Skin' },
  // Neoplasm
  { code: 'C50.911', description: 'Malignant neoplasm of unspecified site of right female breast', category: 'Neoplasm' },
  { code: 'C34.90', description: 'Malignant neoplasm of unspecified part of lung, unspecified', category: 'Neoplasm' },
];
