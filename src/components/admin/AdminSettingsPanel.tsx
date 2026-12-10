import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { FORM_CONTROL, FORM_LABEL, PRIMARY_BUTTON } from '../../lib/access';
import { setPlatformSettings } from '../../lib/platformSettings';
import { api } from '../../services/api';
import type { PlatformSettings } from '../../types';
import { useToast } from '../ToastProvider';
import { CARD, ERROR_CLASS } from './adminShared';

export function AdminSettingsPanel({ onChanged }: { onChanged: () => void }) {
  const { pushToast } = useToast();
  const [form, setForm] = useState<PlatformSettings | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.getAdminSettings().then((res) => { if (active) setForm(res.settings); })
      .catch((error: Error) => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const { settings } = await api.updateSettings({
        institutionName: form.institutionName.trim(),
        slaTargetHours: Number(form.slaTargetHours),
        urgentSlaHours: Number(form.urgentSlaHours),
        defaultMeetingMinutes: Number(form.defaultMeetingMinutes),
        announcement: { ...form.announcement, text: form.announcement.text.trim() },
      });
      setForm(settings);
      setPlatformSettings(settings);
      onChanged();
      pushToast({ title: 'Platform settings saved', description: 'Analytics targets, the announcement and defaults now apply to everyone.' });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save the settings.');
    } finally {
      setBusy(false);
    }
  };

  if (!form) {
    return message ? <p role="alert" className={ERROR_CLASS}>{message}</p>
      : <div className={`${CARD} p-5 animate-pulse`} aria-busy="true"><div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded" /></div>;
  }
  const number = (key: 'slaTargetHours' | 'urgentSlaHours' | 'defaultMeetingMinutes', value: string) =>
    setForm({ ...form, [key]: value === '' ? 0 : Number(value) });

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-6">
      {message && <p role="alert" className={ERROR_CLASS}>{message}</p>}

      <section aria-label="Institution" className={`${CARD} p-5 space-y-4`}>
        <div>
          <h2 className="font-display text-sm font-semibold text-ink">Institution</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Shown in the sidebar and recorded on new accounts.</p>
        </div>
        <div className="max-w-xl">
          <label htmlFor="settings-institution" className={FORM_LABEL}>Institution name *</label>
          <input id="settings-institution" className={FORM_CONTROL} required minLength={2} maxLength={160} value={form.institutionName}
            onChange={(event) => setForm({ ...form, institutionName: event.target.value })} />
        </div>
      </section>

      <section aria-label="Turnaround and scheduling" className={`${CARD} p-5 space-y-4`}>
        <div>
          <h2 className="font-display text-sm font-semibold text-ink">Turnaround and Scheduling</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Targets used by Clinical Analytics and the default session length in Board Schedule.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-3xl">
          <div>
            <label htmlFor="settings-sla" className={FORM_LABEL}>Standard SLA (hours) *</label>
            <input id="settings-sla" type="number" inputMode="numeric" min={1} max={720} required className={`${FORM_CONTROL} font-mono tabular-nums`}
              value={form.slaTargetHours || ''} onChange={(event) => number('slaTargetHours', event.target.value)} />
          </div>
          <div>
            <label htmlFor="settings-urgent-sla" className={FORM_LABEL}>Urgent SLA (hours) *</label>
            <input id="settings-urgent-sla" type="number" inputMode="numeric" min={1} max={720} required className={`${FORM_CONTROL} font-mono tabular-nums`}
              value={form.urgentSlaHours || ''} onChange={(event) => number('urgentSlaHours', event.target.value)} />
          </div>
          <div>
            <label htmlFor="settings-meeting" className={FORM_LABEL}>Default session (minutes) *</label>
            <input id="settings-meeting" type="number" inputMode="numeric" min={15} max={240} required className={`${FORM_CONTROL} font-mono tabular-nums`}
              value={form.defaultMeetingMinutes || ''} onChange={(event) => number('defaultMeetingMinutes', event.target.value)} />
          </div>
        </div>
        <p className="text-[11px] text-ink-muted">The urgent target cannot be longer than the standard target.</p>
      </section>

      <section aria-label="Announcement" className={`${CARD} p-5 space-y-4`}>
        <div>
          <h2 className="font-display text-sm font-semibold text-ink">Announcement Banner</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">A short notice shown above every screen to every signed-in user, such as planned downtime.</p>
        </div>
        <label className={FORM_LABEL}>
          <input type="checkbox" checked={form.announcement.active} onChange={(event) => setForm({ ...form, announcement: { ...form.announcement, active: event.target.checked } })} /> Show the banner
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 max-w-3xl">
          <div className="sm:col-span-3">
            <label htmlFor="settings-announcement" className={FORM_LABEL}>Message {form.announcement.active && '*'}</label>
            <textarea id="settings-announcement" rows={2} maxLength={400} required={form.announcement.active} className={FORM_CONTROL} value={form.announcement.text}
              placeholder="e.g. The platform is offline for maintenance on Sunday from 02:00 to 03:00."
              onChange={(event) => setForm({ ...form, announcement: { ...form.announcement, text: event.target.value } })} />
            <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">{form.announcement.text.length}/400</p>
          </div>
          <div>
            <label htmlFor="settings-announcement-level" className={FORM_LABEL}>Level</label>
            <select id="settings-announcement-level" className={FORM_CONTROL} value={form.announcement.level}
              onChange={(event) => setForm({ ...form, announcement: { ...form.announcement, level: event.target.value as PlatformSettings['announcement']['level'] } })}>
              <option value="info">Information</option>
              <option value="warning">Warning</option>
            </select>
          </div>
        </div>
      </section>

      <motion.button type="submit" whileTap={{ scale: 0.97 }} className={PRIMARY_BUTTON} disabled={busy}>
        {busy ? 'Saving...' : 'Save Settings'}
      </motion.button>
    </form>
  );
}
