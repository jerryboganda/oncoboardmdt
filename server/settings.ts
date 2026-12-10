import crypto from 'node:crypto';
import { hashPassword, verifyPassword } from './auth';
import { db } from './db';
import { DEFAULT_PLATFORM_SETTINGS } from '../src/lib/platformSettings';
import type { PlatformSettings, RegistrationState } from '../src/types';

const DEFAULT_SETTINGS = DEFAULT_PLATFORM_SETTINGS;

interface RegistrationRecord { open: boolean; codeHash: string | null; rotatedAt: string | null }
const DEFAULT_REGISTRATION: RegistrationRecord = { open: true, codeHash: null, rotatedAt: null };

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const row = await db.queryOne<{ setting_value: string }>('SELECT setting_value FROM platform_settings WHERE setting_key = ?', [key]);
  if (!row) return fallback;
  try { return { ...fallback, ...JSON.parse(String(row.setting_value)) }; } catch { return fallback; }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  const text = JSON.stringify(value);
  const now = new Date().toISOString();
  await db.transaction(async () => {
    const exists = await db.queryOne('SELECT setting_key FROM platform_settings WHERE setting_key = ?' + db.forUpdate(), [key]);
    if (exists) await db.execute('UPDATE platform_settings SET setting_value = ?, updated_at = ? WHERE setting_key = ?', [text, now, key]);
    else await db.execute('INSERT INTO platform_settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)', [key, text, now]);
  });
}

export const getSettings = (): Promise<PlatformSettings> => readJson('general', DEFAULT_SETTINGS);

/** Returns an error sentence, or the validated settings to store. */
export function validateSettings(input: Record<string, unknown>, current: PlatformSettings): string | PlatformSettings {
  const next: PlatformSettings = { ...current, announcement: { ...current.announcement } };
  const whole = (value: unknown, min: number, max: number) => Number.isInteger(value) && Number(value) >= min && Number(value) <= max;
  if ('institutionName' in input) {
    const name = String(input.institutionName ?? '').trim();
    if (name.length < 2 || name.length > 160) return 'Enter an institution name of 2 to 160 characters.';
    next.institutionName = name;
  }
  if ('slaTargetHours' in input) {
    if (!whole(input.slaTargetHours, 1, 720)) return 'The standard turnaround target must be a whole number of hours from 1 to 720.';
    next.slaTargetHours = Number(input.slaTargetHours);
  }
  if ('urgentSlaHours' in input) {
    if (!whole(input.urgentSlaHours, 1, 720)) return 'The urgent turnaround target must be a whole number of hours from 1 to 720.';
    next.urgentSlaHours = Number(input.urgentSlaHours);
  }
  if ('defaultMeetingMinutes' in input) {
    if (!whole(input.defaultMeetingMinutes, 15, 240)) return 'The default meeting length must be a whole number of minutes from 15 to 240.';
    next.defaultMeetingMinutes = Number(input.defaultMeetingMinutes);
  }
  if (next.urgentSlaHours > next.slaTargetHours) return 'The urgent target cannot be longer than the standard target.';
  if ('announcement' in input) {
    const raw = input.announcement as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return 'Provide the announcement text, level and state.';
    const text = String(raw.text ?? '').trim();
    if (text.length > 400) return 'The announcement must be 400 characters or fewer.';
    if (!['info', 'warning'].includes(String(raw.level)) || typeof raw.active !== 'boolean') return 'Choose an announcement level and state.';
    if (raw.active && !text) return 'Enter the announcement text before publishing it.';
    next.announcement = { text, level: raw.level as 'info' | 'warning', active: raw.active };
  }
  return next;
}

export async function saveSettings(settings: PlatformSettings, previous: PlatformSettings): Promise<void> {
  await writeJson('general', settings);
  // Existing accounts show the institution name too, so a rename applies to all of them at once.
  if (settings.institutionName !== previous.institutionName) {
    await db.execute('UPDATE clinicians SET institution = ? WHERE deleted_at IS NULL', [settings.institutionName]);
  }
}

const getRegistrationRecord = (): Promise<RegistrationRecord> => readJson('registration', DEFAULT_REGISTRATION);

export async function getRegistrationState(envCode: string, demoMode: boolean): Promise<RegistrationState> {
  const record = await getRegistrationRecord();
  return {
    open: record.open,
    codeSource: record.codeHash ? 'app' : envCode ? 'environment' : 'none',
    rotatedAt: record.rotatedAt,
    demoMode,
  };
}

/** Self-registration needs the switch on and either a code or demo mode. Owner enrolment is separate. */
export async function selfRegistrationAllowed(envCode: string, demoMode: boolean): Promise<boolean> {
  const state = await getRegistrationState(envCode, demoMode);
  return state.open && (demoMode || state.codeSource !== 'none');
}

export async function registrationCodeMatches(given: string, envCode: string): Promise<boolean> {
  const record = await getRegistrationRecord();
  if (record.codeHash) return verifyPassword(given, record.codeHash);
  const a = Buffer.from(given);
  const b = Buffer.from(envCode);
  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function setRegistrationOpen(open: boolean): Promise<void> {
  await writeJson('registration', { ...(await getRegistrationRecord()), open });
}

/** Issues a fresh code. Only its hash is stored, so the plain value can be shown once and never read back. */
export async function rotateRegistrationCode(): Promise<string> {
  const code = crypto.randomBytes(9).toString('base64url');
  await writeJson('registration', { ...(await getRegistrationRecord()), codeHash: hashPassword(code), rotatedAt: new Date().toISOString() });
  return code;
}

export async function clearRegistrationCode(): Promise<void> {
  await writeJson('registration', { ...(await getRegistrationRecord()), codeHash: null, rotatedAt: null });
}
