import { useEffect, useState, type FormEvent } from 'react';
import { FORM_CONTROL, FORM_LABEL, isSpecialist } from '../lib/access';
import { X } from 'lucide-react';
import { usesLungStaging } from '../lib/boardRegistry';
import { deriveStageGroup } from '../lib/clinicalRules';
import { getOrganBoardTheme } from '../lib/organPalette';
import { api } from '../services/api';
import type { Clinician, CaseUrgency, OrganBoard, PatientCase } from '../types';
import { SpringModal } from './MotionPrimitives';
import { useToast } from './ToastProvider';

interface NewCaseModalProps {
  open: boolean;
  boards: OrganBoard[];
  clinicians: Clinician[];
  onClose: () => void;
  onCreated: (created: PatientCase) => void;
}

export function NewCaseModal({ open, boards, clinicians, onClose, onCreated }: NewCaseModalProps) {
  const { pushToast } = useToast();
  const [mrn, setMrn] = useState('');
  const [patientInitials, setPatientInitials] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<'Female' | 'Male' | 'Other'>('Female');
  const [organBoard, setOrganBoard] = useState<OrganBoard | ''>('');
  const [leadClinicianId, setLeadClinicianId] = useState('');
  const [primaryDiagnosis, setPrimaryDiagnosis] = useState('');
  const [histology, setHistology] = useState('');
  const [tnmT, setTnmT] = useState('');
  const [tnmN, setTnmN] = useState('');
  const [tnmM, setTnmM] = useState('');
  const [stageGroupInput, setStageGroupInput] = useState('');
  const [ecog, setEcog] = useState('');
  const [urgency, setUrgency] = useState<CaseUrgency>('Priority');
  const [baselineSumMm, setBaselineSumMm] = useState('');
  const [clinicalSummary, setClinicalSummary] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const board = boards.find((item) => item === organBoard) ?? boards[0];
  const boardToken = getOrganBoardTheme(board ?? 'Multi-Organ');
  // The AJCC lung group is only derived for boards on the lung staging profile; every other board records the group as typed.
  const isThoracic = Boolean(board) && usesLungStaging(board);
  const estimatedStage = board ? deriveStageGroup(tnmT, tnmN, tnmM, board) : 'Not staged';

  const resetForm = () => {
    setMrn('');
    setPatientInitials('');
    setAge('');
    setSex('Female');
    setOrganBoard('');
    setLeadClinicianId('');
    setPrimaryDiagnosis('');
    setHistology('');
    setTnmT('');
    setTnmN('');
    setTnmM('');
    setStageGroupInput('');
    setEcog('');
    setUrgency('Priority');
    setBaselineSumMm('');
    setClinicalSummary('');
    setError(null);
  };

  // Cancel, Esc, the close button and a successful save all end up here: nothing typed survives a closed modal.
  useEffect(() => {
    if (!open) resetForm();
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!mrn.trim() || !patientInitials.trim() || !primaryDiagnosis.trim() || !clinicalSummary.trim()) {
      setError('Please complete MRN, patient initials, primary diagnosis, and clinical summary.');
      return;
    }

    if (!/^(?:\p{L}\.?){1,4}$/u.test(patientInitials.trim())) {
      setError('Enter patient initials only (for example M.R.), never a full name.');
      return;
    }

    const parsedAge = Number(age);
    if (age.trim() === '' || !Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      setError('Patient age must be a whole number between 1 and 120.');
      return;
    }

    if (!tnmT.trim() || !tnmN.trim() || !tnmM.trim()) {
      setError('Enter the T, N and M categories (for example T2b, N1, M0).');
      return;
    }

    if (ecog === '') {
      setError('Select an ECOG performance status from 0 to 4.');
      return;
    }

    const parsedBaseline = Number(baselineSumMm);
    if (baselineSumMm.trim() === '' || !Number.isFinite(parsedBaseline) || parsedBaseline <= 0 || parsedBaseline > 2000) {
      setError('Baseline target-lesion sum must be a number above 0 and up to 2000 mm.');
      return;
    }

    if (!board || !leadClinicianId) { setError('Choose an organ board and a case lead.'); return; }
    setSubmitting(true);
    try {
      const { patientCase } = await api.createCase({
        mrn: mrn.trim(),
        patientInitials: patientInitials.trim(),
        age: parsedAge,
        sex,
        organBoard: board,
        leadClinicianId,
        primaryDiagnosis: primaryDiagnosis.trim(),
        histology: histology.trim() || 'Histology pending final pathology report',
        tnmT: tnmT.trim(),
        tnmN: tnmN.trim(),
        tnmM: tnmM.trim(),
        stageGroup: isThoracic ? estimatedStage : stageGroupInput.trim() || 'Not staged',
        ecog: Number(ecog),
        urgency,
        clinicalSummary: clinicalSummary.trim(),
        baselineSumMm: parsedBaseline,
      });
      onCreated(patientCase);
      pushToast({
        title: `Registered ${patientCase.mrn}`,
        description: `${patientCase.primaryDiagnosis} added to ${patientCase.organBoard} Board.`,
        variant: 'success',
        organBoard: patientCase.organBoard,
      });
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register patient case.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SpringModal open={open} onClose={onClose} labelledBy="new-case-title" maxWidthClass="max-w-2xl">
      <div className={`h-1 w-full ${boardToken.topRuleClass} transition-colors`} aria-hidden="true" />
      <div>
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <div>
            <div className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-xs ${boardToken.swatchClass} transition-colors`} aria-hidden="true" />
              <h2
                id="new-case-title"
                className="font-display text-base font-semibold text-ink"
              >
                Register New Tumour Board Case
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Use the patient’s initials and a de-identified medical record number.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new case modal"
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          <div>
            <label htmlFor="case-lead" className={FORM_LABEL}>Case Lead *</label>
            <select id="case-lead" value={leadClinicianId} onChange={(event) => setLeadClinicianId(event.target.value)} className={FORM_CONTROL} required>
              <option value="">Choose a case lead</option>
              {clinicians.filter((item) => isSpecialist(item) && !item.disabledAt && board && item.boards.includes(board))
                .map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.specialty}</option>)}
            </select>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div data-tour="newcase-identity" className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="intake-mrn" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                De-Identified MRN *
              </label>
              <input
                id="intake-mrn"
                type="text"
                value={mrn}
                onChange={(e) => setMrn(e.target.value)}
                maxLength={64}
                placeholder="e.g. ONC-2026-4290"
                className="w-full px-3 py-2 rounded-md text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              />
            </div>
            <div>
              <label htmlFor="intake-initials" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Initials *
              </label>
              <input
                id="intake-initials"
                type="text"
                value={patientInitials}
                onChange={(e) => setPatientInitials(e.target.value)}
                maxLength={16}
                placeholder="J.M."
                className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              />
            </div>
            <div>
              <label htmlFor="intake-age" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Age *
              </label>
              <input
                id="intake-age"
                type="number"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                min={1}
                max={120}
                className="w-full px-3 py-2 rounded-md text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              />
            </div>
          </div>

          <div data-tour="newcase-board-row" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="intake-sex" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Sex
              </label>
              <select
                id="intake-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value as 'Female' | 'Male' | 'Other')}
                className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="intake-board" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Organ Tumour Board
              </label>
              <select
                id="intake-board"
                value={board ?? ''}
                onChange={(e) => { setOrganBoard(e.target.value as OrganBoard); setLeadClinicianId(''); }}
                className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              >
                {boards.map((item) => <option key={item}>{item}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="intake-urgency" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Urgency
              </label>
              <select
                id="intake-urgency"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as CaseUrgency)}
                className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              >
                <option value="Urgent">Urgent</option>
                <option value="Priority">Priority</option>
                <option value="Routine">Routine</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="intake-diagnosis" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Primary Oncology Diagnosis *
            </label>
            <input
              id="intake-diagnosis"
              type="text"
              value={primaryDiagnosis}
              onChange={(e) => setPrimaryDiagnosis(e.target.value)}
              placeholder="e.g. Left Lower Lobe Squamous Cell Lung Carcinoma"
              className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
            />
          </div>

          <div>
            <label htmlFor="intake-histology" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Histology & Pathologic Subtype
            </label>
            <input
              id="intake-histology"
              type="text"
              value={histology}
              onChange={(e) => setHistology(e.target.value)}
              placeholder="e.g. Moderately differentiated adenocarcinoma, TTF-1+"
              className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
            />
          </div>

          <div data-tour="newcase-staging" className="grid grid-cols-2 sm:grid-cols-7 gap-3 items-end">
            <div>
              <label htmlFor="intake-t" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                T Stage *
              </label>
              <input
                id="intake-t"
                type="text"
                value={tnmT}
                onChange={(e) => setTnmT(e.target.value)}
                maxLength={16}
                placeholder="T2b"
                className="w-full px-2.5 py-2 rounded-md text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              />
            </div>
            <div>
              <label htmlFor="intake-n" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                N Stage *
              </label>
              <input
                id="intake-n"
                type="text"
                value={tnmN}
                onChange={(e) => setTnmN(e.target.value)}
                maxLength={16}
                placeholder="N1"
                className="w-full px-2.5 py-2 rounded-md text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              />
            </div>
            <div>
              <label htmlFor="intake-m" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                M Stage *
              </label>
              <input
                id="intake-m"
                type="text"
                value={tnmM}
                onChange={(e) => setTnmM(e.target.value)}
                maxLength={16}
                placeholder="M0"
                className="w-full px-2.5 py-2 rounded-md text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              />
            </div>
            <div>
              <label htmlFor="intake-ecog" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ECOG *
              </label>
              <select
                id="intake-ecog"
                value={ecog}
                onChange={(e) => setEcog(e.target.value)}
                className="w-full px-2.5 py-2 rounded-md text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              >
                <option value="">Select</option>
                <option value="0">0</option>
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
              </select>
            </div>
            <div>
              <label htmlFor="intake-baseline" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Baseline (mm) *
              </label>
              <input
                id="intake-baseline"
                type="number"
                value={baselineSumMm}
                onChange={(e) => setBaselineSumMm(e.target.value)}
                className="w-full px-2.5 py-2 rounded-md text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
              />
            </div>
            <div className="col-span-2">
              {isThoracic ? (
                <div className="px-2.5 py-2 rounded-md bg-slate-100 dark:bg-slate-800/80 text-center">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">AJCC Group (estimate)</span>
                  <span className="font-mono text-xs font-semibold text-blue-700 dark:text-sky-400">
                    {estimatedStage}
                  </span>
                </div>
              ) : (
                <>
                  <label htmlFor="intake-stage" className={FORM_LABEL}>
                    AJCC Group (optional)
                  </label>
                  <input
                    id="intake-stage"
                    type="text"
                    value={stageGroupInput}
                    onChange={(e) => setStageGroupInput(e.target.value)}
                    maxLength={32}
                    placeholder="e.g. Stage IIA"
                    className={`${FORM_CONTROL} font-mono`}
                  />
                </>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="intake-summary" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Clinical Presentation & Tumour Board Question *
            </label>
            <textarea
              id="intake-summary"
              rows={4}
              value={clinicalSummary}
              onChange={(e) => setClinicalSummary(e.target.value)}
              placeholder="Summarise clinical presentation, prior workup, imaging findings, and the specific multidisciplinary question for the board..."
              className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-hairline">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-50"
            >
              {submitting ? 'Registering...' : 'Register Patient Case'}
            </button>
          </div>
        </form>
      </div>
    </SpringModal>
  );
}
