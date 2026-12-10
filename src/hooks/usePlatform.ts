import { useSyncExternalStore } from 'react';
import { getBoardRegistry, subscribeBoardRegistry } from '../lib/boardRegistry';
import { getPlatformSettings, subscribePlatformSettings } from '../lib/platformSettings';

// Boards and settings are loaded once by App from /api/meta; components read them here and re-render when they change.
export const useBoardRegistry = () => useSyncExternalStore(subscribeBoardRegistry, getBoardRegistry, getBoardRegistry);
export const usePlatformSettings = () => useSyncExternalStore(subscribePlatformSettings, getPlatformSettings, getPlatformSettings);
