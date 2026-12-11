import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Download,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sparkles,
  Users,
  Vote,
} from 'lucide-react';
import { canReadCase, FORM_CONTROL, FORM_LABEL, isActingChair, isRadiologist, isSpecialist, leadsCase, managesMeeting, SECONDARY_BUTTON } from '../lib/access';
import { useBoardSocket } from '../hooks/useBoardSocket';
import {
  calculateConsensusQuorum,
} from '../lib/clinicalRules';
import { getOrganBoardTheme } from '../lib/organPalette';
import { api } from '../services/api';
import type {
  Clinician,
  ConsensusActionItem,
  ConsensusVote,
  ImagingAnnotation,
  MdtMeeting,
  PatientCase,
  SpecialtyRole,
} from '../types';
import { CaseChatPanel } from './CaseChatPanel';
import { DicomViewer } from './DicomViewer';
import { CLINICAL_SPRING, SlidingHighlight } from './MotionPrimitives';
import { useToast } from './ToastProvider';

interface LiveBoardRoomProps {
  meeting: MdtMeeting;
  clinicians: Clinician[];
  cases: PatientCase[];
  clinician: Clinician | null;
  tokenVersion: string | null;
  onCaseUpdated: (updated: PatientCase) => void;
  onMeetingUpdated: (updated: MdtMeeting) => void;
  onOpenFullDossier: (caseId: string) => void;
}

// Case-specific proposals (each specialty's saved recommendation and the lead's draft) come before the generic board pathways.
const voteOptionsFor = (c: PatientCase): string[] => {
  const proposals = [...Object.values(c.contributions).map((item) => item?.recommendation), c.consensusDraft?.primaryRecommendation]
    .map((text) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)).filter(Boolean);
  return [...new Set([...proposals, ...(DEFAULT_PATHWAY_OPTIONS[c.organBoard] ?? GENERIC_PATHWAY_OPTIONS)])];
};

// Boards the administrator adds have no tumour-specific pathways, so they never inherit another organ's options.
const GENERIC_PATHWAY_OPTIONS: string[] = [
  'Proceed with the Multidisciplinary Treatment Plan as Proposed',
  'Further Workup Required Before a Treatment Decision',
  'Clinical Trial Enrollment / Molecularly Guided Protocol',
  'Best Supportive and Palliative Care',
];

const DEFAULT_PATHWAY_OPTIONS: Record<string, string[]> = {
  Thoracic: [
    'Neoadjuvant Osimertinib + Lobectomy (NeoADAURA)',
    'Definitive Chemoradiation + Consolidation Osimertinib (LAURA)',
    'Neoadjuvant Chemo-Immunotherapy + Surgical Resection',
    'Clinical Trial Enrollment / Molecularly Guided Protocol',
  ],
  Neuro: [
    'Standard Stupp Chemoradiation (60 Gy + TMZ) + Adjuvant TTFields',
    'Hypofractionated Radiotherapy + Temozolomide',
    'Clinical Trial Enrollment (Immunotherapy / ADC)',
  ],
  Breast: [
    'Neoadjuvant TCHP (6 Cycles) -> Surgery & Pathologic Response-Adapted Adjuvant',
    'De-escalated Neoadjuvant THP (CompassHER2-pCR Protocol)',
    'Upfront Breast-Conserving Surgery + Axillary Staging',
  ],
  GI: [
    'Simultaneous Rectosigmoid + Segment VII Hepatic Resection',
    'Liver-First Staged Hepatectomy Followed by Primary Resection',
    'Continue Conversion FOLFOX + Panitumumab (2 Additional Cycles)',
  ],
  Heme: [
    'Omit Consolidative Mediastinal RT — Observation + Surveillance (IELSG37)',
    'Consolidative Involved-Site Radiotherapy (30 Gy)',
    'Repeat PET-CT in 8 Weeks Before Local Therapy Decision',
  ],
};

