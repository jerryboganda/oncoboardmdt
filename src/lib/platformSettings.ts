import type { PlatformSettings } from '../types';

// Shared by the server (default when nothing is saved) and the browser (value until /api/meta answers).
export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  institutionName: 'Regional Comprehensive Cancer Center',
  slaTargetHours: 72,
  urgentSlaHours: 36,
  defaultMeetingMinutes: 60,
  announcement: { text: '', level: 'info', active: false },
};

let current: PlatformSettings = DEFAULT_PLATFORM_SETTINGS;
const listeners = new Set<() => void>();

export function setPlatformSettings(next: PlatformSettings): void {
  current = next;
  listeners.forEach((listener) => listener());
}

export const getPlatformSettings = (): PlatformSettings => current;
export const subscribePlatformSettings = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
