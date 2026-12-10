// Class recipes shared by the Administration screens; each one is copied from DESIGN_SYSTEM.md §3.4, §8.5 or §8.7.
export const ERROR_CLASS = 'p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300';
export const SUCCESS_CLASS = 'p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300';
export const ROW_ICON_BUTTON = 'p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors disabled:opacity-50';
export const CARD = 'rounded-lg bg-panel border border-hairline';
export const TABLE_HEAD_ROW = 'border-b border-hairline bg-slate-50/70 dark:bg-slate-900/50 text-xs font-medium text-slate-500 dark:text-slate-400';
export const MODAL_CLOSE_BUTTON = 'p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors';

export const DICOM_PRESET_LABELS = {
  thoracic_ct: 'Chest CT (lung window)',
  neuro_mri: 'Brain MRI',
  breast_mri: 'Breast MRI',
  gi_liver_ct: 'Abdominal CT (liver)',
  heme_pet_ct: 'Whole-body PET-CT',
} as const;

export const STAGING_LABELS = {
  generic: 'Generic TNM (stage group entered by hand)',
  'ajcc8-lung': 'AJCC 8th edition lung (stage group derived)',
} as const;

export const HUE_LABELS = { sky: 'Sky', violet: 'Violet', pink: 'Pink', amber: 'Amber', emerald: 'Emerald' } as const;

export const formatWhen = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
