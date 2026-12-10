import type { BoardRecord, OrganBoard } from '../types';

// The server loads boards from the database; the browser loads them from /api/meta.
// One module serves both, so access rules, staging and colours read the same list on each side.
export const DEFAULT_BOARDS: BoardRecord[] = [
  { name: 'Thoracic', description: 'Lung, pleura and mediastinum', hue: 'sky', dicomPreset: 'thoracic_ct', staging: 'ajcc8-lung', sortOrder: 10, archivedAt: null, createdAt: '2026-11-20T09:00:00.000Z' },
  { name: 'Neuro', description: 'Brain and central nervous system', hue: 'violet', dicomPreset: 'neuro_mri', staging: 'generic', sortOrder: 20, archivedAt: null, createdAt: '2026-11-20T09:00:00.000Z' },
  { name: 'Breast', description: 'Breast cancer', hue: 'pink', dicomPreset: 'breast_mri', staging: 'generic', sortOrder: 30, archivedAt: null, createdAt: '2026-11-20T09:00:00.000Z' },
  { name: 'GI', description: 'Gastrointestinal and hepatobiliary', hue: 'amber', dicomPreset: 'gi_liver_ct', staging: 'generic', sortOrder: 40, archivedAt: null, createdAt: '2026-11-20T09:00:00.000Z' },
  { name: 'Heme', description: 'Lymphoma and haematological malignancy', hue: 'emerald', dicomPreset: 'heme_pet_ct', staging: 'generic', sortOrder: 50, archivedAt: null, createdAt: '2026-11-20T09:00:00.000Z' },
];

export const RESERVED_BOARD_NAMES = ['all', 'multi-organ', 'unassigned'];
export const BOARD_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 &-]{0,30}[A-Za-z0-9]$/;

let boards: BoardRecord[] = DEFAULT_BOARDS;
const listeners = new Set<() => void>();

export function setBoardRegistry(next: BoardRecord[]): void {
  boards = [...next].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  listeners.forEach((listener) => listener());
}

export const getBoardRegistry = (): BoardRecord[] => boards;
export const subscribeBoardRegistry = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Every board ever created, archived or not: existing cases and memberships stay valid. */
export const allBoardNames = (): OrganBoard[] => boards.map((board) => board.name);
/** Boards that can receive new cases, meetings and memberships. */
export const activeBoardNames = (): OrganBoard[] => boards.filter((board) => !board.archivedAt).map((board) => board.name);
export const getBoardRecord = (name: string): BoardRecord | undefined => boards.find((board) => board.name === name);
export const isKnownBoard = (name: unknown): name is OrganBoard => typeof name === 'string' && boards.some((board) => board.name === name);
export const isActiveBoard = (name: unknown): name is OrganBoard => typeof name === 'string' && boards.some((board) => board.name === name && !board.archivedAt);
export const usesLungStaging = (name: string): boolean => getBoardRecord(name)?.staging === 'ajcc8-lung';
