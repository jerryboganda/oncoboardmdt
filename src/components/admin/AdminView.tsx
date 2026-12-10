import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '../../services/api';
import type { AdminOverview, Clinician } from '../../types';
import type { ActiveNavSection } from '../Sidebar';
import { SlidingHighlight, VIEW_TRANSITION } from '../MotionPrimitives';
import { AdminBoardsPanel } from './AdminBoardsPanel';
import { AdminOverviewPanel } from './AdminOverviewPanel';
import { AdminRegistrationPanel } from './AdminRegistrationPanel';
import { AdminSecurityPanel } from './AdminSecurityPanel';
import { AdminSettingsPanel } from './AdminSettingsPanel';
import { ERROR_CLASS } from './adminShared';

type AdminTab = 'overview' | 'boards' | 'registration' | 'settings' | 'security';

const TABS: { id: AdminTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'boards', label: 'Boards' },
  { id: 'registration', label: 'Registration' },
  { id: 'settings', label: 'Settings' },
  { id: 'security', label: 'Security' },
];

interface AdminViewProps {
  actor: Clinician;
  // Tells the app to reload boards and settings after the administrator changed them.
  onChanged: () => void;
  onOpenSection: (section: ActiveNavSection) => void;
}

export function AdminView({ actor, onChanged, onOpenSection }: AdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(() => {
    api.getAdminOverview().then((next) => { setOverview(next); setError(''); })
      .catch((err: Error) => setError(err.message));
  }, []);
  useEffect(reload, [reload]);

  // Boards, registration and settings change what every screen shows, so each change refreshes the overview and the app.
  const changed = useCallback(() => { reload(); onChanged(); }, [reload, onChanged]);

  return (
    <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-6">
      <section aria-label="Platform control" className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-lg sm:text-xl font-bold text-ink">Platform Control</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Signed in as {actor.fullName}. Boards, access, settings and security for the whole platform.
          </p>
        </div>
        <div role="tablist" aria-label="Administration sections" className="flex items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-slate-900 overflow-x-auto max-w-full">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button key={item.id} type="button" role="tab" aria-selected={active} onClick={() => setTab(item.id)}
                className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${active ? 'text-ink' : 'text-ink-muted hover:text-slate-900 dark:hover:text-slate-200'}`}>
                {active && <SlidingHighlight layoutId="admin-tab" className="bg-white dark:bg-slate-800 shadow-xs" />}
                <span className="relative z-10">{item.label}</span>
                {item.id === 'registration' && (overview?.clinicians.pending ?? 0) > 0 && (
                  <span className="relative z-10 font-mono tabular-nums text-amber-700 dark:text-amber-400">{overview?.clinicians.pending}</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {error && <p role="alert" className={ERROR_CLASS}>{error}</p>}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} transition={VIEW_TRANSITION}>
          {tab === 'overview' && <AdminOverviewPanel overview={overview} onOpenSection={onOpenSection} onOpenTab={(next) => setTab(next)} />}
          {tab === 'boards' && <AdminBoardsPanel overview={overview} onChanged={changed} />}
          {tab === 'registration' && <AdminRegistrationPanel pending={overview?.clinicians.pending ?? 0} onChanged={changed} onOpenSection={onOpenSection} />}
          {tab === 'settings' && <AdminSettingsPanel onChanged={changed} />}
          {tab === 'security' && <AdminSecurityPanel actor={actor} onChanged={changed} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
