import { useState, type FormEvent } from 'react';
import { LogOut, X } from 'lucide-react';
import { api, setAuthToken } from '../services/api';
import type { Clinician, SpecialtyRole } from '../types';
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

export const SPECIALTIES: SpecialtyRole[] = [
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
  const [mode, setMode] = useState<'switch' | 'login' | 'register' | 'account' | 'recover'>('switch');
  const [ownerCode, setOwnerCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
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
      setPassword('');
      if (res.clinician.mustChangePassword) { setMode('account'); return; }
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

  const handleRecover = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.recoverOwner(email, password, ownerCode);
      setAuthToken(res.token);
      onAuthenticated(res.clinician, res.token);
      setPassword('');
      setOwnerCode('');
      pushToast({ title: 'Administrator password reset', description: `Signed in as ${res.clinician.fullName}.`, variant: 'success' });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery failed.');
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
      if (activeClinician?.mustChangePassword) {
        setAuthToken(null);
        setMode('login');
        onSignedOut();
        pushToast({ title: 'Password changed', description: 'Sign in with your new password.' });
        return;
      }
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

  const restricted = Boolean(activeClinician?.mustChangePassword);
  const canManageAccount = Boolean(activeClinician) && (!demoMode || restricted);
  const tabs = (
    [['account', 'My Account'], ['switch', 'Switch MDT Specialist'], ['login', 'Password Sign-In'], ['register', 'Register Clinician']] as const
  ).filter(([id]) => restricted ? id === 'account' : id === 'account' ? canManageAccount
    : id === 'switch' ? demoMode : id === 'register' ? registrationOpen : true);
  const view = mode === 'recover' && !activeClinician ? 'recover'
    : tabs.some(([id]) => id === mode) ? mode : canManageAccount ? 'account' : 'login';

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
          <div role="tablist" aria-label="Account access" className="flex items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-slate-900 overflow-x-auto">
            {tabs.map(([id, label]) => {
              const active = view === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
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

          {view === 'account' && activeClinician && (
            <div className="space-y-4">
              {restricted && <p className="text-xs text-ink-muted">Replace your temporary password, then sign in with your new password.</p>}
              <div>
                <p className="text-xs font-semibold text-ink">{activeClinician.fullName}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeClinician.specialty} · {activeClinician.title}
                </p>
              </div>
              <form data-tour="account-password" onSubmit={handleChangePassword} className="space-y-3 border-t border-hairline pt-4">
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
              {!demoMode && (
                <button
                  type="button"
                  onClick={() => { setMode('recover'); setError(null); }}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 font-medium transition-colors"
                >
                  Recover Administrator Access
                </button>
              )}
            </form>
          )}

          {view === 'recover' && (
            <form onSubmit={handleRecover} className="space-y-3">
              <p className="text-xs text-ink-muted">
                For the platform owner only. Enter the administrator email, a new password and the owner recovery code held in the hosting settings.
              </p>
              <div>
                <label htmlFor="rec-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Administrator Email</label>
                <input id="rec-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink" />
              </div>
              <div>
                <label htmlFor="rec-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">New Password (min 8 characters)</label>
                <input id="rec-pass" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink" />
              </div>
              <div>
                <label htmlFor="rec-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Owner Recovery Code *</label>
                <input id="rec-code" type="password" required autoComplete="off" value={ownerCode} onChange={(e) => setOwnerCode(e.target.value)} className="w-full px-3 py-2 rounded-md text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink" />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-50"
              >
                {loading ? 'Resetting...' : 'Reset Password'}
              </button>
              <button type="button" onClick={() => { setMode('login'); setError(null); }} className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 font-medium transition-colors">
                Back to Sign-In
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
