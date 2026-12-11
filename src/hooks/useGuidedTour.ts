import { useCallback, useEffect, useState } from 'react';
import { tourById, type Tour } from '../lib/tours';
import type { Clinician } from '../types';

type Mode = 'idle' | 'offer' | 'hub' | 'running';
interface Progress { offered: boolean; done: string[] }

// Progress is kept per clinician id in localStorage: no patient data, and never the session token (DESIGN_SYSTEM.md section 8.16).
const storageKey = (clinicianId: string) => `oncoboard-tour:v1:${clinicianId}`;

function loadProgress(clinicianId: string): Progress {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey(clinicianId)) ?? 'null');
    if (parsed && typeof parsed.offered === 'boolean' && Array.isArray(parsed.done)) return parsed;
  } catch { /* storage unavailable or damaged: start fresh */ }
  return { offered: false, done: [] };
}

function saveProgress(clinicianId: string, progress: Progress) {
  try { localStorage.setItem(storageKey(clinicianId), JSON.stringify(progress)); } catch { /* private mode: progress lasts for this page only */ }
}

/** Guided-tour state for the signed-in clinician. `ready` is true once the workspace has loaded and no sign-in dialog is open. */
export function useGuidedTour(clinician: Clinician | null, ready: boolean) {
  const clinicianId = clinician?.id ?? null;
  const eligible = Boolean(clinician && !clinician.mustChangePassword && (clinician.accessApproved || clinician.isAccessAdmin));
  const [mode, setMode] = useState<Mode>('idle');
  const [tour, setTour] = useState<Tour | null>(null);
  // Progress carries the id it belongs to, so a switch of clinician never reads the previous person's flags.
  const [stored, setStored] = useState<{ id: string; progress: Progress } | null>(null);
  const progress = stored && stored.id === clinicianId ? stored.progress : null;

  useEffect(() => {
    setMode('idle');
    setTour(null);
    setStored(clinicianId ? { id: clinicianId, progress: loadProgress(clinicianId) } : null);
  }, [clinicianId]);

  useEffect(() => {
    if (eligible && ready && progress && !progress.offered && mode === 'idle') setMode('offer');
  }, [eligible, ready, progress, mode]);

  const update = useCallback((change: (previous: Progress) => Progress) => {
    if (!clinicianId) return;
    setStored((previous) => {
      const next = change(previous && previous.id === clinicianId ? previous.progress : loadProgress(clinicianId));
      saveProgress(clinicianId, next);
      return { id: clinicianId, progress: next };
    });
  }, [clinicianId]);

  const start = useCallback((tourId: string) => {
    const found = tourById(tourId);
    if (!found) return;
    setTour(found);
    setMode('running');
  }, []);

  /** Answers the first-sign-in offer. The offer never returns, whichever answer is given. */
  const answerOffer = useCallback((accepted: boolean) => {
    update((previous) => ({ ...previous, offered: true }));
    if (accepted) start('welcome');
    else setMode('idle');
  }, [start, update]);

  /** Ends the running tour. A finished tour is ticked and returns to the list; a skipped one just closes. */
  const end = useCallback((completed: boolean) => {
    if (completed && tour) update((previous) => ({ offered: true, done: previous.done.includes(tour.id) ? previous.done : [...previous.done, tour.id] }));
    setTour(null);
    setMode(completed ? 'hub' : 'idle');
  }, [tour, update]);

  return {
    mode,
    tour,
    done: progress?.done ?? [],
    openHub: useCallback(() => { if (eligible) setMode('hub'); }, [eligible]),
    closeHub: useCallback(() => setMode('idle'), []),
    start,
    answerOffer,
    end,
    reset: useCallback(() => update(() => ({ offered: true, done: [] })), [update]),
  };
}
