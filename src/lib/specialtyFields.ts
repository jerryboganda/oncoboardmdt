import type { SpecialtyRole } from '../types';

export type SpecialtyField = { key: string; label: string; options?: string[] };

// Structured fields each specialty records on a case, on top of the shared findings and recommendation text.
// Shared by the case form and the server so the allowed keys and options cannot drift apart.
export const SPECIALTY_FIELDS: Record<SpecialtyRole, SpecialtyField[]> = {
  'Medical Oncology': [
    { key: 'intent', label: 'Treatment Intent', options: ['Curative', 'Adjuvant', 'Neoadjuvant', 'Palliative'] },
    { key: 'line', label: 'Line of Therapy', options: ['First line', 'Second line', 'Third line or later', 'Maintenance', 'Not applicable'] },
    { key: 'regimen', label: 'Proposed Regimen' },
  ],
  'Surgical Oncology': [
    { key: 'resectability', label: 'Resectability', options: ['Resectable', 'Borderline resectable', 'Unresectable', 'Not assessable'] },
    { key: 'fitness', label: 'Operative Fitness', options: ['Fit for surgery', 'Fit after optimisation', 'Unfit for surgery'] },
    { key: 'procedure', label: 'Proposed Procedure' },
  ],
  'Radiation Oncology': [
    { key: 'intent', label: 'Radiotherapy Intent', options: ['Radical', 'Adjuvant', 'Neoadjuvant', 'Palliative', 'Not indicated'] },
    { key: 'technique', label: 'Technique', options: ['3D conformal', 'IMRT / VMAT', 'SBRT', 'SRS', 'Brachytherapy', 'Proton'] },
    { key: 'dose', label: 'Dose and Fractionation' },
  ],
  'Diagnostic Radiology': [
    { key: 'modality', label: 'Primary Imaging Modality', options: ['CT', 'MRI', 'PET-CT', 'Ultrasound', 'Mammography'] },
    { key: 'response', label: 'RECIST Response', options: ['Baseline', 'Complete response', 'Partial response', 'Stable disease', 'Progressive disease'] },
    { key: 'imagingStage', label: 'Radiologic Stage' },
  ],
  'Molecular Pathology': [
    { key: 'actionableBiomarker', label: 'Actionable Biomarker', options: ['Detected', 'Not detected', 'Pending', 'Insufficient tissue'] },
    { key: 'trialEligibility', label: 'Trial Eligibility', options: ['Eligible', 'Screen required', 'Not eligible'] },
    { key: 'specimenAdequacy', label: 'Specimen Adequacy', options: ['Adequate', 'Limited', 'Inadequate'] },
  ],
  'MDT Coordinator': [],
};

const MAX_FIELD_LENGTH = 160;

// Returns the cleaned values for the specialty, or null when a key, option or length is invalid.
export function cleanSpecialtyFields(specialty: SpecialtyRole, input: unknown): Record<string, string> | null {
  if (input === undefined) return {};
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const defs = SPECIALTY_FIELDS[specialty];
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(input)) {
    const def = defs.find((item) => item.key === key);
    if (!def || typeof raw !== 'string' || raw.length > MAX_FIELD_LENGTH) return null;
    const value = raw.trim();
    if (value && def.options && !def.options.includes(value)) return null;
    if (value) out[key] = value;
  }
  return out;
}
