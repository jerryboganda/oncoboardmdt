import { ArrowRight } from 'lucide-react';
import { getOrganBoardTheme } from '../../lib/organPalette';
import type { AdminOverview } from '../../types';
import type { ActiveNavSection } from '../Sidebar';
import { AnimatedNumber } from '../MotionPrimitives';
import { CARD, formatWhen, TABLE_HEAD_ROW } from './adminShared';
import { SECONDARY_BUTTON } from '../../lib/access';

interface Cell { label: string; value: number; swatch: string; valueClass: string; caption: string }

function Strip({ label, cells }: { label: string; cells: Cell[] }) {
  return (
    <section aria-label={label} className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-hairline rounded-lg bg-panel border border-hairline">
      {cells.map((cell) => (
        <div key={cell.label} className="p-4 sm:p-5">
          <p className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className={`h-2 w-2 rounded-xs shrink-0 ${cell.swatch}`} aria-hidden="true" />
            {cell.label}
          </p>
          <p className={`mt-1.5 text-2xl font-mono font-semibold ${cell.valueClass}`}><AnimatedNumber value={cell.value} /></p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{cell.caption}</p>
        </div>
      ))}
    </section>
  );
}

const NEUTRAL = { swatch: 'bg-slate-500 dark:bg-slate-400', valueClass: 'text-ink' };
const ACCENT = { swatch: 'bg-blue-700 dark:bg-sky-400', valueClass: 'text-blue-700 dark:text-sky-400' };
const URGENT = { swatch: 'bg-rose-600 dark:bg-rose-400', valueClass: 'text-rose-700 dark:text-rose-400' };
const GOOD = { swatch: 'bg-emerald-600 dark:bg-emerald-400', valueClass: 'text-emerald-700 dark:text-emerald-400' };

export function AdminOverviewPanel({ overview, onOpenSection, onOpenTab }: {
  overview: AdminOverview | null;
  onOpenSection: (section: ActiveNavSection) => void;
  onOpenTab: (tab: 'registration') => void;
}) {
  if (!overview) {
    return (
      <div className="space-y-6" aria-busy="true">
        {[0, 1].map((key) => <div key={key} className={`${CARD} p-5 animate-pulse`}><div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded" /></div>)}
      </div>
    );
  }
  const { clinicians, cases, meetings, attention } = overview;
  const items: { key: string; text: string; action: string; run: () => void }[] = [];
  if (clinicians.pending > 0) {
    items.push({ key: 'pending', text: `${clinicians.pending} ${clinicians.pending === 1 ? 'clinician is' : 'clinicians are'} waiting for access approval.`, action: 'Review Pending', run: () => onOpenSection('clinicians') });
  }
  if (attention.casesWithoutLead > 0) {
    items.push({ key: 'lead', text: `${attention.casesWithoutLead} open ${attention.casesWithoutLead === 1 ? 'case has' : 'cases have'} no active lead. Open the case and use Reassign Lead.`, action: 'Open Case Registry', run: () => onOpenSection('registry') });
  }
  if (attention.boardsWithoutCoordinator.length > 0) {
    items.push({ key: 'coordinator', text: `No approved MDT Coordinator on: ${attention.boardsWithoutCoordinator.join(', ')}. Nobody can register cases or schedule sessions there.`, action: 'Open Clinicians', run: () => onOpenSection('clinicians') });
  }

  return (
    <div className="space-y-6">
      <Strip label="People and access" cells={[
        { label: 'Active Clinicians', value: clinicians.active, ...NEUTRAL, caption: `${clinicians.deactivated} deactivated · ${clinicians.deleted} deleted` },
        { label: 'Pending Approvals', value: clinicians.pending, ...ACCENT, caption: 'Awaiting a verified specialty' },
        { label: 'Active Sign-ins', value: overview.sessions, ...NEUTRAL, caption: 'Sessions that have not expired' },
        { label: 'Live Sessions', value: meetings.live, ...GOOD, caption: `${meetings.scheduled} scheduled` },
      ]} />
      <Strip label="Clinical activity" cells={[
        { label: 'Open Cases', value: cases.open, ...NEUTRAL, caption: `${cases.archived} archived` },
        { label: 'Urgent Cases', value: cases.urgent, ...URGENT, caption: 'Open and marked urgent' },
        { label: 'Consensus Reached', value: cases.consensus, ...GOOD, caption: 'Signed-off decisions' },
        { label: 'Cases Without a Lead', value: attention.casesWithoutLead, ...(attention.casesWithoutLead ? URGENT : NEUTRAL), caption: 'Need reassignment' },
      ]} />

      <section aria-label="Needs attention" className={`${CARD} p-5 space-y-3`}>
        <h2 className="font-display text-sm font-semibold text-ink">Needs Attention</h2>
        {items.length === 0 ? (
          <p className="text-xs text-ink-muted">Nothing needs attention. Every open case has a lead and every board has a coordinator.</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {items.map((item) => (
              <li key={item.key} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 first:pt-0 last:pb-0">
                <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">{item.text}</p>
                <button type="button" className={`${SECONDARY_BUTTON} group shrink-0`} onClick={item.run}>
                  {item.action}
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform duration-150" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {clinicians.pending > 0 && (
          <button type="button" className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 transition-colors" onClick={() => onOpenTab('registration')}>
            Registration settings
          </button>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section aria-label="Board usage" className={`${CARD} overflow-hidden xl:col-span-7`}>
          <div className="px-5 py-4 border-b border-hairline">
            <h2 className="font-display text-sm font-semibold text-ink">Board Usage</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Clinicians, cases and sessions on each board, archived boards included.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead><tr className={TABLE_HEAD_ROW}>
                {['Board', 'Clinicians', 'Open cases', 'Archived', 'Sessions'].map((label) => <th key={label} scope="col" className="py-2.5 px-3 whitespace-nowrap">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-hairline text-xs">
                {overview.boards.map((board) => {
                  const token = getOrganBoardTheme(board.name);
                  return (
                    <tr key={board.name}>
                      <td className="py-2.5 px-3"><span className="inline-flex items-center gap-2 font-medium text-ink"><span className={`h-2 w-2 rounded-xs shrink-0 ${token.swatchClass}`} aria-hidden="true" />{board.name}</span></td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{board.clinicians}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{board.openCases}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{board.archivedCases}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{board.meetings}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-label="Recent activity" className={`${CARD} xl:col-span-5`}>
          <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
            <h2 className="font-display text-sm font-semibold text-ink">Recent Activity</h2>
            <button type="button" className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 transition-colors" onClick={() => onOpenSection('audit')}>Open Audit Log</button>
          </div>
          {overview.recent.length === 0 ? (
            <p className="py-8 px-5 text-xs text-ink-muted">No audit events recorded yet.</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {overview.recent.map((entry) => (
                <li key={entry.id} className="px-5 py-3 space-y-0.5">
                  <p className="text-xs text-ink"><span className="font-mono font-semibold text-blue-700 dark:text-sky-400">{entry.action}</span> · {entry.actorName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={entry.detail}>{entry.detail}</p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatWhen(entry.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
