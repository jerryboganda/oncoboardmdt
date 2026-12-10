import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Copy, KeyRound } from 'lucide-react';
import { FORM_LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/access';
import { api } from '../../services/api';
import type { RegistrationState } from '../../types';
import type { ActiveNavSection } from '../Sidebar';
import { SpringModal } from '../MotionPrimitives';
import { useToast } from '../ToastProvider';
import { CARD, ERROR_CLASS, formatWhen } from './adminShared';

const CODE_SOURCE_TEXT: Record<RegistrationState['codeSource'], string> = {
  app: 'An access code set here is required. Only its hash is stored.',
  environment: 'The code from the hosting environment is required. Set a code here to replace it.',
  none: 'No access code is set, so nobody can register until one is created.',
};

export function AdminRegistrationPanel({ pending, onChanged, onOpenSection }: {
  pending: number;
  onChanged: () => void;
  onOpenSection: (section: ActiveNavSection) => void;
}) {
  const { pushToast } = useToast();
  const [registration, setRegistration] = useState<RegistrationState | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [issuedCode, setIssuedCode] = useState('');

  useEffect(() => {
    let active = true;
    api.getAdminSettings().then((res) => { if (active) setRegistration(res.registration); })
      .catch((error: Error) => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);

  const run = async (action: () => Promise<RegistrationState | void>, done: () => void) => {
    setBusy(true);
    setMessage('');
    try {
      const next = await action();
      if (next) setRegistration(next);
      done();
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to update registration.');
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(issuedCode);
      pushToast({ title: 'Code copied', description: 'The registration code is on your clipboard.' });
    } catch {
      pushToast({ title: 'Copy not available', description: 'Select the code shown and copy it manually.', variant: 'warning' });
    }
  };

  return (
    <div className="space-y-6">
      {message && <p role="alert" className={ERROR_CLASS}>{message}</p>}

      <section aria-label="Self-registration" className={`${CARD} p-5 space-y-4`}>
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-ink">Self-Registration</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              New clinicians register with an access code, then wait for you to approve a specialty and a board.
            </p>
          </div>
          {registration && (
            <p className={`text-xs ${registration.open ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-ink-muted'}`}>
              {registration.open ? 'Registration is open' : 'Registration is closed'}
            </p>
          )}
        </div>
        {registration ? (
          <>
            <div className="flex flex-wrap items-center gap-2.5">
              <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} disabled={busy}
                onClick={() => void run(async () => (await api.setRegistrationOpen(!registration.open)).registration, () => pushToast({
                  title: registration.open ? 'Registration closed' : 'Registration opened',
                  description: registration.open ? 'New sign-ups are blocked.' : 'Clinicians with the access code can register.',
                  variant: 'info',
                }))}>
                {registration.open ? 'Close Registration' : 'Open Registration'}
              </motion.button>
              {registration.demoMode && <p className="text-[11px] text-amber-700 dark:text-amber-400">Demo mode is on, so registration also works without a code.</p>}
            </div>
            <div className="pt-4 border-t border-hairline space-y-3">
              <p className={FORM_LABEL}>Access code</p>
              <p className="text-xs text-ink-muted">{CODE_SOURCE_TEXT[registration.codeSource]}</p>
              {registration.rotatedAt && <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">Last changed {formatWhen(registration.rotatedAt)}</p>}
              <div className="flex flex-wrap items-center gap-2.5">
                <motion.button type="button" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy}
                  onClick={() => void run(async () => {
                    const { code, registration: next } = await api.rotateRegistrationCode();
                    setIssuedCode(code);
                    return next;
                  }, () => pushToast({ title: 'Registration code created', description: 'It is shown once. Share it securely.' }))}>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />{registration.codeSource === 'app' ? 'Generate New Code' : 'Create Access Code'}
                </motion.button>
                {registration.codeSource === 'app' && (
                  <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} disabled={busy}
                    onClick={() => void run(async () => (await api.removeRegistrationCode()).registration, () => pushToast({
                      title: 'Stored code removed', description: 'The hosting environment code, if any, applies again.', variant: 'info',
                    }))}>
                    Remove Stored Code
                  </motion.button>
                )}
              </div>
              <p className="text-[11px] text-ink-muted">Creating a new code stops the old one working at once. Accounts that already registered are not affected.</p>
            </div>
          </>
        ) : !message && <div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" aria-busy="true" />}
      </section>

      <section aria-label="Approval queue" className={`${CARD} p-5 space-y-3`}>
        <h2 className="font-display text-sm font-semibold text-ink">Approval Queue</h2>
        <p className="text-xs text-ink-muted">
          {pending > 0
            ? `${pending} ${pending === 1 ? 'clinician is' : 'clinicians are'} waiting. Choose a verified specialty and a board for each, or approve them together.`
            : 'No clinician is waiting for approval.'}
        </p>
        <button type="button" className={SECONDARY_BUTTON} onClick={() => onOpenSection('clinicians')}>
          {pending > 0 ? 'Review Pending Clinicians' : 'Open Clinicians'}
        </button>
      </section>

      <SpringModal open={Boolean(issuedCode)} onClose={() => undefined} labelledBy="registration-code-title" maxWidthClass="max-w-md" dismissible={false}>
        <div className="px-6 py-4 border-b border-hairline">
          <h2 id="registration-code-title" className="font-display text-base font-semibold text-ink">Registration Access Code</h2>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-xs text-ink-muted">Share this code securely with the clinicians who should register. It is shown once and cannot be read again.</p>
          <p className="font-mono text-sm text-ink select-all break-all" aria-label="Registration access code">{issuedCode}</p>
          <div className="flex items-center gap-2.5">
            <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} onClick={() => void copyCode()}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />Copy Code
            </motion.button>
            <motion.button type="button" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} onClick={() => setIssuedCode('')}>Done</motion.button>
          </div>
        </div>
      </SpringModal>
    </div>
  );
}
