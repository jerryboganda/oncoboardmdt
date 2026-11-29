import { motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, X } from 'lucide-react';
import { api, setAuthToken } from '../services/api';
import { FORM_CONTROL, FORM_LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../lib/access';
import type { Clinician, OrganBoard, SpecialtyRole } from '../types';
import { SlidingHighlight, SpringModal } from './MotionPrimitives';
import { useToast } from './ToastProvider';

interface ClinicianAuthModalProps {
  open: boolean;
  onClose: () => void;
  clinicians: Clinician[];
  activeClinician: Clinician | null;
  demoMode: boolean;
  registrationOpen: boolean;
  onAuthenticated: (clinician: Clinician, token: string) => void;
  onSignedOut: () => void;
}

const SPECIALTIES: SpecialtyRole[] = [
  'Medical Oncology',
  'Surgical Oncology',
  'Radiation Oncology',
  'Diagnostic Radiology',
  'Molecular Pathology',
  'MDT Coordinator',
];

export function ClinicianAuthModal({
  open,
  onClose,
  clinicians,
  activeClinician,
  demoMode,
  registrationOpen,
  onAuthenticated,
  onSignedOut,
}: ClinicianAuthModalProps) {
  const { pushToast } = useToast();
  const [mode, setMode] = useState<'switch' | 'login' | 'register' | 'account' | 'admin'>('switch');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [managed, setManaged] = useState<Clinician[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState<{ name: string; password: string } | null>(null);
  const [fullName, setFullName] = useState('');
  const [specialty, setSpecialty] = useState<SpecialtyRole>('Medical Oncology');
  const [title, setTitle] = useState('Attending Oncologist');
  const [registrationCode, setRegistrationCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQuickSwitch = async (clinicianId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.startDemoSession(clinicianId);
      setAuthToken(res.token);
      onAuthenticated(res.clinician, res.token);
      pushToast({
        title: `Active specialist: ${res.clinician.fullName}`,
        description: `Acting as ${res.clinician.specialty} for votes, annotations, and audit attribution.`,
        variant: 'info',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch clinician role.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.login(email, password);
      setAuthToken(res.token);
      onAuthenticated(res.clinician, res.token);
      pushToast({
        title: `Signed in as ${res.clinician.fullName}`,
        description: res.clinician.specialty,
        variant: 'success',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.register({ fullName, email, password, specialty, title, registrationCode });
      setAuthToken(res.token);
      onAuthenticated(res.clinician, res.token);
      pushToast({
        title: `Clinician account created`,
        description: `${res.clinician.fullName} (${res.clinician.specialty}) is now active.`,
        variant: 'success',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      pushToast({
        title: 'Password changed',
        description: 'Your other signed-in sessions have been ended.',
        variant: 'success',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password change failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await api.logout();
    } catch {
      // The server session expires on its own; the local sign-out below still applies.
    }
    setAuthToken(null);
    setCurrentPassword('');
    setNewPassword('');
    setPassword('');
    setError(null);
    setMode('login');
    setLoading(false);
    onSignedOut();
    pushToast({
      title: 'Signed out',
      description: 'Clinical data is no longer loaded in this browser tab.',
      variant: 'info',
    });
  };

  const canManageAccount = Boolean(activeClinician) && !demoMode;
  const [editing, setEditing] = useState<Clinician | null>(null);
  const canAdminister = Boolean(activeClinician?.isAccessAdmin);
  const saveAccess = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setBusyId(editing.id);
    setError(null);
    try {
      const { clinician } = await api.updateAccess(editing.id, {
        specialty: editing.specialty, approved: editing.accessApproved, chair: editing.isChair, boards: editing.boards,
      });
      setManaged((items) => items.map((item) => item.id === clinician.id ? clinician : item));
      setEditing(null);
      pushToast({ title: 'Clinician access saved' });
      if (clinician.id === activeClinician?.id) onSignedOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save clinician access.');
    } finally {
      setBusyId(null);
    }
  };
  const tabs = (
    [
      ['account', 'My Account'],
      ['switch', 'Switch MDT Specialist'],
      ['login', 'Password Sign-In'],
      ['register', 'Register Clinician'],
      ['admin', 'Clinicians'],
    ] as const
  ).filter(([id]) =>
    id === 'account'
      ? canManageAccount
      : id === 'switch'
        ? demoMode
        : id === 'register'
          ? registrationOpen
          : id === 'admin'
            ? canAdminister
            : true,
  );
  const view = tabs.some(([id]) => id === mode) ? mode : canAdminister ? 'admin' : canManageAccount ? 'account' : 'login';

  // Access administrators see every account, including deactivated ones, so they can reactivate them.
  useEffect(() => {
    if (!open || view !== 'admin') return;
    let active = true;
    api
      .getClinicians()
      .then((res) => {
        if (active) setManaged(res.clinicians);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load clinicians.');
      });
    return () => {
      active = false;
    };
  }, [open, view]);

  const handleResetPassword = async (c: Clinician) => {
    setBusyId(c.id);
    setError(null);
    setTempPassword(null);
    try {
      const { temporaryPassword } = await api.resetClinicianPassword(c.id);
      setTempPassword({ name: c.fullName, password: temporaryPassword });
      pushToast({
        title: `Password reset for ${c.fullName}`,
        description: 'Their sessions were ended. Share the temporary password securely.',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (c: Clinician) => {
    setBusyId(c.id);
    setError(null);
    try {
      const { clinician } = await (c.disabledAt ? api.reactivateClinician(c.id) : api.deactivateClinician(c.id));
      setManaged((prev) => prev.map((x) => (x.id === clinician.id ? clinician : x)));
      pushToast({
        title: `${clinician.fullName} ${clinician.disabledAt ? 'deactivated' : 'reactivated'}`,
        description: clinician.disabledAt
          ? 'They can no longer sign in and their sessions were ended.'
          : 'They can sign in again.',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update this account.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SpringModal open={open} onClose={onClose} labelledBy="auth-modal-title" maxWidthClass="max-w-xl">
      <div className="overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
          <div>
            <h2
              id="auth-modal-title"
              className="font-display text-sm font-semibold text-ink"
            >
              Clinician Identity &amp; Specialty Access
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All clinical actions, votes, and consensus sign-offs are attributed in the audit trail.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close clinician access modal"
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {tabs.length > 1 && (
          <div className="flex items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-slate-900 overflow-x-auto">
            {tabs.map(([id, label]) => {
              const active = view === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMode(id);
                    setError(null);
                  }}
                  className={`relative flex-1 shrink-0 whitespace-nowrap py-1.5 px-3 rounded text-xs font-medium transition-colors ${
                    active
                      ? 'text-ink'
                      : 'text-ink-muted hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <SlidingHighlight
                      layoutId="auth-mode-tab"
                      className="bg-white dark:bg-slate-800 shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {view === 'switch' && (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {clinicians
                .filter((c) => !c.disabledAt)
                .map((c) => {
                const isCurrent = activeClinician?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickSwitch(c.id)}
                    className={`w-full p-3 rounded-md border text-left transition-colors flex items-center justify-between gap-2 ${
                      isCurrent
                        ? 'border-blue-600 dark:border-sky-400 bg-blue-50/50 dark:bg-sky-500/10'
                        : 'border-hairline hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-ink">
                        {c.fullName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {c.specialty} · {c.title}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-blue-700 dark:text-sky-400 shrink-0">
                      {isCurrent ? 'Active' : 'Assume Role'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {view === 'admin' && (
            <div className="space-y-3">
              {tempPassword && (
                <div role="status" className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
                  <p>
                    Temporary password for {tempPassword.name}:{' '}
                    <span className="font-mono font-semibold select-all">{tempPassword.password}</span>
                  </p>
                  <p>Shown once. Share it securely; they should change it after signing in.</p>
                </div>
              )}
              {editing && (
                <form onSubmit={saveAccess} className="rounded-lg bg-panel border border-hairline p-5 space-y-4">
                  <h3 className="font-display text-sm font-semibold text-ink">{editing.fullName}</h3>
                  <div>
                    <label htmlFor="verified-specialty" className={FORM_LABEL}>Verified Specialty</label>
                    <select id="verified-specialty" className={FORM_CONTROL} value={editing.specialty}
                      onChange={(event) => setEditing({ ...editing, specialty: event.target.value as SpecialtyRole, isChair: false })}>
                      {SPECIALTIES.map((specialty) => <option key={specialty}>{specialty}</option>)}
                    </select>
                  </div>
                  <label className={FORM_LABEL}><input type="checkbox" checked={editing.accessApproved}
                    onChange={(event) => setEditing({ ...editing, accessApproved: event.target.checked, isChair: false })} /> Approve clinical access</label>
                  {editing.accessApproved && (
                    <fieldset>
                      <legend className={FORM_LABEL}>Organ Boards</legend>
                      {(['Thoracic', 'Neuro', 'Breast', 'GI', 'Heme'] as OrganBoard[]).map((board) => (
                        <label key={board} className={FORM_LABEL}>
                          <input type="checkbox" checked={editing.boards.includes(board)} onChange={(event) => setEditing({
                            ...editing, boards: event.target.checked ? [...editing.boards, board] : editing.boards.filter((item) => item !== board),
                          })} /> {board}
                        </label>
                      ))}
                      {editing.specialty !== 'MDT Coordinator' && <label className={FORM_LABEL}><input type="checkbox" checked={editing.isChair}
                        onChange={(event) => setEditing({ ...editing, isChair: event.target.checked })} /> Eligible to chair a meeting</label>}
                    </fieldset>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <motion.button type="submit" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busyId === editing.id}>Save Access</motion.button>
                    <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON} onClick={() => setEditing(null)}>Cancel</motion.button>
                  </div>
                </form>
              )}
              <ul className="max-h-72 overflow-y-auto divide-y divide-hairline">
                {managed.map((c) => (
                  <li key={c.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink truncate">{c.fullName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {c.specialty} · <span className="font-mono">{c.email}</span> · {c.accessApproved ? c.boards.join(', ') : 'Pending access'}
                        {c.disabledAt && (
                          <span className="text-rose-700 dark:text-rose-400 font-semibold"> · Deactivated</span>
                        )}
                      </p>
                    </div>
                    <motion.button type="button" whileTap={{ scale: 0.97 }} className={SECONDARY_BUTTON}
                      onClick={() => setEditing(c)}>Edit Access<span className="sr-only">{` for ${c.fullName}`}</span></motion.button>
                    {c.id !== activeClinician?.id && !c.isAccessAdmin && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => handleResetPassword(c)}
                          className="inline-flex items-center px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
                        >
                          Reset Password
                        </button>
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => handleToggleActive(c)}
                          className="inline-flex items-center px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
                        >
                          {c.disabledAt ? 'Reactivate' : 'Deactivate'}
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {view === 'account' && activeClinician && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-ink">{activeClinician.fullName}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeClinician.specialty} · {activeClinician.title}
                </p>
              </div>
              <form onSubmit={handleChangePassword} className="space-y-3 border-t border-hairline pt-4">
                <div>
                  <label htmlFor="acct-current-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Current Password
                  </label>
                  <input
                    id="acct-current-pass"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="acct-new-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    New Password (min 8 characters)
                  </label>
                  <input
                    id="acct-new-pass"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-50"
                >
                  {loading ? 'Saving...' : 'Change Password'}
                </button>
              </form>
              <div className="border-t border-hairline pt-4">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleSignOut}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}

          {view === 'login' && (
            <form onSubmit={handleLogin} className="space-y-3">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Institutional Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@hospital.org"
                  className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                />
              </div>
              <div>
                <label htmlFor="login-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Password
                </label>
                <input
                  id="login-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold"
              >
                {loading ? 'Verifying...' : 'Sign In'}
              </button>
            </form>
          )}

          {view === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name &amp; Credentials
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Jordan Patel, MD"
                  className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-specialty" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    MDT Specialty
                  </label>
                  <select
                    id="reg-specialty"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value as SpecialtyRole)}
                    className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  >
                    {SPECIALTIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Clinical Title
                  </label>
                  <input
                    id="reg-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Institutional Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                />
              </div>
              <div>
                <label htmlFor="reg-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Password (min 8 characters)
                </label>
                <input
                  id="reg-pass"
                  type="password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                />
              </div>
              {!demoMode && (
                <div>
                  <label htmlFor="reg-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Registration Code *
                  </label>
                  <input
                    id="reg-code"
                    type="password"
                    required
                    autoComplete="off"
                    value={registrationCode}
                    onChange={(e) => setRegistrationCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-md text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink"
                  />
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Your MDT administrator issues this code.</p>
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold"
              >
                {loading ? 'Creating Account...' : 'Create Clinician Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </SpringModal>
  );
}
