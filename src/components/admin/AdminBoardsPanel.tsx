import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Pencil, Plus, X } from 'lucide-react';
import { FORM_CONTROL, FORM_LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/access';
import { BOARD_NAME_PATTERN, setBoardRegistry } from '../../lib/boardRegistry';
import { BOARD_HUE_PALETTE, BOARD_HUES, getOrganBoardTheme } from '../../lib/organPalette';
import { api } from '../../services/api';
import type { AdminOverview, BoardRecord } from '../../types';
import { useBoardRegistry } from '../../hooks/usePlatform';
import { SpringModal } from '../MotionPrimitives';
import { useToast } from '../ToastProvider';
import { CARD, DICOM_PRESET_LABELS, ERROR_CLASS, HUE_LABELS, MODAL_CLOSE_BUTTON, ROW_ICON_BUTTON, STAGING_LABELS, TABLE_HEAD_ROW } from './adminShared';

type Form = Pick<BoardRecord, 'name' | 'description' | 'hue' | 'dicomPreset' | 'staging'>;

const emptyForm = (index: number): Form => ({
  name: '', description: '', hue: BOARD_HUES[index % BOARD_HUES.length], dicomPreset: 'thoracic_ct', staging: 'generic',
});

export function AdminBoardsPanel({ overview, onChanged }: { overview: AdminOverview | null; onChanged: () => void }) {
  const { pushToast } = useToast();
  const boards = useBoardRegistry();
  const [editor, setEditor] = useState<{ original: BoardRecord | null; form: Form } | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<BoardRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const usage = new Map((overview?.boards ?? []).map((item) => [item.name, item]));
  const activeCount = boards.filter((board) => !board.archivedAt).length;

  // Every board call answers with the full ordered list, so the registry updates at once and the rest of the app follows on refresh.
  const run = async (action: () => Promise<{ boards: BoardRecord[] }>, done: () => void) => {
    setBusy(true);
    setMessage('');
    try {
      const { boards: next } = await action();
      setBoardRegistry(next);
      done();
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to update the boards.');
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!editor || busy) return;
    const { original, form } = editor;
    const name = form.name.trim();
    if (!BOARD_NAME_PATTERN.test(name)) {
      setMessage('Use 2 to 32 letters, numbers, spaces, ampersands or hyphens, starting and ending with a letter or number.');
      return;
    }
    const payload = { ...form, name, description: form.description.trim() };
    await run(
      () => original ? api.updateBoard(original.name, payload) : api.createBoard(payload),
      () => {
        setEditor(null);
        pushToast({
          title: original ? (original.name === name ? `${name} board saved` : `${original.name} renamed to ${name}`) : `${name} board created`,
          description: original ? 'Cases, sessions and clinician access moved with the name.' : 'Assign clinicians to it in Clinicians.',
          organBoard: name,
        });
      },
    );
  };

  const move = (index: number, step: -1 | 1) => {
    const names = boards.map((board) => board.name);
    [names[index], names[index + step]] = [names[index + step], names[index]];
    void run(() => api.reorderBoards(names), () => pushToast({ title: 'Board order saved', variant: 'info', durationMs: 2600 }));
  };

  const closeEditor = () => { if (!busy) { setEditor(null); setMessage(''); } };

  return (
    <div className="space-y-6">
      {message && !editor && !archiveTarget && <p role="alert" className={ERROR_CLASS}>{message}</p>}
      <section aria-label="Organ tumour boards" className={`${CARD} overflow-hidden`}>
        <div className="p-4 border-b border-hairline flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-ink">Organ Tumour Boards</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Add a board for any tumour site. Boards are archived, never deleted, so case history stays readable.
            </p>
          </div>
          <motion.button type="button" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy}
            onClick={() => { setMessage(''); setEditor({ original: null, form: emptyForm(boards.length) }); }}>
            <Plus className="h-4 w-4" aria-hidden="true" />Add Board
          </motion.button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead><tr className={TABLE_HEAD_ROW}>
              {['Board', 'Imaging preset', 'Staging', 'Use', 'Status', 'Actions'].map((label) => <th key={label} scope="col" className="py-2.5 px-3 whitespace-nowrap">{label}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-hairline text-xs">
              {boards.map((board, index) => {
                const token = getOrganBoardTheme(board.name);
                const used = usage.get(board.name);
                return (
                  <tr key={board.name} className="group hover:bg-slate-50/90 dark:hover:bg-slate-800/45 transition-colors">
                    <td className="py-3 px-3 align-top">
                      <span className="inline-flex items-center gap-2 font-medium text-ink"><span className={`h-2 w-2 rounded-xs shrink-0 ${token.swatchClass}`} aria-hidden="true" />{board.name}</span>
                      {board.description && <p className="mt-0.5 text-[11px] text-ink-muted max-w-xs truncate" title={board.description}>{board.description}</p>}
                    </td>
                    <td className="py-3 px-3 align-top">{DICOM_PRESET_LABELS[board.dicomPreset]}</td>
                    <td className="py-3 px-3 align-top">{board.staging === 'ajcc8-lung' ? 'AJCC 8th lung' : 'Generic TNM'}</td>
                    <td className="py-3 px-3 align-top font-mono tabular-nums">
                      {used ? `${used.clinicians} clinicians · ${used.openCases} open cases` : '—'}
                    </td>
                    <td className={`py-3 px-3 align-top ${board.archivedAt ? 'text-ink-muted' : 'text-emerald-700 dark:text-emerald-400 font-medium'}`}>{board.archivedAt ? 'Archived' : 'Active'}</td>
                    <td className="py-3 px-3 align-top text-right">
                      <div className="flex justify-end gap-1">
                        <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy || index === 0}
                          title="Move Up" aria-label={`Move ${board.name} up`} onClick={() => move(index, -1)}><ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                        <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy || index === boards.length - 1}
                          title="Move Down" aria-label={`Move ${board.name} down`} onClick={() => move(index, 1)}><ArrowDown className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                        <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy}
                          title="Edit Board" aria-label={`Edit ${board.name} board`} onClick={() => {
                            setMessage('');
                            setEditor({ original: board, form: { name: board.name, description: board.description, hue: board.hue, dicomPreset: board.dicomPreset, staging: board.staging } });
                          }}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                        {board.archivedAt ? (
                          <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy}
                            title="Restore Board" aria-label={`Restore ${board.name} board`} onClick={() => void run(() => api.restoreBoard(board.name), () => pushToast({ title: `${board.name} board restored`, description: 'It can take new cases and sessions again.', organBoard: board.name }))}>
                            <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                        ) : (
                          <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy || activeCount <= 1}
                            title={activeCount <= 1 ? 'At least one board must stay active' : 'Archive Board'} aria-label={`Archive ${board.name} board`}
                            onClick={() => { setMessage(''); setArchiveTarget(board); }}>
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <SpringModal open={Boolean(editor)} onClose={closeEditor} labelledBy="board-editor-title" maxWidthClass="max-w-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <div>
            <h2 id="board-editor-title" className="font-display text-base font-semibold text-ink">{editor?.original ? `Edit ${editor.original.name} Board` : 'Add Board'}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Name, colour, imaging preset and staging profile.</p>
          </div>
          <button type="button" className={MODAL_CLOSE_BUTTON} aria-label="Close board dialog" disabled={busy} onClick={closeEditor}><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        {editor && (
          <form className="p-6 space-y-4" onSubmit={(event) => void save(event)}>
            {message && <p role="alert" className={ERROR_CLASS}>{message}</p>}
            <div>
              <label htmlFor="board-name" className={FORM_LABEL}>Board name *</label>
              <input id="board-name" className={FORM_CONTROL} required maxLength={32} placeholder="e.g. Head and Neck" value={editor.form.name}
                onChange={(event) => setEditor({ ...editor, form: { ...editor.form, name: event.target.value } })} />
              {editor.original && editor.form.name.trim() !== editor.original.name && (
                <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">Renaming updates every case, session and clinician on this board. The audit text keeps the old name.</p>
              )}
            </div>
            <div>
              <label htmlFor="board-description" className={FORM_LABEL}>Description</label>
              <input id="board-description" className={FORM_CONTROL} maxLength={255} placeholder="Sites and tumour types this board covers" value={editor.form.description}
                onChange={(event) => setEditor({ ...editor, form: { ...editor.form, description: event.target.value } })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="board-hue" className={FORM_LABEL}>Colour</label>
                <div className="flex items-center gap-2.5">
                  <span className={`h-2.5 w-2.5 rounded-xs shrink-0 ${BOARD_HUE_PALETTE[editor.form.hue].swatchClass}`} aria-hidden="true" />
                  <select id="board-hue" className={FORM_CONTROL} value={editor.form.hue}
                    onChange={(event) => setEditor({ ...editor, form: { ...editor.form, hue: event.target.value as BoardRecord['hue'] } })}>
                    {BOARD_HUES.map((hue) => <option key={hue} value={hue}>{HUE_LABELS[hue]}</option>)}
                  </select>
                </div>
                <p className="mt-1 text-[11px] text-ink-muted">Five colours are available, so they repeat after five boards. The name always appears beside the colour.</p>
              </div>
              <div>
                <label htmlFor="board-preset" className={FORM_LABEL}>Imaging preset</label>
                <select id="board-preset" className={FORM_CONTROL} value={editor.form.dicomPreset}
                  onChange={(event) => setEditor({ ...editor, form: { ...editor.form, dicomPreset: event.target.value as BoardRecord['dicomPreset'] } })}>
                  {Object.entries(DICOM_PRESET_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <p className="mt-1 text-[11px] text-ink-muted">Sets the simulated study and window presets in the DICOM viewer.</p>
              </div>
            </div>
            <div>
              <label htmlFor="board-staging" className={FORM_LABEL}>Staging profile</label>
              <select id="board-staging" className={FORM_CONTROL} value={editor.form.staging}
                onChange={(event) => setEditor({ ...editor, form: { ...editor.form, staging: event.target.value as BoardRecord['staging'] } })}>
                {Object.entries(STAGING_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div className="flex items-center justify-end gap-2.5">
              <button type="button" className={SECONDARY_BUTTON} disabled={busy} onClick={closeEditor}>Cancel</button>
              <button type="submit" className={PRIMARY_BUTTON} disabled={busy || !editor.form.name.trim()}>{busy ? 'Saving...' : editor.original ? 'Save Board' : 'Create Board'}</button>
            </div>
          </form>
        )}
      </SpringModal>

      <SpringModal open={Boolean(archiveTarget)} onClose={() => { if (!busy) setArchiveTarget(null); }} labelledBy="board-archive-title" maxWidthClass="max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <h2 id="board-archive-title" className="font-display text-base font-semibold text-ink">Archive {archiveTarget?.name} Board</h2>
          <button type="button" className={MODAL_CLOSE_BUTTON} aria-label="Close archive dialog" disabled={busy} onClick={() => setArchiveTarget(null)}><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        <div className="p-6 space-y-4">
          {message && <p role="alert" className={ERROR_CLASS}>{message}</p>}
          <p className="text-xs leading-relaxed text-ink-muted">
            The board stays readable with all its cases, sessions and audit history, but it can no longer receive new cases,
            sessions or clinician assignments. Restoring it reverses this. Nothing is deleted.
          </p>
          <div className="flex items-center justify-end gap-2.5">
            <button type="button" className={SECONDARY_BUTTON} disabled={busy} onClick={() => setArchiveTarget(null)}>Cancel</button>
            <button type="button" className={PRIMARY_BUTTON} disabled={busy} onClick={() => {
              if (!archiveTarget) return;
              const target = archiveTarget;
              void run(() => api.archiveBoard(target.name), () => {
                setArchiveTarget(null);
                pushToast({ title: `${target.name} board archived`, description: 'Existing cases stay readable.', variant: 'info', organBoard: target.name });
              });
            }}>{busy ? 'Archiving...' : 'Archive Board'}</button>
          </div>
        </div>
      </SpringModal>
    </div>
  );
}
