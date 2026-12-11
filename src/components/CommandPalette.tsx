import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Command, Search, X } from 'lucide-react';
import {
  buildCommandItems,
  filterCommandItems,
  type CommandActionPayload,
  type CommandCategory,
} from '../lib/commandSearch';
import { useBoardRegistry } from '../hooks/usePlatform';
import { isActiveBoard } from '../lib/boardRegistry';
import { getOrganBoardTheme } from '../lib/organPalette';
import { canAudit, canManageClinicians, isCoordinator } from '../lib/access';
import type { Clinician, MdtMeeting, PatientCase } from '../types';
import { CLINICAL_SPRING } from './MotionPrimitives';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  cases: PatientCase[];
  meetings: MdtMeeting[];
  theme: 'light' | 'dark';
  clinician: Clinician | null;
  demoMode: boolean;
  onExecute: (action: CommandActionPayload) => void;
}

const CATEGORY_ORDER: CommandCategory[] = [
  'Patient Cases',
  'Tumour Board Sessions',
  'Workspaces & Boards',
  'Quick Actions',
];

export function CommandPalette({
  open,
  onClose,
  cases,
  meetings,
  theme,
  clinician,
  demoMode,
  onExecute,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const keyNavRef = useRef(false);
  const registry = useBoardRegistry();

  const accountMode = demoMode && !clinician?.mustChangePassword ? 'demo' : clinician ? 'account' : 'sign-in';
  const allItems = useMemo(
    () => buildCommandItems(cases, meetings, theme, accountMode).filter(({ action }) => {
      if (action.type === 'new-case') return clinician && !clinician.mustChangePassword && isCoordinator(clinician);
      if (action.type === 'open-tour') return clinician && !clinician.mustChangePassword && (clinician.accessApproved || clinician.isAccessAdmin);
      if (action.type === 'navigate-section') return clinician && !clinician.mustChangePassword
        && (action.section === 'audit' ? canAudit(clinician)
          : action.section === 'clinicians' ? canManageClinicians(clinician)
            : action.section === 'admin' ? clinician.isAccessAdmin
              : action.section === 'live-board' ? clinician.accessApproved : clinician.accessApproved || clinician.isAccessAdmin);
      if (action.type === 'filter-board') {
        if (!clinician || clinician.mustChangePassword || !(clinician.accessApproved || clinician.isAccessAdmin)) return false;
        return action.board === 'All' || cases.some((item) => item.organBoard === action.board)
          || (isActiveBoard(action.board) && (clinician.isAccessAdmin || clinician.boards.includes(action.board)));
      }
      return true;
    }),
    [cases, meetings, theme, clinician, registry, accountMode],
  );

  const filtered = useMemo(
    () => filterCommandItems(allItems, query),
    [allItems, query],
  );

  const grouped = useMemo(() => {
    const map = new Map<CommandCategory, typeof filtered>();
    for (const cat of CATEGORY_ORDER) {
      const subset = filtered.filter((item) => item.category === cat);
      if (subset.length > 0) map.set(cat, subset);
    }
    return map;
  }, [filtered]);

  // One flat list in display order drives the index, arrow keys and Enter.
  const ordered = useMemo(() => Array.from(grouped.values()).flat(), [grouped]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => {
      window.clearTimeout(timer);
      const active = document.activeElement;
      const focusLost = !active || active === document.body || panelRef.current?.contains(active);
      if (focusLost && opener?.isConnected) opener.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!keyNavRef.current) return;
    keyNavRef.current = false;
    document.getElementById(`command-option-${selectedIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        keyNavRef.current = true;
        setSelectedIndex((prev) => (ordered.length === 0 ? 0 : (prev + 1) % ordered.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        keyNavRef.current = true;
        setSelectedIndex((prev) =>
          ordered.length === 0 ? 0 : (prev - 1 + ordered.length) % ordered.length,
        );
      } else if (e.key === 'Enter' && ordered[selectedIndex]) {
        // A focused button/link handles its own Enter; only the search field (or the body) runs the selection.
        const target = e.target;
        if (target instanceof HTMLElement && target !== inputRef.current && target.closest('button, a[href]')) return;
        e.preventDefault();
        onExecute(ordered[selectedIndex].action);
        onClose();
      } else if (e.key === 'Tab') {
        const panel = panelRef.current;
        const items = Array.from(
          panel?.querySelectorAll<HTMLElement>('input:not([disabled]), button:not([disabled]):not([tabindex="-1"])') ?? [],
        );
        if (!panel || items.length === 0) return;
        const active = document.activeElement;
        const outside = !active || !panel.contains(active);
        if (e.shiftKey && (outside || active === items[0])) {
          e.preventDefault();
          items[items.length - 1].focus();
        } else if (!e.shiftKey && (outside || active === items[items.length - 1])) {
          e.preventDefault();
          items[0].focus();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, ordered, selectedIndex, onExecute, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Clinical Command Palette"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/60 backdrop-blur-[2px]"
        >
          <motion.div
            ref={panelRef}
            data-testid="command-palette-dialog"
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={CLINICAL_SPRING}
            className="w-full max-w-2xl rounded-lg bg-panel border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
          >
            {/* Search Input Header */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-hairline">
              <Search className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
              <label htmlFor="command-palette-input" className="sr-only">
                Jump to patient case, organ board, meeting, or clinical action
              </label>
              <input
                ref={inputRef}
                id="command-palette-input"
                type="text"
                role="combobox"
                aria-expanded={ordered.length > 0}
                aria-controls="command-palette-listbox"
                aria-autocomplete="list"
                aria-activedescendant={ordered.length > 0 ? `command-option-${selectedIndex}` : undefined}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to MRN, diagnosis, mutation (e.g. EGFR, IDH1), organ board, or action..."
                className="flex-1 bg-transparent text-sm text-ink placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close command palette"
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Results List */}
            <div
              id="command-palette-listbox"
              role={ordered.length > 0 ? 'listbox' : undefined}
              aria-label="Command results"
              className="max-h-[56vh] overflow-y-auto py-2"
            >
              {filtered.length === 0 ? (
                <div className="px-6 py-10 text-center space-y-1">
                  <p className="text-sm font-medium text-ink">
                    No matching clinical cases or commands found.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Try searching by MRN (e.g. ONC-2026-4102), gene (EGFR, HER2), or a board name.
                  </p>
                </div>
              ) : (
                Array.from(grouped.entries()).map(([category, items]) => (
                  <div key={category} role="group" aria-label={category} className="mb-2 last:mb-0">
                    <p aria-hidden="true" className="px-4 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {category}
                    </p>
                    <div>
                      {items.map((item) => {
                        const globalIdx = ordered.indexOf(item);
                        const isSelected = globalIdx === selectedIndex;
                        const boardTheme = item.boardColor
                          ? getOrganBoardTheme(item.boardColor)
                          : null;

                        return (
                          <button
                            key={item.id}
                            id={`command-option-${globalIdx}`}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            tabIndex={-1}
                            onMouseEnter={() => setSelectedIndex(globalIdx)}
                            onClick={() => {
                              onExecute(item.action);
                              onClose();
                            }}
                            className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                              isSelected
                                ? 'bg-slate-100 dark:bg-slate-800/80'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              {boardTheme && (
                                <span
                                  className={`mt-1.5 h-2 w-2 rounded-xs shrink-0 ${boardTheme.swatchClass}`}
                                  aria-hidden="true"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-ink truncate">
                                  {item.title}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {item.subtitle}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {item.meta && (
                                <span
                                  className={`font-mono text-[11px] ${
                                    item.meta === 'Urgent'
                                      ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                      : item.meta === 'Live'
                                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                        : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {item.meta}
                                </span>
                              )}
                              <ArrowRight
                                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                                  isSelected
                                    ? 'text-ink translate-x-0.5'
                                    : 'text-slate-300 dark:text-slate-600'
                                }`}
                                aria-hidden="true"
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Keyboard Hint Footer */}
            <div className="px-4 py-2.5 border-t border-hairline bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-3 font-mono">
                <span>↑↓ Navigate</span>
                <span>↵ Open</span>
                <span>Esc Close</span>
              </div>
              <span className="inline-flex items-center gap-1 font-mono">
                <Command className="h-3 w-3" aria-hidden="true" />K Quick Jump
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
