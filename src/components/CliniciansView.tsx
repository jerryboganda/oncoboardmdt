import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Copy, Download, KeyRound, ListChecks, LockOpen, Plus, ShieldMinus, ShieldUser, Trash2, UserCheck, UserMinus, UserX, X } from 'lucide-react';
import { useBoardRegistry } from '../hooks/usePlatform';
import { FORM_CONTROL, FORM_LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../lib/access';
import { isActiveBoard } from '../lib/boardRegistry';
import { csvCell, downloadCsv } from '../lib/download';
import { api } from '../services/api';
import type { Clinician, DeletedClinician, ManagedClinician, OrganBoard, SpecialtyRole } from '../types';
import { SPECIALTIES } from './ClinicianAuthModal';
import { SpringModal } from './MotionPrimitives';
import { useToast } from './ToastProvider';

const ERROR_CLASS = 'p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300';
const ROW_ICON_BUTTON = 'p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors disabled:opacity-50';
const DELETE_ICON_BUTTON = 'p-1.5 rounded text-rose-700 dark:text-rose-400 hover:text-rose-600 dark:hover:text-rose-300 transition-colors disabled:opacity-50';
type Editor = {
  fullName: string;
  email: string;
  title: string;
  specialty: SpecialtyRole;
  boards: OrganBoard[];
  approved: boolean;
  chair: boolean;
};
const emptyEditor = (board?: OrganBoard): Editor => ({
  fullName: '', email: '', title: '', specialty: 'Medical Oncology', boards: board ? [board] : [], approved: true, chair: false,
});

export function CliniciansView({ actor, onChanged }: { actor: Clinician; onChanged: () => void }) {
  const { pushToast } = useToast();
  const registry = useBoardRegistry();
  // Filters list every board, archived ones included; assignment lists only boards that can still take members.
  const filterBoards = actor.isAccessAdmin ? registry.map((record) => record.name) : actor.boards;
  const permittedBoards = (actor.isAccessAdmin ? registry.map((record) => record.name) : actor.boards).filter((item) => isActiveBoard(item));
  const specialties = SPECIALTIES.filter((item) => actor.isAccessAdmin || item !== 'MDT Coordinator');
  const [directory, setDirectory] = useState<ManagedClinician[]>([]);
  const [board, setBoard] = useState<OrganBoard | 'All' | 'Unassigned'>('All');
  const [status, setStatus] = useState('All');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ target: ManagedClinician | null; form: Editor } | null>(null);
  const [password, setPassword] = useState<{ email: string; value: string } | null>(null);
  const [removal, setRemoval] = useState<{ target: ManagedClinician; board: OrganBoard } | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'reset' | 'deactivate'; target: ManagedClinician } | null>(null);

  const [deletion, setDeletion] = useState<ManagedClinician | null>(null);
  const [bulk, setBulk] = useState<{ ids: string[]; board: OrganBoard } | null>(null);
  const [deleted, setDeleted] = useState<DeletedClinician[] | null>(null);

  useEffect(() => {
    let active = true;
    api.getManagedClinicians().then(({ clinicians }) => {
      if (active) setDirectory(clinicians);
    }).catch((error: Error) => {
      if (active) setMessage(error.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [actor.id]);

  const updateForm = (patch: Partial<Editor>) => {
    setEdit((current) => current ? { ...current, form: { ...current.form, ...patch } } : null);
  };

  const setBoardMembership = (item: OrganBoard, checked: boolean) => {
    if (!edit) return;
    const boards = checked ? [...edit.form.boards, item] : edit.form.boards.filter((value) => value !== item);
    updateForm({ boards, ...(boards.length ? {} : { approved: false, chair: false }) });
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
      onChanged();
      const { clinicians } = await api.getManagedClinicians();
      setDirectory(clinicians);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to update the clinician directory.');
      // A batch can fail part-way, so the list is reloaded to show what did change.
      void api.getManagedClinicians().then(({ clinicians }) => setDirectory(clinicians)).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!edit) return;
    const { target, form } = edit;
    await run(async () => {
      if (target) {
        if (actor.isAccessAdmin && (form.fullName !== target.fullName || form.email !== target.email || form.title !== target.title)) {
          await api.updateClinicianProfile(target.id, { fullName: form.fullName, title: form.title, email: form.email });
        }
        await api.updateAccess(target.id, { specialty: form.specialty, approved: form.approved, chair: form.chair, boards: form.boards });
        pushToast({ title: 'Clinician access saved' });
      } else {
        const { clinician, temporaryPassword } = await api.createClinician({
          fullName: form.fullName, email: form.email, title: form.title, specialty: form.specialty, boards: form.boards, chair: form.chair,
        });
        setPassword({ email: clinician.email, value: temporaryPassword });
        pushToast({ title: 'Clinician account created' });
      }
      setEdit(null);
    });
  };

  const accountStatus = (item: Clinician) => item.disabledAt ? 'Deactivated' : item.accessApproved ? 'Active' : 'Pending';
  const pending = directory.filter((item) => !item.accessApproved && !item.disabledAt && !item.isAccessAdmin && item.management === 'full');

  const exportCsv = () => {
    const lines = [['Name', 'Email', 'Specialty', 'Title', 'Boards', 'Status', 'Master administrator'].map(csvCell).join(',')];
    for (const item of visible) {
      lines.push([item.fullName, item.email, item.specialty, item.title, item.boards.join('; '), accountStatus(item), item.isAccessAdmin ? 'Yes' : 'No'].map(csvCell).join(','));
    }
    downloadCsv(`oncoboard-clinicians-${new Date().toISOString().slice(0, 10)}.csv`, lines.join('\n'));
    pushToast({ title: 'Clinician list exported', description: `${visible.length} accounts saved to CSV.` });
  };

  const openDeleted = () => {
    setMessage('');
    api.getDeletedClinicians().then(({ clinicians }) => setDeleted(clinicians))
      .catch((error: Error) => setMessage(error.message));
  };
  const visible = directory.filter((item) =>
    (board === 'All' || (board === 'Unassigned' ? !item.boards.length : item.boards.includes(board)))
      && (status === 'All' || status === accountStatus(item)));
  const close = () => {
    if (busy) return;
    setEdit(null); setPassword(null); setRemoval(null); setDeletion(null); setBulk(null); setDeleted(null); setMessage('');
  };

  const confirmAction = () => {
    if (!confirm) return;
    const { kind, target } = confirm;
    setConfirm(null);
    void run(async () => {
      if (kind === 'reset') {
        const { temporaryPassword } = await api.resetClinicianPassword(target.id);
        setPassword({ email: target.email, value: temporaryPassword });
        pushToast({ title: 'Temporary password issued' });
      } else {
        await api.deactivateClinician(target.id);
        pushToast({ title: 'Clinician deactivated' });
      }
    });
  };

  const copyPassword = async () => {
    if (!password) return;
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(password.value);
      pushToast({ title: 'Password copied', description: 'The temporary password is on your clipboard.' });
    } catch {
      pushToast({ title: 'Copy not available', description: 'Select the password shown and copy it manually.', variant: 'warning' });
    }
  };

  const modalTitle = edit ? edit.target ? 'Edit Clinician Access' : 'Create Clinician'
    : removal ? 'Remove Board Access' : deletion ? 'Delete Clinician' : bulk ? 'Approve Pending Clinicians'
      : deleted ? 'Deleted Accounts' : 'Temporary Password';

  return (
    <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-6">
      {message && !edit && !removal && !password && !deletion && !bulk && !deleted && <p role="alert" className={ERROR_CLASS}>{message}</p>}
      <section aria-label="Clinician roster" className="rounded-lg bg-panel border border-hairline overflow-hidden">
        <div className="p-4 border-b border-hairline flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="clinicians-board" className={FORM_LABEL}>Board</label>
              <select id="clinicians-board" className={FORM_CONTROL} value={board} onChange={(event) => setBoard(event.target.value as typeof board)}>
                <option value="All">All Boards</option>
                {actor.isAccessAdmin && <option value="Unassigned">Unassigned</option>}
                {filterBoards.map((item) => <option key={item}>{item}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="clinicians-status" className={FORM_LABEL}>Status</label>
              <select id="clinicians-status" className={FORM_CONTROL} value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="All">All Statuses</option>
                {['Pending', 'Active', 'Deactivated'].map((item) => <option key={item}>{item}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pending.length > 0 && <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} disabled={busy} onClick={() => {
              setMessage('');
              setBulk({ ids: pending.map((item) => item.id), board: permittedBoards[0] ?? '' });
            }}><ListChecks className="h-3.5 w-3.5" aria-hidden="true" />Approve Pending ({pending.length})</motion.button>}
            {actor.isAccessAdmin && <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} disabled={busy} onClick={openDeleted}>
              <UserX className="h-3.5 w-3.5" aria-hidden="true" />Deleted Accounts</motion.button>}
            <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} disabled={!visible.length} onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />Export CSV</motion.button>
            <motion.button data-tour="clinicians-create" type="button" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy} onClick={() => {
              setMessage('');
              setEdit({ target: null, form: emptyEditor(board !== 'All' && board !== 'Unassigned' && isActiveBoard(board) ? board : permittedBoards.length === 1 ? permittedBoards[0] : undefined) });
            }}><Plus className="h-4 w-4" aria-hidden="true" />Create Clinician</motion.button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead><tr className="border-b border-hairline bg-slate-50/70 dark:bg-slate-900/50 text-xs font-medium text-slate-500 dark:text-slate-400">
              <th scope="col" className="py-2.5 px-3 whitespace-nowrap">Clinician</th>
              {['Specialty', 'Boards', 'Status'].map((label) => (
                <th key={label} scope="col" className="hidden md:table-cell py-2.5 px-3 whitespace-nowrap">{label}</th>
              ))}
              <th scope="col" className="py-2.5 px-3 whitespace-nowrap text-right">Actions</th>
            </tr></thead>
            <tbody className="divide-y divide-hairline text-xs">
              {loading ? Array.from({ length: 4 }, (_, index) => <tr key={index} aria-hidden="true"><td colSpan={5} className="py-3 px-3"><div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" /></td></tr>)
                : visible.map((item, index) => (
                  <motion.tr key={item.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, delay: Math.min(index * 0.025, 0.15) }}
                    className="group hover:bg-slate-50/90 dark:hover:bg-slate-800/45 transition-colors">
                    <td className="py-3 px-3 align-top wrap-anywhere">
                      <p className="font-medium text-ink">{item.fullName}</p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">{item.email}</p>
                      <div className="mt-1 space-y-1 text-[11px] text-ink-muted md:hidden">
                        <p>{item.specialty}{item.isAccessAdmin && ' · Master Administrator'}</p>
                        <p>{item.boards.join(', ') || 'Unassigned'}</p>
                        <p className="text-ink">{accountStatus(item)}{item.mustChangePassword && !item.disabledAt && ' · Password change required'}{item.locked && ' · Sign-in locked'}</p>
                      </div>
                    </td>
                    <td className="hidden md:table-cell py-3 px-3 align-top">{item.specialty}{item.isAccessAdmin && <p className="mt-0.5 text-[11px] text-ink-muted">Master Administrator</p>}</td>
                    <td className="hidden md:table-cell py-3 px-3 align-top">{item.boards.join(', ') || 'Unassigned'}</td>
                    <td className="hidden md:table-cell py-3 px-3 align-top">{accountStatus(item)}{item.mustChangePassword && !item.disabledAt && <p className="mt-0.5 text-[11px] text-ink-muted">Password change required</p>}{item.locked && <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400 font-medium">Sign-in locked</p>}</td>
                    <td className="py-3 px-3 align-top text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        {item.management === 'full' && <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy}
                          title="Edit Access" aria-label={`Edit access for ${item.fullName}`} onClick={() => {
                            setMessage('');
                            setEdit({ target: item, form: { ...item, approved: item.accessApproved, chair: item.isChair } });
                          }}>
                            <ShieldUser className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>}
                        {item.management === 'membership' && <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy}
                          title="Remove Board Access" aria-label={`Remove board access for ${item.fullName}`} onClick={() => {
                            setMessage('');
                            setRemoval({ target: item, board: item.boards.includes(board as OrganBoard) ? board as OrganBoard : item.boards[0] });
                          }}>
                            <ShieldMinus className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>}
                        {item.management === 'full' && item.locked && <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy}
                          title="Unlock Sign-in" aria-label={`Unlock sign-in for ${item.fullName}`} onClick={() => void run(async () => {
                            await api.unlockClinician(item.id);
                            pushToast({ title: 'Sign-in unlocked', description: `${item.fullName} can sign in again.` });
                          })}><LockOpen className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>}
                        {item.management === 'full' && item.id !== actor.id && <>
                          <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy}
                            title="Reset Password" aria-label={`Reset password for ${item.fullName}`}
                            onClick={() => setConfirm({ kind: 'reset', target: item })}>
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                          <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy}
                            title={item.disabledAt ? 'Reactivate' : 'Deactivate'}
                            aria-label={`${item.disabledAt ? 'Reactivate' : 'Deactivate'} ${item.fullName}`} onClick={() => {
                              if (!item.disabledAt) { setConfirm({ kind: 'deactivate', target: item }); return; }
                              void run(async () => {
                                await api.reactivateClinician(item.id);
                                pushToast({ title: 'Clinician reactivated' });
                              });
                            }}>
                            {item.disabledAt ? <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              : <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />}
                          </motion.button>
                          {actor.isAccessAdmin && !item.isAccessAdmin && <motion.button type="button" whileTap={{ scale: 0.96 }}
                            className={DELETE_ICON_BUTTON} disabled={busy} title="Delete Clinician"
                            aria-label={`Delete clinician ${item.fullName}`} onClick={() => {
                              setMessage('');
                              setDeletion(item);
                            }}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>}
                        </>}
                        {item.management === 'none' && <span className="text-ink-muted">View only</span>}
                      </div>
                    </td>
                  </motion.tr>
                ))}
            </tbody>
          </table>
        </div>
        {!loading && !visible.length && <p className="py-12 px-6 text-center text-sm font-medium text-ink">No clinicians match these filters.</p>}
      </section>

      <SpringModal open={Boolean(edit || password || removal || deletion || bulk || deleted)} onClose={close} labelledBy="clinician-editor-title" maxWidthClass="max-w-2xl" dismissible={!password}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <h2 id="clinician-editor-title" className="font-display text-base font-semibold">{modalTitle}</h2>
          <motion.button type="button" whileTap={{ scale: 0.96 }} className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            aria-label="Close clinician dialog" disabled={busy} onClick={close}><X className="h-5 w-5" aria-hidden="true" /></motion.button>
        </div>
        {edit && <form className="p-6 space-y-4" onSubmit={save}>
          {message && <p role="alert" className={ERROR_CLASS}>{message}</p>}
          {edit.target && !actor.isAccessAdmin ? <p className="text-sm text-ink">{edit.target.fullName}</p> :
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label htmlFor="clinician-name" className={FORM_LABEL}>Full Name *</label><input id="clinician-name" className={FORM_CONTROL} maxLength={160} required value={edit.form.fullName} onChange={(event) => updateForm({ fullName: event.target.value })} /></div>
              <div><label htmlFor="clinician-email" className={FORM_LABEL}>Sign-in Email *</label><input id="clinician-email" type="email" className={FORM_CONTROL} maxLength={190} required value={edit.form.email} onChange={(event) => updateForm({ email: event.target.value })} /></div>
              <div><label htmlFor="clinician-title" className={FORM_LABEL}>Clinical Title</label><input id="clinician-title" className={FORM_CONTROL} maxLength={160} value={edit.form.title} onChange={(event) => updateForm({ title: event.target.value })} /></div>
            </div>}
          <div><label htmlFor="clinician-specialty" className={FORM_LABEL}>Verified Specialty *</label>
            <select id="clinician-specialty" className={FORM_CONTROL} value={edit.form.specialty} onChange={(event) => updateForm({ specialty: event.target.value as SpecialtyRole, chair: false })}>
              {specialties.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          {!actor.isAccessAdmin && !edit.target ? <div>
            <label htmlFor="clinician-assigned-board" className={FORM_LABEL}>Organ Board *</label>
            <select id="clinician-assigned-board" className={FORM_CONTROL} required value={edit.form.boards[0] ?? ''} onChange={(event) => updateForm({ boards: event.target.value ? [event.target.value as OrganBoard] : [] })}>
              <option value="">Choose a board</option>
              {permittedBoards.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div> : <fieldset className="space-y-2">
            <legend className={FORM_LABEL}>Organ Boards</legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[...new Set([...permittedBoards, ...edit.form.boards])].map((item) => <label key={item} className={FORM_LABEL}>
                <input type="checkbox" checked={edit.form.boards.includes(item)} onChange={(event) => setBoardMembership(item, event.target.checked)} /> {item}
              </label>)}
            </div>
          </fieldset>}
          {edit.target && <label className={FORM_LABEL}>
            <input type="checkbox" checked={edit.form.approved} disabled={!edit.form.boards.length}
              onChange={(event) => updateForm({ approved: event.target.checked, chair: event.target.checked && edit.form.chair })} /> Approve clinical access
          </label>}
          {(!edit.target || edit.form.approved) && edit.form.specialty !== 'MDT Coordinator' && <label className={FORM_LABEL}>
            <input type="checkbox" checked={edit.form.chair} onChange={(event) => updateForm({ chair: event.target.checked })} /> Eligible to chair a meeting
          </label>}
          <motion.button type="submit" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy || (!edit.target && !edit.form.boards.length)}>
            {busy ? 'Saving...' : edit.target ? 'Save Access' : 'Create Clinician'}
          </motion.button>
        </form>}
        {password && <div className="p-6 space-y-4">
          <p className="text-sm text-ink">{password.email}</p>
          <p className="text-xs text-ink-muted">Share this password securely. The clinician must replace it before using the app. This password is shown once.</p>
          <p className="font-mono text-sm text-ink select-all break-all" aria-label="Temporary password">{password.value}</p>
          <div className="flex items-center gap-2.5">
            <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} onClick={() => void copyPassword()}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />Copy Password
            </motion.button>
            <motion.button type="button" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy} onClick={close}>Done</motion.button>
          </div>
        </div>}
        {deletion && <form className="p-6 space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (busy) return;
          void run(async () => {
            await api.deleteClinician(deletion.id);
            setDirectory((current) => current.filter((item) => item.id !== deletion.id));
            setDeletion(null);
            pushToast({ title: 'Clinician deleted' });
          });
        }}>
          {message && <p role="alert" className={ERROR_CLASS}>{message}</p>}
          <p className="text-sm text-ink">{deletion.fullName} ({deletion.email})</p>
          <p className="text-xs leading-relaxed text-ink-muted">
            This permanently removes the account from the directory and ends active sessions. Clinical records and audit history are retained.
          </p>
          <div className="flex items-center justify-end gap-2.5">
            <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} disabled={busy} onClick={close}>Cancel</motion.button>
            <motion.button type="submit" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy}>
              {busy ? 'Deleting...' : 'Delete Clinician'}
            </motion.button>
          </div>
        </form>}
        {bulk && <form className="p-6 space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (busy || !bulk.board) return;
          const targets = pending.filter((item) => bulk.ids.includes(item.id));
          void run(async () => {
            // Each clinician keeps their verified specialty and gets the chosen board; an existing board list is kept.
            for (const item of targets) {
              await api.updateAccess(item.id, {
                specialty: item.specialty, approved: true, chair: false,
                boards: [...new Set([...item.boards.filter((value) => isActiveBoard(value)), bulk.board])],
              });
            }
            setBulk(null);
            pushToast({ title: 'Clinicians approved', description: `${targets.length} accounts can now open ${bulk.board}.` });
          });
        }}>
          {message && <p role="alert" className={ERROR_CLASS}>{message}</p>}
          <p className="text-xs leading-relaxed text-ink-muted">
            Tick the clinicians to approve and choose the board they join. Their self-declared specialty is accepted as verified. Edit an account afterwards to change it.
          </p>
          <div><label htmlFor="bulk-board" className={FORM_LABEL}>Organ Board *</label>
            <select id="bulk-board" className={FORM_CONTROL} required value={bulk.board} onChange={(event) => setBulk({ ...bulk, board: event.target.value })}>
              {permittedBoards.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <ul className="divide-y divide-hairline border border-hairline rounded-md max-h-64 overflow-y-auto">
            {pending.map((item) => <li key={item.id}>
              <label className="flex items-center gap-2.5 px-3 py-2 text-xs text-ink">
                <input type="checkbox" checked={bulk.ids.includes(item.id)}
                  onChange={(event) => setBulk({ ...bulk, ids: event.target.checked ? [...bulk.ids, item.id] : bulk.ids.filter((value) => value !== item.id) })} />
                <span className="min-w-0"><span className="block font-medium truncate">{item.fullName}</span>
                  <span className="block text-[11px] text-ink-muted truncate">{item.specialty} · {item.email}</span></span>
              </label>
            </li>)}
          </ul>
          <div className="flex items-center justify-end gap-2.5">
            <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} disabled={busy} onClick={close}>Cancel</motion.button>
            <motion.button type="submit" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy || !bulk.ids.length || !bulk.board}>
              {busy ? 'Approving...' : `Approve ${bulk.ids.length}`}
            </motion.button>
          </div>
        </form>}
        {deleted && <div className="p-6 space-y-4">
          <p className="text-xs leading-relaxed text-ink-muted">Deleted accounts cannot sign in. Their clinical records and audit history are retained.</p>
          {deleted.length === 0 ? <p className="py-6 text-center text-sm font-medium text-ink">No deleted accounts.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-left border-collapse">
              <thead><tr className="border-b border-hairline bg-slate-50/70 dark:bg-slate-900/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                {['Clinician', 'Specialty', 'Deleted'].map((label) => <th key={label} scope="col" className="py-2.5 px-3 whitespace-nowrap">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-hairline text-xs">
                {deleted.map((item) => <tr key={item.id}>
                  <td className="py-2.5 px-3"><p className="font-medium text-ink">{item.fullName}</p><p className="mt-0.5 text-[11px] text-ink-muted">{item.boards.join(', ') || 'No boards'}</p></td>
                  <td className="py-2.5 px-3">{item.specialty}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{new Date(item.deletedAt).toLocaleDateString()}</td>
                </tr>)}
              </tbody>
            </table></div>
          )}
          <div className="flex justify-end"><motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} onClick={close}>Close</motion.button></div>
        </div>}
        {removal && <form className="p-6 space-y-4" onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await api.removeClinicianBoard(removal.target.id, removal.board);
            setRemoval(null);
            pushToast({ title: 'Board access removed' });
          });
        }}>
          {message && <p role="alert" className={ERROR_CLASS}>{message}</p>}
          <p className="text-sm text-ink">{removal.target.fullName}</p>
          <div><label htmlFor="remove-board" className={FORM_LABEL}>Organ Board</label>
            <select id="remove-board" className={FORM_CONTROL} value={removal.board} onChange={(event) => setRemoval({ ...removal, board: event.target.value as OrganBoard })}>
              {removal.target.boards.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <motion.button type="submit" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy}>{busy ? 'Removing...' : 'Remove Access'}</motion.button>
        </form>}
      </SpringModal>

      <SpringModal open={confirm !== null} onClose={() => { if (!busy) setConfirm(null); }} labelledBy="clinician-confirm-title" maxWidthClass="max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <h2 id="clinician-confirm-title" className="font-display text-base font-semibold text-ink">
            {confirm?.kind === 'reset' ? 'Reset Password' : 'Deactivate Clinician'}
          </h2>
          <button type="button" onClick={() => setConfirm(null)} aria-label="Close confirmation dialog"
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            {confirm?.kind === 'reset'
              ? `A temporary password will replace the current password for ${confirm.target.fullName}. It is shown once.`
              : `${confirm?.target.fullName} will not be able to sign in until the account is reactivated.`}
          </p>
          <div className="flex items-center justify-end gap-2.5">
            <button type="button" className={SECONDARY_BUTTON} onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className={PRIMARY_BUTTON} onClick={confirmAction}>
              {confirm?.kind === 'reset' ? 'Reset Password' : 'Deactivate'}
            </button>
          </div>
        </div>
      </SpringModal>
    </div>
  );
}
