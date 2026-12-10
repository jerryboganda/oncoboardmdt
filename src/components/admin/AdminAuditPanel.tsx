import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Download, Search, ShieldCheck } from 'lucide-react';
import { FORM_CONTROL, FORM_LABEL, SECONDARY_BUTTON } from '../../lib/access';
import { downloadCsv } from '../../lib/download';
import { api } from '../../services/api';
import type { AuditPage } from '../../types';
import { useToast } from '../ToastProvider';
import { CARD, ERROR_CLASS, formatWhen, TABLE_HEAD_ROW } from './adminShared';

const PAGE_SIZE = 50;

// The master administrator searches every platform event: clinical work, boards, accounts, settings and security.
export function AdminAuditPanel() {
  const { pushToast } = useToast();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<AuditPage | null>(null);
  const [facets, setFacets] = useState<NonNullable<AuditPage['facets']>>({ resourceTypes: [], actions: [] });
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const facetsLoaded = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => { setDebounced(query.trim()); setOffset(0); }, 350);
    return () => window.clearTimeout(timer);
  }, [query]);

  const filters = { q: debounced, resourceType, action, from, to };

  useEffect(() => {
    let active = true;
    setError('');
    api.searchAudit({ ...filters, limit: PAGE_SIZE, offset, facets: !facetsLoaded.current })
      .then((next) => {
        if (!active) return;
        setPage(next);
        if (next.facets) { setFacets(next.facets); facetsLoaded.current = true; }
      })
      .catch((err: Error) => { if (active) { setPage(null); setError(err.message); } });
    return () => { active = false; };
    // `filters` is rebuilt every render from the values listed below.
  }, [debounced, resourceType, action, from, to, offset]);

  const reset = (apply: () => void) => { apply(); setOffset(0); };

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { text, rows } = await api.exportAudit(filters);
      downloadCsv(`oncoboard-audit-${new Date().toISOString().slice(0, 10)}.csv`, text);
      pushToast({ title: 'Audit log exported', description: `${rows} ${rows === 1 ? 'event' : 'events'} saved to CSV${rows >= 5000 ? ' (limit of 5,000 reached; narrow the dates for the rest)' : ''}.` });
    } catch (err) {
      pushToast({ title: 'Audit log not exported', description: err instanceof Error ? err.message : 'Try again.', variant: 'warning' });
    } finally {
      setExporting(false);
    }
  };

  const total = page?.total ?? 0;
  const end = Math.min(offset + PAGE_SIZE, total);

  return (
    <section aria-label="Platform audit log" className={`${CARD} overflow-hidden`}>
      <div className="px-5 py-4 border-b border-hairline flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <div>
            <h2 className="font-display text-sm font-semibold text-ink">Platform Audit Log (Append-Only)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Cases, sessions, boards, accounts, settings and security events.</p>
          </div>
        </div>
        <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} disabled={exporting || total === 0} onClick={() => void exportCsv()}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />{exporting ? 'Exporting...' : 'Export CSV'}
        </motion.button>
      </div>

      <div className="p-4 border-b border-hairline grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        <div className="xl:col-span-2">
          <label htmlFor="audit-search" className={FORM_LABEL}>Search</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" aria-hidden="true" />
            <input id="audit-search" type="search" className={`${FORM_CONTROL} pl-9`} placeholder="Person, MRN, action or detail" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="audit-resource" className={FORM_LABEL}>Record type</label>
          <select id="audit-resource" className={FORM_CONTROL} value={resourceType} onChange={(event) => reset(() => setResourceType(event.target.value))}>
            <option value="">All record types</option>
            {facets.resourceTypes.map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="audit-action" className={FORM_LABEL}>Action</label>
          <select id="audit-action" className={FORM_CONTROL} value={action} onChange={(event) => reset(() => setAction(event.target.value))}>
            <option value="">All actions</option>
            {facets.actions.map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="audit-from" className={FORM_LABEL}>From</label>
            <input id="audit-from" type="date" className={`${FORM_CONTROL} font-mono`} value={from} max={to || undefined} onChange={(event) => reset(() => setFrom(event.target.value))} />
          </div>
          <div>
            <label htmlFor="audit-to" className={FORM_LABEL}>To</label>
            <input id="audit-to" type="date" className={`${FORM_CONTROL} font-mono`} value={to} min={from || undefined} onChange={(event) => reset(() => setTo(event.target.value))} />
          </div>
        </div>
      </div>

      {error && <div className="p-4 border-b border-hairline"><p role="alert" className={ERROR_CLASS}>{error}</p></div>}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead><tr className={TABLE_HEAD_ROW}>
            {['Time', 'Person', 'Action', 'Record', 'Detail'].map((label) => <th key={label} scope="col" className="py-2.5 px-4 whitespace-nowrap">{label}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-hairline">
            {!page && !error ? Array.from({ length: 4 }, (_, index) => (
              <tr key={index} aria-hidden="true"><td colSpan={5} className="py-3 px-4"><div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" /></td></tr>
            )) : page && page.logs.length === 0 ? (
              <tr><td colSpan={5} className="py-12 px-6 text-center">
                <p className="text-sm font-medium text-ink">No audit events match</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Widen the dates or clear a filter.</p>
              </td></tr>
            ) : page?.logs.map((entry) => (
              <tr key={entry.id} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/45 transition-colors">
                <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">{formatWhen(entry.createdAt)}</td>
                <td className="py-3 px-4 whitespace-nowrap"><span className="font-medium text-ink">{entry.actorName}</span><span className="text-slate-500 dark:text-slate-400"> · {entry.actorSpecialty}</span></td>
                <td className="py-3 px-4 font-mono font-semibold text-blue-700 dark:text-sky-400 whitespace-nowrap">{entry.action}</td>
                <td className="py-3 px-4 whitespace-nowrap"><span className="text-ink-muted">{entry.resourceType}</span><span className="font-mono text-[11px] text-slate-500 dark:text-slate-400"> {entry.resourceId}</span></td>
                <td className="py-3 px-4 min-w-64 text-slate-700 dark:text-slate-300">{entry.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-3 border-t border-hairline flex items-center justify-between gap-3">
        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {total === 0 ? '0 events' : `${offset + 1}–${end} of ${total} events`}
        </p>
        <div className="flex items-center gap-2">
          <button type="button" className={SECONDARY_BUTTON} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} aria-label="Previous page">
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />Previous
          </button>
          <button type="button" className={SECONDARY_BUTTON} disabled={end >= total} onClick={() => setOffset(offset + PAGE_SIZE)} aria-label="Next page">
            Next<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
