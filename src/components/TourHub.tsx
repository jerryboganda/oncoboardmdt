import { motion } from 'motion/react';
import { CheckCircle2, ChevronRight, Compass, Download, X } from 'lucide-react';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../lib/access';
import { guidesFor, roleLabels, stepsFor, toursFor, type TourGroup } from '../lib/tours';
import type { Clinician } from '../types';
import { SpringModal } from './MotionPrimitives';

// DESIGN_SYSTEM.md section 8.16: the list of tours (hub) and the first-sign-in offer.

const GROUPS: { id: TourGroup; label: string }[] = [
  { id: 'start', label: 'Start here' },
  { id: 'work', label: 'Your work' },
  { id: 'board', label: 'Board and live room' },
  { id: 'admin', label: 'Administration' },
];

const ROW_ACTION = 'group inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-blue-600 hover:text-blue-700 dark:hover:border-sky-400 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0';

interface TourHubProps {
  mode: 'offer' | 'hub' | 'running' | 'idle';
  clinician: Clinician;
  done: string[];
  onStart: (tourId: string) => void;
  onClose: () => void;
  onAnswerOffer: (accepted: boolean) => void;
  onReset: () => void;
}

export function TourHub({ mode, clinician, done, onStart, onClose, onAnswerOffer, onReset }: TourHubProps) {
  const tours = toursFor(clinician);
  const guides = guidesFor(clinician);
  const roles = roleLabels(clinician).join(' · ');

  return (
    <>
      <SpringModal open={mode === 'offer'} onClose={() => onAnswerOffer(false)} labelledBy="tour-offer-title" maxWidthClass="max-w-md">
        <div className="px-6 py-4 border-b border-hairline">
          <h2 id="tour-offer-title" className="font-display text-base font-semibold text-ink">Take the guided tour?</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{roles}</p>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            A two-minute walkthrough shows where everything is and what your role can do. It points at real controls and never saves or sends anything.
            You can reopen it at any time from Guided Tour in the sidebar.
          </p>
          <div className="flex justify-end gap-2">
            <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={() => onAnswerOffer(false)} className={SECONDARY_BUTTON}>
              Not Now
            </motion.button>
            <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={() => onAnswerOffer(true)} className={PRIMARY_BUTTON}>
              Start Tour
            </motion.button>
          </div>
        </div>
      </SpringModal>

      <SpringModal open={mode === 'hub'} onClose={onClose} labelledBy="tour-hub-title" maxWidthClass="max-w-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <div className="min-w-0">
            <h2 id="tour-hub-title" className="font-display text-base font-semibold text-ink inline-flex items-center gap-2">
              <Compass className="h-4 w-4" aria-hidden="true" />
              Guided Tour
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{roles} · {tours.length} tours</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guided tour list"
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-6 space-y-5">
          {GROUPS.map((group) => {
            const list = tours.filter((tour) => tour.group === group.id);
            if (list.length === 0) return null;
            return (
              <section key={group.id} aria-label={group.label} className="space-y-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{group.label}</p>
                <ul className="space-y-2">
                  {list.map((tour) => {
                    const finished = done.includes(tour.id);
                    return (
                      <li key={tour.id} className="flex items-start justify-between gap-3 p-3.5 rounded-md border border-hairline">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink">{tour.title}</p>
                          <p className="mt-0.5 text-xs text-ink-muted">{tour.summary}</p>
                          <p className="mt-1.5 flex items-center gap-3 text-[11px]">
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">{stepsFor(tour, clinician).length} steps</span>
                            {finished && (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Done
                              </span>
                            )}
                          </p>
                        </div>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => onStart(tour.id)}
                          aria-label={`${finished ? 'Replay' : 'Start'} tour: ${tour.title}`}
                          className={ROW_ACTION}
                        >
                          {finished ? 'Replay' : 'Start'}
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                        </motion.button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          {guides.length > 0 && (
            <section aria-label="Role guides" className="pt-4 border-t border-hairline space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Role guides (PDF)</p>
              <div className="flex flex-wrap gap-2">
                {guides.map((guide) => (
                  <a key={guide.id} href={guide.href} target="_blank" rel="noopener noreferrer" className={SECONDARY_BUTTON}>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {guide.title}
                  </a>
                ))}
              </div>
            </section>
          )}

          {done.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 font-medium transition-colors"
              >
                Reset progress
              </button>
            </div>
          )}
        </div>
      </SpringModal>
    </>
  );
}