export function LiveBoardRoom({
  meeting,
  clinicians,
  cases,
  clinician,
  tokenVersion,
  onCaseUpdated,
  onMeetingUpdated,
  onOpenFullDossier,
}: LiveBoardRoomProps) {
  const { pushToast } = useToast();
  const initialCaseId = meeting.activeCaseId ?? (meeting.roomStatus === 'Live' ? null : meeting.agenda[0]?.caseId ?? null);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(initialCaseId);
  const [activeStageTab, setActiveStageTab] = useState<'dicom' | 'summary'>('dicom');

  const [annotations, setAnnotations] = useState<ImagingAnnotation[]>([]);
  const [votes, setVotes] = useState<ConsensusVote[]>([]);
  const [followPresenter, setFollowPresenter] = useState(true);

  // Case presentation timer (seconds)
  const [timerSeconds, setTimerSeconds] = useState(15 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  // Vote composer state
  const [selectedVoteOption, setSelectedVoteOption] = useState('');
  const [voteRationale, setVoteRationale] = useState('');
  const [submittingVote, setSubmittingVote] = useState(false);

  // Formal Consensus Sign-Off Editor state
  const [primaryRec, setPrimaryRec] = useState('');
  const [stagingConfirmed, setStagingConfirmed] = useState('');
  const [clinicalRationale, setClinicalRationale] = useState('');
  const [trialRec, setTrialRec] = useState('Standard of care / evaluate matched biomarker trial');
  const [actionsText, setActionsText] = useState(
    'Medical Oncology | Initiate systemic therapy workup & consent | Within 7 days\nSurgical Oncology | Schedule pre-operative multidisciplinary clinic | Within 10 days',
  );
  const [signing, setSigning] = useState(false);
  const [aiDrafted, setAiDrafted] = useState(false);
  const [draftingAi, setDraftingAi] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const activeCase = useMemo(
    () => cases.find((c) => c.id === activeCaseId && meeting.agenda.some((item) => item.caseId === c.id)) ?? null,
    [cases, activeCaseId, meeting.agenda],
  );

  // Async handlers compare against this after an await so a slow response never writes into another case's form.
  const activeCaseRef = useRef<string | null>(null);
  activeCaseRef.current = activeCase?.id ?? null;

  // The same allocation drives the timer reset and the case-change effect below.
  const allocatedSeconds = (meeting.agenda.find((item) => item.caseId === meeting.activeCaseId)?.allocatedMinutes ?? 15) * 60;

  useEffect(() => {
    setActiveCaseId(meeting.activeCaseId ?? (meeting.roomStatus === 'Live' ? null : meeting.agenda[0]?.caseId ?? null));
    setTimerSeconds(allocatedSeconds);
    setTimerRunning(false);
  }, [meeting.id, meeting.activeCaseId, meeting.roomStatus]);

  // Load annotations & votes whenever active case changes
  useEffect(() => {
    if (!activeCase) return;
    let mounted = true;
    setAnnotations([]); setVotes([]); setVoteRationale('');
    setFeedbackError(null); setFeedbackSuccess(null);
    Promise.all([api.getCaseDetail(activeCase.id), api.getMeetingVotes(activeCase.id, meeting.id)]).then(([res, tally]) => {
      if (!mounted) return;
      setAnnotations(res.annotations);
      setVotes(tally.votes);
      onCaseUpdated(res.patientCase);
      setSelectedVoteOption(voteOptionsFor(res.patientCase)[0]);
    }).catch((err) => { if (mounted) setFeedbackError(err.message); });
    return () => {
      mounted = false;
    };
  }, [activeCase?.id, meeting.id]);

  const draft = activeCase?.consensus ?? activeCase?.consensusDraft;
  useEffect(() => {
    setPrimaryRec(draft?.primaryRecommendation ?? '');
    setClinicalRationale(draft?.clinicalRationale ?? '');
    setTrialRec(draft?.clinicalTrialRecommended ?? '');
    setActionsText(draft?.followUpActions.map((item) => `${item.specialty} | ${item.task} | ${item.dueWindow}`).join('\n') ?? '');
    setStagingConfirmed(draft?.stagingConfirmed ?? (activeCase ? `${activeCase.tnmT} ${activeCase.tnmN} ${activeCase.tnmM} (${activeCase.stageGroup})` : ''));
    setAiDrafted(false);
  }, [activeCase?.id, activeCase?.consensusDraft?.revision, activeCase?.consensus?.signedOffAt]);

  // Countdown timer loop
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const { connected, presence, presenterSync, emitPresenterSync } = useBoardSocket(
    `meeting:${meeting.id}`,
    tokenVersion,
    {
      // Votes broadcast while the socket was down are never replayed, so refetch the tally whenever the room (re)connects.
      onRoomReady: () => {
        const caseId = activeCase?.id;
        if (!caseId) return;
        api.getMeetingVotes(caseId, meeting.id)
          .then((tally) => { if (activeCaseRef.current === caseId) setVotes(tally.votes); })
          .catch(() => undefined);
      },
      onVotesUpdated: (payload) => {
        if (payload.caseId === activeCase?.id) {
          setVotes(payload.votes);
        }
      },
      onPresenterSync: (sync) => {
        if (followPresenter && sync.caseId && sync.caseId !== activeCaseId) {
          setActiveCaseId(sync.caseId);
        }
      },
      onConsensusSigned: (payload) => {
        onCaseUpdated(payload.patientCase);
        const signed = payload.patientCase.consensus;
        if (signed?.meetingId === meeting.id && signed.quorumVotes) setVotes(signed.quorumVotes);
      },
      onMeetingUpdated: (updated) => {
        onMeetingUpdated(updated);
      },
    },
  );

  const quorum = useMemo(() => calculateConsensusQuorum(votes), [votes]);
  // Mirrors the server rule; the server still enforces it.
  const actingChair = Boolean(clinician && isActingChair(clinician, meeting));
  const inReview = Boolean(activeCase && meeting.roomStatus === 'Live' && meeting.activeCaseId === activeCase.id && !activeCase.consensus);
  const coordinator = Boolean(clinician && managesMeeting(clinician, meeting));
  const controlsSession = coordinator || actingChair;
  const activePresenter = meeting.agenda.find((item) => item.caseId === meeting.activeCaseId)?.presenterId;
  const [newPresenter, setNewPresenter] = useState('');
  const [sessionSaving, setSessionSaving] = useState(false);
  const [selectingCase, setSelectingCase] = useState(false);
  const [handingOver, setHandingOver] = useState(false);
  useEffect(() => { setNewPresenter(''); }, [meeting.activeCaseId, activePresenter]);
  const canSignOff = actingChair && inReview;
  const canDraft = Boolean(activeCase && !activeCase.consensus && clinician && (canSignOff || leadsCase(clinician, activeCase)));
  const canVote = Boolean(inReview && clinician && isSpecialist(clinician));
  const canPresent = Boolean(clinician && isRadiologist(clinician) && activeCase && meeting.roomStatus === 'Live'
    && meeting.activeCaseId === activeCase.id && meeting.agenda.some((item) => item.caseId === activeCase.id && item.presenterId === clinician.id));

  const handleSelectAgendaCase = async (caseId: string) => {
    if (!controlsSession || meeting.roomStatus !== 'Live') { setActiveCaseId(caseId); return; }
    if (selectingCase) return;
    setFeedbackError(null);
    setSelectingCase(true);
    try {
      const { meeting: updated } = await api.updateMeeting(meeting.id, { activeCaseId: caseId, revision: meeting.revision });
      onMeetingUpdated(updated);
    } catch (err) { setFeedbackError(err instanceof Error ? err.message : 'Unable to select the case.'); }
    finally { setSelectingCase(false); }
  };

  const handleCastVote = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCase || !selectedVoteOption) return;
    const options = voteOptionsFor(activeCase);
    const chosen = options.includes(selectedVoteOption) ? selectedVoteOption : options[0];
    const caseId = activeCase.id;
    setSubmittingVote(true);
    setFeedbackError(null);
    try {
      const { votes: updatedVotes } = await api.castVote(activeCase.id, {
        optionLabel: chosen,
        rationale: voteRationale.trim(),
        meetingId: meeting.id,
      });
      if (activeCaseRef.current === caseId) {
        setVotes(updatedVotes);
        setVoteRationale('');
        setFeedbackSuccess('Your specialty consensus vote was recorded and broadcast live.');
      }
      pushToast({
        title: 'Specialty vote recorded',
        description: `${activeCase.mrn} · ${chosen}`,
        variant: 'success',
        organBoard: activeCase.organBoard,
      });
    } catch (err) {
      if (activeCaseRef.current === caseId) setFeedbackError(err instanceof Error ? err.message : 'Unable to submit vote.');
    } finally {
      setSubmittingVote(false);
    }
  };

  const handleDraftMinutesWithAi = async () => {
    if (!activeCase) return;
    const caseId = activeCase.id;
    setDraftingAi(true);
    setFeedbackError(null);
    try {
      const { minutes } = await api.aiDraftMinutes(caseId, `meeting:${meeting.id}`);
      if (activeCaseRef.current !== caseId) return; // the board moved on; do not write this draft into another case's form
      setAiDrafted(true);
      setPrimaryRec(minutes.primaryRecommendation);
      setStagingConfirmed(minutes.stagingConfirmed);
      setClinicalRationale(minutes.clinicalRationale);
      setTrialRec(minutes.clinicalTrialRecommended);
      if (minutes.followUpActions.length > 0) {
        setActionsText(
          minutes.followUpActions
            .map((a) => `${a.specialty} | ${a.task} | ${a.dueWindow}`)
            .join('\n'),
        );
      }
      setFeedbackSuccess('AI drafted structured MDT consensus minutes. Review the draft before saving.');
      pushToast({
        title: 'AI consensus minutes drafted',
        description: `Review the draft before saving it for ${activeCase.mrn}.`,
        variant: 'info',
        organBoard: activeCase.organBoard,
      });
    } catch (err) {
      if (activeCaseRef.current === caseId) setFeedbackError(err instanceof Error ? err.message : 'AI minutes drafting failed.');
    } finally {
      setDraftingAi(false);
    }
  };

  const handleSaveDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCase) return;
    setFeedbackError(null);
    setFeedbackSuccess(null);

    if (!primaryRec.trim() || !clinicalRationale.trim()) {
      setFeedbackError('Primary recommendation and clinical rationale are required to lock consensus.');
      return;
    }

    const followUpActions: ConsensusActionItem[] = actionsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [specialtyRaw, taskRaw, dueRaw] = line.split('|').map((s) => s.trim());
        return {
          specialty: (specialtyRaw || 'Medical Oncology') as SpecialtyRole,
          task: taskRaw || line,
          dueWindow: dueRaw || 'Within 14 days',
        };
      });

    const caseId = activeCase.id;
    setSigning(true);
    try {
      const { patientCase: signedCase } = await api.saveConsensusDraft(caseId, {
        revision: activeCase.consensusDraft?.revision ?? null,
        primaryRecommendation: primaryRec.trim(),
        stagingConfirmed: stagingConfirmed.trim(),
        clinicalRationale: clinicalRationale.trim(),
        clinicalTrialRecommended: trialRec.trim(),
        followUpActions,
        meetingId: meeting.id,
      });
      onCaseUpdated(signedCase);
      if (activeCaseRef.current === caseId) setFeedbackSuccess('Draft saved for chair review.');
      pushToast({
        title: 'Consensus draft saved',
        variant: 'success',
        organBoard: signedCase.organBoard,
      });
    } catch (err) {
      if (activeCaseRef.current === caseId) setFeedbackError(err instanceof Error ? err.message : 'Unable to save consensus draft.');
    } finally {
      setSigning(false);
    }
  };

  const handleRatify = async () => {
    if (!canSignOff || !activeCase?.consensusDraft || signing) return;
    setSigning(true); setFeedbackError(null);
    try {
      const { patientCase } = await api.signConsensus(activeCase.id, meeting.id, activeCase.consensusDraft.revision);
      onCaseUpdated(patientCase);
      pushToast({ title: 'Consensus ratified', organBoard: patientCase.organBoard });
    } catch (err) { setFeedbackError(err instanceof Error ? err.message : 'Unable to ratify consensus.'); }
    finally { setSigning(false); }
  };

  const handleHandover = async () => {
    if (handingOver) return;
    setHandingOver(true);
    try {
      const { meeting: updated } = await api.updateMeeting(meeting.id, { revision: meeting.revision, handover: true });
      onMeetingUpdated(updated);
      pushToast({ title: 'Chair handed over to deputy' });
    } catch (err) { setFeedbackError(err instanceof Error ? err.message : 'Unable to hand over.'); }
    finally { setHandingOver(false); }
  };

  const handleExportReport = async () => {
    if (!activeCase) return;
    const { text } = await api.exportCaseReport(activeCase.id).catch((err) => {
      setFeedbackError(err.message); return { text: '' };
    });
    if (!text) return;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeCase.mrn}_MDT_Consensus_Report.txt`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast({
      title: 'EHR report exported',
      description: `Downloaded consensus summary for ${activeCase.mrn}.`,
      variant: 'success',
      organBoard: activeCase.organBoard,
    });
  };

  const saveSession = async (change: { roomStatus: 'Live' | 'Completed' } | { presenterId: string }) => {
    setSessionSaving(true);
    setFeedbackError(null);
    try {
      const { meeting: updated } = await api.updateMeeting(meeting.id, { ...change, revision: meeting.revision });
      onMeetingUpdated(updated);
      setNewPresenter('');
      pushToast({ title: 'presenterId' in change ? 'Radiology presenter updated' : change.roomStatus === 'Live' ? 'Session started' : 'Session ended' });
    } catch (error) {
      setFeedbackError(error instanceof Error ? error.message : 'Unable to update the session.');
    } finally {
      setSessionSaving(false);
    }
  };

  const mins = String(Math.floor(timerSeconds / 60)).padStart(2, '0');
  const secs = String(timerSeconds % 60).padStart(2, '0');

  if (!activeCase) {
    return (
      <div className="p-6 text-sm text-ink-muted">
        {meeting.roomStatus === 'Completed' ? 'This session has ended.' : 'No patient cases are available in this meeting.'}
      </div>
    );
  }

  const voteOptions = voteOptionsFor(activeCase);

  return (
    <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-5">
      {/* Live Room Status & Presenter Telemetry Bar */}
      <section className="p-4 rounded-lg bg-panel border border-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div data-tour="live-status" className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`inline-flex items-center gap-1.5 font-semibold ${connected ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
              <span
                className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`}
                aria-hidden="true"
              />
              {connected ? 'Live Room Connected' : 'Connecting...'}
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="text-ink-muted">{meeting.organBoard} Board</span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              {connected ? `${presence.length || 1} connected` : 'Not connected'}
            </span>
          </div>
          <h2 className="font-display text-base sm:text-lg font-bold text-ink">
            {meeting.title}
          </h2>
        </div>

        {/* Case Timer & Sync Toggle */}
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={followPresenter}
              onChange={(e) => setFollowPresenter(e.target.checked)}
              className="accent-blue-700 dark:accent-sky-400"
            />
            <span>Follow Presenter Slice Sync</span>
          </label>

          <div role="group" aria-label="Local timer" title="Local timer" className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
            <span className="font-mono text-sm font-semibold tabular-nums text-ink">
              {mins}:{secs}
            </span>
            <button
              type="button"
              disabled={!controlsSession || meeting.roomStatus !== 'Live'} onClick={() => setTimerRunning((r) => !r)}
              aria-label={timerRunning ? 'Pause case timer' : 'Start case timer'}
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              disabled={!controlsSession || meeting.roomStatus !== 'Live'}
              onClick={() => {
                setTimerRunning(false);
                setTimerSeconds(allocatedSeconds);
              }}
              aria-label="Reset case timer"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={!activeCase.consensus || !clinician || !(actingChair || leadsCase(clinician, activeCase)
              || (clinician.specialty === 'MDT Coordinator' && clinician.boards.includes(activeCase.organBoard))
              || activeCase.consensus.signedOffById === clinician.id)}
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Report</span>
          </button>
        </div>
      </section>

      {(coordinator || (actingChair && meeting.roomStatus === 'Live')) && meeting.roomStatus !== 'Completed' && (
        <section aria-label="Session controls" className="rounded-lg bg-panel border border-hairline p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-ink">Session Controls</h3>
          <div className="flex flex-wrap items-end gap-3">
            {coordinator && meeting.roomStatus === 'Live' && activeCase.id === meeting.activeCaseId && <>
              <div className="min-w-0">
                <label htmlFor="live-presenter" className={FORM_LABEL}>Radiology Presenter</label>
                <select id="live-presenter" className={FORM_CONTROL} value={newPresenter || activePresenter || ''} onChange={(event) => setNewPresenter(event.target.value)}>
                  <option value="">Select a presenter</option>
                  {clinicians.filter((person) => isRadiologist(person) && !person.disabledAt && canReadCase(person, activeCase)
                    && person.boards.some((board) => meeting.participatingBoards.includes(board))).map((person) =>
                    <option key={person.id} value={person.id}>{person.fullName}</option>)}
                </select>
              </div>
              <motion.button type="button" whileTap={{ scale: 0.97 }} className={`${SECONDARY_BUTTON} disabled:opacity-50`}
                disabled={sessionSaving || !newPresenter || newPresenter === activePresenter} onClick={() => void saveSession({ presenterId: newPresenter })}>
                Update Presenter
              </motion.button>
            </>}
            <motion.button type="button" whileTap={{ scale: 0.97 }} className={`${SECONDARY_BUTTON} disabled:opacity-50`} disabled={sessionSaving}
              onClick={() => void saveSession({ roomStatus: meeting.roomStatus === 'Live' ? 'Completed' : 'Live' })}>
              {meeting.roomStatus === 'Live' ? 'End Session' : 'Go Live'}
            </motion.button>
            {actingChair && meeting.roomStatus === 'Live' && meeting.chairId === clinician?.id && meeting.deputyId &&
              <motion.button type="button" whileTap={{ scale: 0.97 }} className={`${SECONDARY_BUTTON} disabled:opacity-50`} disabled={handingOver} onClick={() => void handleHandover()}>
                {handingOver ? 'Handing Over...' : 'Hand Over to Deputy'}
              </motion.button>}
          </div>
        </section>
      )}

      {feedbackError && (
        <div role="alert" className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {feedbackError}
        </div>
      )}
      {feedbackSuccess && (
        <div role="status" className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
          {feedbackSuccess}
        </div>
      )}

      {/* Main Live Board Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Agenda Queue + Connected Clinicians */}
        <div className="xl:col-span-3 space-y-4">
          <section className="rounded-lg bg-panel border border-hairline p-4 space-y-3">
            <h3 className="font-display text-xs font-semibold text-ink">
              Board Agenda Queue ({meeting.agenda.length})
            </h3>
            <div className="space-y-1.5">
              {meeting.agenda.map((item, idx) => {
                const c = cases.find((x) => x.id === item.caseId);
                if (!c) return null;
                const isSelected = c.id === activeCase.id;
                const token = getOrganBoardTheme(c.organBoard);
                return (
                  <motion.button
                    key={c.id}
                    type="button"
                    whileTap={{ scale: 0.985 }}
                    onClick={() => handleSelectAgendaCase(c.id)}
                    disabled={selectingCase}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`w-full p-2.5 rounded-md border text-left transition-colors disabled:opacity-50 ${
                      isSelected
                        ? `${token.borderClass} ${token.softBgClass}`
                        : 'border-hairline hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                        <span
                          className={`h-2 w-2 rounded-xs shrink-0 ${token.swatchClass}`}
                          aria-hidden="true"
                        />
                        {String(idx + 1).padStart(2, '0')}. {c.mrn}
                      </span>
                      <span className="inline-flex items-center gap-2">
                        {c.id === meeting.activeCaseId && (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">Active</span>
                        )}
                        <span
                          className={
                            c.status === 'Consensus Reached'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {c.status === 'Consensus Reached' ? 'Signed' : `${item.allocatedMinutes}m`}
                        </span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-2">
                      {c.primaryDiagnosis}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className={`font-medium ${token.textClass}`}>{c.organBoard}</span> · {c.stageGroup}
                    </p>
                  </motion.button>
                );
              })}
            </div>
          </section>

          <section className="rounded-lg bg-panel border border-hairline p-4 space-y-2.5">
            <h3 className="font-display text-xs font-semibold text-ink">
              Live Connected Specialists
            </h3>
            {presence.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Connecting live presence roster...
              </p>
            ) : (
              <ul className="divide-y divide-hairline text-xs">
                {presence.map((p) => (
                  <li key={p.clinicianId} className="py-2">
                    <p className="font-medium text-ink">{p.fullName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{p.specialty}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Center/Right: Presenting Case Stage + Live Voting + Sign-Off */}
        <div className="xl:col-span-9 space-y-5">
          {/* Active Case Presentation Header with Organ-Board Accent */}
          <div className="relative overflow-hidden rounded-lg bg-panel border border-hairline">
            <div className={`h-0.5 w-full ${getOrganBoardTheme(activeCase.organBoard).topRuleClass}`} aria-hidden="true" />
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className={`inline-flex items-center gap-1.5 font-mono font-semibold ${getOrganBoardTheme(activeCase.organBoard).textClass}`}>
                    <span className={`h-2 w-2 rounded-xs ${getOrganBoardTheme(activeCase.organBoard).swatchClass}`} aria-hidden="true" />
                    Presenting: {activeCase.mrn}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeCase.patientInitials} ({activeCase.age}y {activeCase.sex})
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {activeCase.tnmT} {activeCase.tnmN} {activeCase.tnmM} ({activeCase.stageGroup})
                  </span>
                </div>
                <h3 className="font-display text-base font-semibold text-ink mt-0.5">
                  {activeCase.primaryDiagnosis}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div role="tablist" aria-label="Case stage view" className="flex items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-slate-900 overflow-x-auto">
                  {(
                    [
                      ['dicom', 'Synced DICOM'],
                      ['summary', 'Summary & NGS'],
                    ] as const
                  ).map(([id, label]) => {
                    const active = activeStageTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveStageTab(id)}
                        className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'text-ink'
                            : 'text-ink-muted hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {active && (
                          <SlidingHighlight
                            layoutId="live-stage-tab"
                            className="bg-white dark:bg-slate-800 shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{label}</span>
                      </button>
                    );
                  })}
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => onOpenFullDossier(activeCase.id)}
                  className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
                >
                  Full Dossier
                </motion.button>
              </div>
            </div>
          </div>

          {presenterSync && presenterSync.caseId === activeCase.id && (
            <div className="px-3.5 py-2 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2 font-mono">
              <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Presenter Sync ({presenterSync.presenterName}): Slice {presenterSync.sliceIndex + 1} · WW{' '}
                {presenterSync.windowWidth} / WL {presenterSync.windowCenter}
              </span>
            </div>
          )}

          {/* Presenting Stage: DICOM Viewer OR Clinical Summary */}
          {activeStageTab === 'dicom' ? (
            <DicomViewer
              clinician={clinician}
              patientCase={activeCase}
              annotations={annotations}
              onAnnotationAdded={(a) => setAnnotations((prev) => [a, ...prev])}
              onAnnotationDeleted={(id) => setAnnotations((prev) => prev.filter((a) => a.id !== id))}
              externalSync={presenterSync}
              followPresenter={followPresenter}
              compact
              onBroadcastSync={canPresent ? (state) =>
                emitPresenterSync({
                  meetingId: meeting.id,
                  caseId: activeCase.id,
                  ...state,
                }) : undefined
              }
            />
          ) : (
            <div className="p-5 rounded-lg bg-panel border border-hairline space-y-4">
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {activeCase.clinicalSummary}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-hairline text-xs">
                <div>
                  <h4 className="font-semibold text-ink mb-1.5">
                    Actionable Molecular Variants
                  </h4>
                  {activeCase.genomics.mutations.length === 0 ? (
                    <p className="text-slate-500 dark:text-slate-400">None reported</p>
                  ) : (
                    <ul className="space-y-1 font-mono">
                      {activeCase.genomics.mutations.map((m, i) => (
                        <li key={i} className="text-slate-700 dark:text-slate-300">
                          {m.gene} {m.variant} · {m.tier} ({m.actionableTherapy})
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <h4 className="font-semibold text-ink mb-1.5">
                    Pathology &amp; Biomarkers
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    {activeCase.pathology.pathologistNote}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Split: Live Multidisciplinary Voting + Formal Consensus Sign-Off */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Live Consensus Voting */}
            <section className="lg:col-span-6 rounded-lg bg-panel border border-hairline p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
                <div className="flex items-center gap-2">
                  <Vote className="h-4 w-4 text-blue-700 dark:text-sky-400" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold text-ink">
                    Multidisciplinary Consensus Voting
                  </h3>
                </div>
                <span
                  data-tour="live-quorum"
                  className={`font-mono text-xs font-semibold ${
                    quorum.quorumMet
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {quorum.uniqueSpecialties}/3 Specialties · {quorum.quorumMet ? 'Quorum Met' : 'Pending'}
                </span>
              </div>

              {/* Tally Bars */}
              <div className="space-y-2.5">
                {quorum.tallies.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No specialty votes recorded for this case yet.
                  </p>
                ) : (
                  quorum.tallies.map((t) => (
                    <div key={t.optionLabel} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-ink">
                          {t.optionLabel}
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          {t.count} ({t.percentage}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: Math.max(0.02, t.percentage / 100) }}
                          transition={CLINICAL_SPRING}
                          style={{ transformOrigin: 'left center' }}
                          className={`h-full w-full ${getOrganBoardTheme(activeCase.organBoard).swatchClass}`}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t.specialties.join(' · ')}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {/* Cast Vote Form */}
              <form data-tour="live-vote-form" hidden={!canVote} onSubmit={handleCastVote} className="pt-3 border-t border-hairline space-y-2.5">
                <div>
                  <label htmlFor="vote-option" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Select Treatment Pathway Vote
                  </label>
                  <select
                    id="vote-option"
                    value={voteOptions.includes(selectedVoteOption) ? selectedVoteOption : voteOptions[0]}
                    onChange={(e) => setSelectedVoteOption(e.target.value)}
                    className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  >
                    {voteOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="vote-rationale" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Specialty Rationale
                  </label>
                  <input
                    id="vote-rationale"
                    type="text"
                    required value={voteRationale}
                    onChange={(e) => setVoteRationale(e.target.value)}
                    placeholder="Brief clinical justification for your specialty..."
                    className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingVote}
                  className="w-full py-2 px-4 rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-50"
                >
                  {submittingVote ? 'Submitting Vote...' : 'Cast Specialty Vote'}
                </button>
              </form>
              {!canVote && (
                <p className="pt-3 border-t border-hairline text-xs text-ink-muted">
                  {activeCase.consensus
                    ? 'Consensus is signed off and voting is locked.'
                    : meeting.roomStatus !== 'Live'
                      ? 'Start the live session to open specialty voting.'
                      : clinician?.specialty === 'MDT Coordinator'
                        ? 'Voting is restricted to board specialists during live sessions.'
                        : 'Select the active live case to cast your specialty vote.'}
                </p>
              )}
            </section>

            {/* Formal Consensus Sign-Off Form */}
            <section className="lg:col-span-6 rounded-lg bg-panel border border-hairline p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold text-ink">
                    Final Consensus Sign-Off
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleDraftMinutesWithAi}
                  disabled={draftingAi || !canDraft}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium text-blue-700 dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{draftingAi ? 'Drafting...' : 'AI Draft Minutes'}</span>
                </button>
              </div>

              <form onSubmit={handleSaveDraft} className="space-y-3">
                <fieldset disabled={!canDraft || signing} className="space-y-3">
                <div>
                  <label htmlFor="consensus-rec" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Primary Multidisciplinary Recommendation *
                  </label>
                  <input
                    id="consensus-rec"
                    type="text"
                    value={primaryRec}
                    onChange={(e) => setPrimaryRec(e.target.value)}
                    placeholder="e.g. Initiate neoadjuvant Osimertinib followed by RUL lobectomy"
                    className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="consensus-stage" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Confirmed Staging
                  </label>
                  <input
                    id="consensus-stage"
                    type="text"
                    value={stagingConfirmed}
                    onChange={(e) => setStagingConfirmed(e.target.value)}
                    className="w-full px-3 py-2 rounded-md text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="consensus-rationale" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Board Rationale &amp; Guideline Justification *
                  </label>
                  <textarea
                    id="consensus-rationale"
                    rows={2}
                    value={clinicalRationale}
                    onChange={(e) => setClinicalRationale(e.target.value)}
                    placeholder="Summarize board reasoning, biomarker impact, and surgical/RT consensus..."
                    className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="consensus-trial" className={FORM_LABEL}>Clinical Trial Referral</label>
                  <input
                    id="consensus-trial"
                    type="text"
                    value={trialRec}
                    onChange={(e) => setTrialRec(e.target.value)}
                    placeholder="e.g. Refer for matched biomarker trial screening, or None"
                    className={FORM_CONTROL}
                  />
                </div>
                <div>
                  <label htmlFor="consensus-actions" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Follow-Up Actions (Specialty | Task | Due Window)
                  </label>
                  <textarea
                    id="consensus-actions"
                    rows={2}
                    value={actionsText}
                    onChange={(e) => setActionsText(e.target.value)}
                    className="w-full px-3 py-2 rounded-md text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  />
                </div>
                {aiDrafted && <p className="text-[11px] text-amber-700 dark:text-amber-400">AI-drafted minutes. For decision support only. Review against the clinical record before saving.</p>}
                {canDraft && <button type="submit" className={SECONDARY_BUTTON}>Save Draft</button>}
                </fieldset>
                {canSignOff && <button
                  type="button"
                  onClick={handleRatify}
                  disabled={signing || !quorum.quorumMet || !activeCase.consensusDraft
                    || primaryRec !== draft?.primaryRecommendation || clinicalRationale !== draft?.clinicalRationale
                    || stagingConfirmed !== draft?.stagingConfirmed || trialRec !== draft?.clinicalTrialRecommended
                    || actionsText !== draft?.followUpActions.map((item) => `${item.specialty} | ${item.task} | ${item.dueWindow}`).join('\n')}
                  className="w-full py-2.5 px-4 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {signing ? 'Locking Consensus...' : 'Sign Off & Ratify MDT Consensus'}
                </button>}
                {!canSignOff && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    The acting chair signs the saved draft after quorum is met.
                  </p>
                )}
              </form>
            </section>
          </div>

          {/* Live Room Secure Messaging */}
          <CaseChatPanel
            readOnly={meeting.roomStatus === 'Completed' || Boolean(meeting.archivedAt)}
            roomId={`meeting:${meeting.id}`}
            caseId={activeCase.id}
            tokenVersion={tokenVersion}
            title={`Live Board Discussion — ${meeting.title}`}
          />
        </div>
      </div>
    </div>
  );
}
