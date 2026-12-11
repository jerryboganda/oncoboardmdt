import { useState, type FormEvent, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { FORM_CONTROL, FORM_LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON, isSpecialist, leadsCase, managesBoard } from '../lib/access';
import { api } from '../services/api';
import { SPECIALTY_FIELDS } from '../lib/specialtyFields';
import type { Clinician, LabMarker, OrganBoard, PatientCase } from '../types';
import { useToast } from './ToastProvider';

const LAB_FLAGS: LabMarker['flag'][] = ['Normal', 'Elevated', 'Critical', 'Low'];

const specialtyFields = {
  'Medical Oncology': ['Systemic Treatment Assessment', 'Proposed Systemic Treatment'],
  'Surgical Oncology': ['Resectability and Operative Constraints', 'Proposed Operative Approach'],
  'Radiation Oncology': ['Radiotherapy Suitability and Intent', 'Sequencing and Planning Considerations'],
  'Diagnostic Radiology': ['Imaging Findings', 'Radiologic Staging Recommendation'],
  'Molecular Pathology': ['Pathology and Molecular Findings', 'Trial Matching and Biomarker Recommendations'],
  'MDT Coordinator': ['Readiness', 'Next Action'],
};

type Props = { patientCase: PatientCase; clinician: Clinician; clinicians: Clinician[]; onSaved: (patientCase: PatientCase) => void };

function Field({ name, label, value, multiline }: { name: string; label: string; value: string | number; multiline?: boolean }) {
  const id = `role-work-${name}`;
  return <div><label htmlFor={id} className={FORM_LABEL}>{label}</label>
    {multiline ? <textarea id={id} name={name} className={FORM_CONTROL} defaultValue={value} rows={3} />
      : <input id={id} name={name} className={FORM_CONTROL} defaultValue={value} />}
  </div>;
}

function SelectField({ name, label, value, options }: { name: string; label: string; value: string; options: string[] }) {
  const id = `role-work-${name}`;
  return <div><label htmlFor={id} className={FORM_LABEL}>{label}</label>
    <select id={id} name={name} className={FORM_CONTROL} defaultValue={value}>
      <option value="">Not recorded</option>
      {options.map((option) => <option key={option}>{option}</option>)}
    </select>
  </div>;
}

function WorkForm({ title, children, submit }: { title: string; children: ReactNode; submit: (data: FormData) => Promise<void> }) {
  const { pushToast } = useToast();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(''); setBusy(true);
    try { await submit(data); pushToast({ title: 'Case work saved' }); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to save case work.'); }
    finally { setBusy(false); }
  };
  return <section aria-label={title} className="rounded-lg bg-panel border border-hairline p-5 space-y-4">
    <h3 className="font-display text-sm font-semibold text-ink">{title}</h3>
    <form onSubmit={onSubmit} className="space-y-4">
      {error && <p role="alert" className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      {children}
      <motion.button type="submit" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy}>{busy ? 'Saving...' : 'Save Changes'}</motion.button>
    </form>
  </section>;
}

const read = (data: FormData, key: string) => String(data.get(key) ?? '').trim();

// Blank or text must never become 0 (a real ECOG / TMB value), so these throw into the form's alert instead.
const parseEcog = (value: string) => {
  if (!/^[0-4]$/.test(value)) throw new Error('ECOG performance status must be a whole number from 0 to 4.');
  return Number(value);
};
const parseTmb = (value: string) => {
  const parsed = Number(value);
  if (value === '' || !Number.isFinite(parsed) || parsed < 0) {
    throw new Error('Tumour mutational burden must be a number of zero or more (mutations per Mb).');
  }
  return parsed;
};

export function CaseRoleWork({ patientCase: c, clinician, clinicians, onSaved }: Props) {
  const own = c.contributions[clinician.specialty];
  const draft = c.consensusDraft;
  const editable = !c.archivedAt && !c.consensus;
  const update = async (changes: Parameters<typeof api.updateCase>[1]) => {
    const { patientCase } = await api.updateCase(c.id, changes);
    onSaved(patientCase);
  };
  return <div className="space-y-4">
    {editable && managesBoard(clinician, c.organBoard) && <WorkForm key={`intake-${c.sectionRevisions.intake}`} title="Intake and Readiness" submit={async (data) => update({
      revision: c.sectionRevisions.intake, leadClinicianId: read(data, 'lead'), urgency: read(data, 'urgency') as PatientCase['urgency'],
      referredBoards: [...new Set([...c.referredBoards.filter((board) => !clinician.boards.includes(board)), ...data.getAll('boards') as OrganBoard[]])],
    })}>
      <p className="text-xs text-ink-muted">{c.status} · {c.pathology.ihcMarkers.length ? 'IHC available' : 'IHC pending'} · {c.genomics.mutations.length ? 'Variants recorded' : 'Variants pending'}</p>
      <div><label htmlFor="role-work-lead" className={FORM_LABEL}>Case Lead</label>
        <select id="role-work-lead" name="lead" className={FORM_CONTROL} defaultValue={c.leadClinicianId} required>
          <option value="">Choose a lead</option>
          {clinicians.filter((item) => isSpecialist(item) && !item.disabledAt && item.boards.includes(c.organBoard)).map((item) =>
            <option value={item.id} key={item.id}>{item.fullName}</option>)}
        </select>
      </div>
      <div><label htmlFor="role-work-urgency" className={FORM_LABEL}>Urgency</label>
        <select id="role-work-urgency" name="urgency" className={FORM_CONTROL} defaultValue={c.urgency}>
          {['Routine', 'Priority', 'Urgent'].map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      <fieldset><legend className={FORM_LABEL}>Refer to Organ Boards</legend>
        {clinician.boards.filter((board) => board !== c.organBoard).map((board) => <label className={FORM_LABEL} key={board}>
          <input type="checkbox" name="boards" value={board} defaultChecked={c.referredBoards.includes(board)} /> {board}
        </label>)}
      </fieldset>
    </WorkForm>}
    {editable && isSpecialist(clinician) && <WorkForm key={`contribution-${own?.updatedAt ?? 'new'}`} title={clinician.specialty} submit={(data) => update({
      revision: own?.revision ?? own?.updatedAt ?? null, contribution: {
        findings: read(data, 'findings'), recommendation: read(data, 'recommendation'),
        fields: Object.fromEntries(SPECIALTY_FIELDS[clinician.specialty].map((item) => [item.key, read(data, `field-${item.key}`)])),
      },
    })}>
      <div data-tour="work-fields" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {SPECIALTY_FIELDS[clinician.specialty].map((item) => item.options
          ? <SelectField key={item.key} name={`field-${item.key}`} label={item.label} value={own?.fields?.[item.key] ?? ''} options={item.options} />
          : <Field key={item.key} name={`field-${item.key}`} label={item.label} value={own?.fields?.[item.key] ?? ''} />)}
      </div>
      <Field name="findings" label={specialtyFields[clinician.specialty][0]} value={own?.findings ?? ''} multiline />
      <Field name="recommendation" label={specialtyFields[clinician.specialty][1]} value={own?.recommendation ?? ''} multiline />
    </WorkForm>}
    {editable && isSpecialist(clinician) && clinician.specialty === 'Medical Oncology' && <WorkForm key={`treatment-${c.sectionRevisions.treatment}`} title="Performance and Treatment History" submit={(data) => update({
      revision: c.sectionRevisions.treatment, ecog: parseEcog(read(data, 'ecog')),
      treatmentHistory: read(data, 'treatments').split('\n').filter(Boolean).map((line) => {
        const [date, modality, regimen, outcome] = line.split('|').map((part) => part.trim());
        if (!date || !modality || !regimen || !outcome) throw new Error('Enter a date, modality, regimen and outcome for each treatment.');
        return { date, modality, regimen, outcome };
      }),
      labs: read(data, 'labs').split('\n').filter(Boolean).map((line) => {
        const [name, value, unit, referenceRange, flag] = line.split('|').map((part) => part.trim());
        if (!name || !value || !LAB_FLAGS.includes(flag as LabMarker['flag'])) throw new Error(`Enter each laboratory result as name, value, unit, reference range and flag (${LAB_FLAGS.join(', ')}).`);
        return { name, value, unit: unit ?? '', referenceRange: referenceRange ?? '', flag: flag as LabMarker['flag'] };
      }),
    })}>
      <Field name="ecog" label="ECOG Performance Status" value={c.ecog} />
      <Field name="treatments" label="Treatment History (Date | Modality | Regimen | Outcome)" multiline
        value={c.treatmentHistory.map((item) => [item.date, item.modality, item.regimen, item.outcome].join(' | ')).join('\n')} />
      <Field name="labs" label="Laboratory Panel (Name | Value | Unit | Reference Range | Flag)" multiline
        value={c.labs.map((item) => [item.name, item.value, item.unit, item.referenceRange, item.flag].join(' | ')).join('\n')} />
    </WorkForm>}
    {editable && leadsCase(clinician, c) && <>
      <WorkForm key={`lead-${c.sectionRevisions.lead}`} title="Case Lead Review" submit={(data) => update({
        revision: c.sectionRevisions.lead, tnmT: read(data, 'tnmT'), tnmN: read(data, 'tnmN'), tnmM: read(data, 'tnmM'), clinicalSummary: read(data, 'summary'),
      })}>
        <div data-tour="lead-stage-fields" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field name="tnmT" label="Tumour Stage" value={c.tnmT} /><Field name="tnmN" label="Nodal Stage" value={c.tnmN} />
          <Field name="tnmM" label="Metastasis Stage" value={c.tnmM} />
        </div>
        <Field name="summary" label="Clinical Summary" value={c.clinicalSummary} multiline />
      </WorkForm>
      <WorkForm key={`draft-${draft?.revision ?? 'new'}-${c.stageGroup}`} title="Consensus Draft" submit={async (data) => {
        const { patientCase } = await api.saveConsensusDraft(c.id, {
          revision: draft?.revision ?? null, primaryRecommendation: read(data, 'plan'), stagingConfirmed: read(data, 'stage'),
          clinicalRationale: read(data, 'rationale'), clinicalTrialRecommended: read(data, 'trial'), followUpActions: draft?.followUpActions ?? [],
        });
        onSaved(patientCase);
      }}>
        <Field name="plan" label="Primary Recommendation" value={draft?.primaryRecommendation ?? ''} multiline />
        <Field name="stage" label={`Confirmed Stage (current case stage: ${c.stageGroup})`} value={draft?.stagingConfirmed ?? c.stageGroup} />
        <Field name="rationale" label="Clinical Rationale" value={draft?.clinicalRationale ?? ''} multiline />
        <Field name="trial" label="Trial Recommendation" value={draft?.clinicalTrialRecommended ?? ''} />
      </WorkForm>
    </>}
    {Object.entries(c.contributions).length > 0 && <section aria-label="Specialty contributions" className="rounded-lg bg-panel border border-hairline p-5 space-y-4">
      <h3 className="font-display text-sm font-semibold text-ink">Specialty Contributions</h3>
      {Object.entries(c.contributions).map(([specialty, item]) => <div key={specialty} className="space-y-2">
        <h4 className="text-xs font-semibold text-ink">{specialty}</h4>
        <p className="text-xs text-ink-muted">{clinicians.find((entry) => entry.id === item.authorId)?.fullName ?? 'Board clinician'} · {new Date(item.updatedAt).toLocaleString()}</p>
        {SPECIALTY_FIELDS[specialty as Clinician['specialty']].filter((def) => item.fields?.[def.key]).map((def) =>
          <p key={def.key} className="text-xs text-ink-muted">{def.label}: <span className="font-medium text-ink">{item.fields?.[def.key]}</span></p>)}
        <p className="text-xs text-ink whitespace-pre-wrap">{item.findings}</p>
        <p className="text-xs text-ink whitespace-pre-wrap">{item.recommendation}</p>
      </div>)}
    </section>}
  </div>;
}

type ResultField = { name: string; label: string; options?: string[]; number?: boolean; optional?: boolean };

function ResultRows({ name, label, fields, records }: { name: string; label: string; fields: ResultField[]; records: object[] }) {
  const [rows, setRows] = useState(() => records.map((record, index) => ({ id: index, record: record as Record<string, string | number> })));
  const [nextId, setNextId] = useState(records.length);
  return <fieldset className="space-y-3">
    <legend className={FORM_LABEL}>{label}</legend>
    {rows.map(({ id, record }, index) => <div key={id} className="rounded-md border border-hairline p-3.5 space-y-3">
      <input type="hidden" name={`${name}-rows`} value={id} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {fields.map((field) => {
          const key = `${name}-${id}-${field.name}`;
          return <div key={field.name}>
            <label htmlFor={key} className={FORM_LABEL}>{field.label}</label>
            {field.options ? <select id={key} name={key} className={FORM_CONTROL} defaultValue={record[field.name] ?? ''} required={!field.optional}>
              <option value="">Select</option>
              {field.options.map((value) => <option key={value}>{value}</option>)}
            </select> : <input id={key} name={key} className={FORM_CONTROL} defaultValue={record[field.name] ?? ''}
              type={field.number ? 'number' : 'text'} step={field.number ? 'any' : undefined} required={!field.optional} />}
          </div>;
        })}
      </div>
      <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON}
        onClick={() => setRows(rows.filter((row) => row.id !== id))} aria-label={`Remove ${label} row ${index + 1}`}>Remove Row</motion.button>
    </div>)}
    <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} onClick={() => {
      setRows([...rows, { id: nextId, record: {} }]); setNextId(nextId + 1);
    }}>Add Row<span className="sr-only"> to {label}</span></motion.button>
  </fieldset>;
}

