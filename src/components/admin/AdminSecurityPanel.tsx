import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { LockOpen, LogOut, ShieldMinus, X } from 'lucide-react';
import { FORM_CONTROL, FORM_LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/access';
import { api } from '../../services/api';
import type { AdminSecurity, Clinician } from '../../types';
import { SpringModal } from '../MotionPrimitives';
import { useToast } from '../ToastProvider';
import { CARD, ERROR_CLASS, formatWhen, MODAL_CLOSE_BUTTON, ROW_ICON_BUTTON, TABLE_HEAD_ROW } from './adminShared';

type Confirm =
  | { kind: 'everyone' }
  | { kind: 'revoke-admin'; id: string; name: string }
  | { kind: 'grant-admin'; id: string; name: string };

export function AdminSecurityPanel({ actor, onChanged }: { actor: Clinician; onChanged: () => void }) {
  const { pushToast } = useToast();
  const [security, setSecurity] = useState<AdminSecurity | null>(null);
  const [directory, setDirectory] = useState<Clinician[]>([]);
  const [grantId, setGrantId] = useState('');
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const [next, people] = await Promise.all([api.getAdminSecurity(), api.getClinicians()]);
    setSecurity(next);
    setDirectory(people.clinicians);
  }, []);

  useEffect(() => {
    let active = true;
    load().catch((error: Error) => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [load]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
      await load();
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to complete the change.');
    } finally {
      setBusy(false);
    }
  };

  const candidates = directory.filter((item) => !item.isAccessAdmin && !item.disabledAt && item.id !== actor.id);
  const effectiveGrant = candidates.some((item) => item.id === grantId) ? grantId : candidates[0]?.id ?? '';

  const confirmAction = () => {
    if (!confirm) return;
    const current = confirm;
    setConfirm(null);
    void run(async () => {
      if (current.kind === 'everyone') {
        const { count } = await api.revokeSessions({ all: true });
        pushToast({ title: 'Everyone else signed out', description: `${count} ${count === 1 ? 'account' : 'accounts'} must sign in again.`, variant: 'warning' });
      } else {
        await api.setClinicianAdmin(current.id, current.kind === 'grant-admin');
        pushToast({
          title: current.kind === 'grant-admin' ? 'Administrator access granted' : 'Administrator access removed',
          description: current.kind === 'grant-admin' ? `${current.name} must sign in again to use it.` : `${current.name} is a regular clinician again.`,
        });
      }
    });
  };

  if (!security) {
    return message ? <p role="alert" className={ERROR_CLASS}>{message}</p>
      : <div className={`${CARD} p-5 animate-pulse`} aria-busy="true"><div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded" /></div>;
  }

  return (
    <div className="space-y-6">
      {message && <p role="alert" className={ERROR_CLASS}>{message}</p>}

      <section aria-label="Master administrators" className={`${CARD} overflow-hidden`}>
        <div className="p-4 border-b border-hairline">
          <h2 className="font-display text-sm font-semibold text-ink">Master Administrators</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Administrators control boards, access and settings. Keep at least two so one lost password never locks you out.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead><tr className={TABLE_HEAD_ROW}>
              {['Administrator', 'Granted by', 'Actions'].map((label) => <th key={label} scope="col" className="py-2.5 px-3 whitespace-nowrap">{label}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-hairline text-xs">
              {security.admins.map((admin) => (
                <tr key={admin.id}>
                  <td className="py-3 px-3"><p className="font-medium text-ink">{admin.fullName}{admin.id === actor.id && ' (you)'}</p><p className="mt-0.5 text-[11px] text-ink-muted">{admin.email}</p></td>
                  <td className="py-3 px-3">{admin.source === 'environment' ? 'Hosting environment' : 'Another administrator'}</td>
                  <td className="py-3 px-3 text-right">
                    {admin.source === 'app' && admin.id !== actor.id
                      ? <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy} title="Remove Administrator Access"
                        aria-label={`Remove administrator access from ${admin.fullName}`} onClick={() => setConfirm({ kind: 'revoke-admin', id: admin.id, name: admin.fullName })}>
                        <ShieldMinus className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                      : <span className="text-ink-muted">{admin.id === actor.id ? 'Current account' : 'Set in hosting'}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form className="p-4 border-t border-hairline flex flex-col sm:flex-row sm:items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          const target = candidates.find((item) => item.id === effectiveGrant);
          if (target) setConfirm({ kind: 'grant-admin', id: target.id, name: target.fullName });
        }}>
          <div className="sm:w-80">
            <label htmlFor="grant-admin" className={FORM_LABEL}>Grant administrator access to</label>
            <select id="grant-admin" className={FORM_CONTROL} value={effectiveGrant} onChange={(event) => setGrantId(event.target.value)} disabled={!candidates.length}>
              {candidates.length === 0 && <option value="">No other active account</option>}
              {candidates.map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.email}</option>)}
            </select>
          </div>
          <motion.button type="submit" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy || !effectiveGrant}>Grant Access</motion.button>
        </form>
      </section>

      <section aria-label="Locked accounts" className={`${CARD} overflow-hidden`}>
        <div className="p-4 border-b border-hairline">
          <h2 className="font-display text-sm font-semibold text-ink">Locked Accounts</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Accounts blocked after repeated wrong passwords. The lock also clears by itself after a few minutes.</p>
        </div>
        {security.locked.length === 0 ? <p className="py-8 px-5 text-xs text-ink-muted">No account is locked.</p> : (
          <ul className="divide-y divide-hairline">
            {security.locked.map((item) => (
              <li key={item.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0"><p className="text-xs font-medium text-ink">{item.fullName}</p><p className="text-[11px] text-ink-muted truncate">{item.email}</p></div>
                <motion.button type="button" whileTap={{ scale: 0.96 }} className={SECONDARY_BUTTON} disabled={busy} aria-label={`Unlock sign-in for ${item.fullName}`}
                  onClick={() => void run(async () => {
                    await api.unlockClinician(item.id);
                    pushToast({ title: 'Sign-in unlocked', description: `${item.fullName} can sign in again.` });
                  })}><LockOpen className="h-3.5 w-3.5" aria-hidden="true" />Unlock</motion.button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Active sign-ins" className={`${CARD} overflow-hidden`}>
        <div className="p-4 border-b border-hairline flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-ink">Active Sign-ins</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Signing someone out ends every session they have. They can sign in again with their password.</p>
          </div>
          <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} disabled={busy || security.sessions.every((item) => item.clinicianId === actor.id)}
            onClick={() => setConfirm({ kind: 'everyone' })}><LogOut className="h-3.5 w-3.5" aria-hidden="true" />Sign Everyone Else Out</motion.button>
        </div>
        {security.sessions.length === 0 ? <p className="py-8 px-5 text-xs text-ink-muted">No active sign-ins.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead><tr className={TABLE_HEAD_ROW}>
                {['Clinician', 'Specialty', 'Sessions', 'Last sign-in', 'Expires', 'Actions'].map((label) => <th key={label} scope="col" className="py-2.5 px-3 whitespace-nowrap">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-hairline text-xs">
                {security.sessions.map((item) => (
                  <tr key={item.clinicianId}>
                    <td className="py-3 px-3"><p className="font-medium text-ink">{item.fullName}{item.clinicianId === actor.id && ' (you)'}</p><p className="mt-0.5 text-[11px] text-ink-muted">{item.email}</p></td>
                    <td className="py-3 px-3">{item.specialty}</td>
                    <td className="py-3 px-3 font-mono tabular-nums">{item.sessions}</td>
                    <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">{formatWhen(item.lastSignIn)}</td>
                    <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">{formatWhen(item.expiresAt)}</td>
                    <td className="py-3 px-3 text-right">
                      {item.clinicianId === actor.id ? <span className="text-ink-muted">Current account</span> : (
                        <motion.button type="button" whileTap={{ scale: 0.96 }} className={ROW_ICON_BUTTON} disabled={busy} title="Sign Out" aria-label={`Sign out ${item.fullName}`}
                          onClick={() => void run(async () => {
                            await api.revokeSessions({ clinicianId: item.clinicianId });
                            pushToast({ title: 'Signed out', description: `${item.fullName} must sign in again.`, variant: 'warning' });
                          })}><LogOut className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <SpringModal open={confirm !== null} onClose={() => { if (!busy) setConfirm(null); }} labelledBy="security-confirm-title" maxWidthClass="max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <h2 id="security-confirm-title" className="font-display text-base font-semibold text-ink">
            {confirm?.kind === 'everyone' ? 'Sign Everyone Else Out' : confirm?.kind === 'grant-admin' ? 'Grant Administrator Access' : 'Remove Administrator Access'}
          </h2>
          <button type="button" className={MODAL_CLOSE_BUTTON} aria-label="Close confirmation dialog" onClick={() => setConfirm(null)}><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            {confirm?.kind === 'everyone' && 'Every other account loses its session and must sign in again. Your own session stays.'}
            {confirm?.kind === 'grant-admin' && `${confirm.name} will be able to manage boards, access, settings and security for the whole platform. They must sign in again to use it.`}
            {confirm?.kind === 'revoke-admin' && `${confirm.name} loses all administrator rights and is signed out. Their clinical access stays as it is.`}
          </p>
          <div className="flex items-center justify-end gap-2.5">
            <button type="button" className={SECONDARY_BUTTON} onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className={PRIMARY_BUTTON} onClick={confirmAction}>
              {confirm?.kind === 'everyone' ? 'Sign Everyone Out' : confirm?.kind === 'grant-admin' ? 'Grant Access' : 'Remove Access'}
            </button>
          </div>
        </div>
      </SpringModal>
    </div>
  );
}