const ihcFields: ResultField[] = [
  { name: 'marker', label: 'Marker' }, { name: 'result', label: 'Result' }, { name: 'interpretation', label: 'Interpretation', optional: true },
];
const variantFields: ResultField[] = [
  { name: 'gene', label: 'Gene' }, { name: 'variant', label: 'Variant' }, { name: 'vafPercent', label: 'VAF (%)', number: true },
  { name: 'tier', label: 'Tier', options: ['Tier I-A', 'Tier I-B', 'Tier II-C', 'Tier III'] }, { name: 'actionableTherapy', label: 'Actionable Therapy', optional: true },
];
const trialFields: ResultField[] = [
  { name: 'nctId', label: 'NCT ID' }, { name: 'title', label: 'Trial Title' }, { name: 'phase', label: 'Phase' },
  { name: 'eligibilityStatus', label: 'Eligibility', options: ['Eligible', 'Screen Required', 'Ineligible'] }, { name: 'biomarkerMatch', label: 'Biomarker Match' },
];

export function PathologyWork({ patientCase: c, onSaved }: Pick<Props, 'patientCase' | 'onSaved'>) {
  const pathologyFields = [['specimenId', 'Specimen ID'], ['biopsyDate', 'Biopsy Date'], ['biopsySite', 'Biopsy Site'],
    ['histology', 'Histology'], ['grade', 'Grade'], ['margins', 'Margins'], ['pathologistNote', 'Pathologist Note']] as const;
  return <WorkForm key={c.sectionRevisions.lab} title="Pathology and Molecular Results" submit={async (data) => {
    const readRows = <T,>(name: string, fields: ResultField[]): T[] => data.getAll(`${name}-rows`).map((id) =>
      Object.fromEntries(fields.map((field) => {
        const value = read(data, `${name}-${id}-${field.name}`);
        return [field.name, field.number ? Number(value) : value];
      })) as unknown as T);
    const { patientCase } = await api.updateCase(c.id, {
      revision: c.sectionRevisions.lab,
      pathology: { ...c.pathology, ...Object.fromEntries(pathologyFields.map(([key]) => [key, read(data, key)])), ihcMarkers: readRows('ihc', ihcFields) },
      genomics: { ...c.genomics, assayName: read(data, 'assay'), tmbMutPerMb: parseTmb(read(data, 'tmb')),
        msiStatus: read(data, 'msi') as PatientCase['genomics']['msiStatus'], pdL1Score: read(data, 'pdl1'),
        mutations: readRows('variants', variantFields), trialMatches: readRows('trials', trialFields) },
    });
    onSaved(patientCase);
  }}>
    <div data-tour="work-pathology-fields" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {pathologyFields.map(([key, label]) => <Field key={key} name={key} label={label} value={c.pathology[key]} />)}
      <Field name="assay" label="Assay Name" value={c.genomics.assayName} />
      <Field name="tmb" label="Tumour Mutational Burden" value={c.genomics.tmbMutPerMb} />
      <div><label htmlFor="role-work-msi" className={FORM_LABEL}>Microsatellite Status</label>
        <select id="role-work-msi" name="msi" className={FORM_CONTROL} defaultValue={c.genomics.msiStatus}>
          {['MSS', 'MSI-H', 'Indeterminate'].map((value) => <option key={value}>{value}</option>)}
        </select>
      </div>
      <Field name="pdl1" label="PD-L1 Score" value={c.genomics.pdL1Score} />
    </div>
    <ResultRows name="ihc" label="IHC Markers" fields={ihcFields} records={c.pathology.ihcMarkers} />
    <ResultRows name="variants" label="NGS Variants" fields={variantFields} records={c.genomics.mutations} />
    <ResultRows name="trials" label="Trial Matches" fields={trialFields} records={c.genomics.trialMatches} />
  </WorkForm>;
}
