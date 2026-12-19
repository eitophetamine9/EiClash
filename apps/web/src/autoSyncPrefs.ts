export interface AutoSyncPrefs {
  /** Automatically sync heroes, troops, spells, equipment & trophies via Supercell's official API on open & tab focus. */
  autoApiSync: boolean;
  /** Opt-in: automatically mark elapsed upgrade timers complete when their countdown reaches zero (supports 1-click Undo). */
  autoAdvanceFinished: boolean;
  /** Apply recurring daily Helper Hut assignments (Builder's Apprentice / Lab Assistant) to live countdowns. */
  helperSpeedupTimers: boolean;
}

export const AUTO_SYNC_PREFS_KEY = 'eiclash:autosync:v1';

export const DEFAULT_AUTO_SYNC_PREFS: AutoSyncPrefs = {
  autoApiSync: true,
  autoAdvanceFinished: false,
  helperSpeedupTimers: true,
};

export function loadAutoSyncPrefs(storage?: Pick<Storage, 'getItem'>): AutoSyncPrefs {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return { ...DEFAULT_AUTO_SYNC_PREFS };
  try {
    const raw = store.getItem(AUTO_SYNC_PREFS_KEY);
    if (!raw) return { ...DEFAULT_AUTO_SYNC_PREFS };
    const parsed = JSON.parse(raw) as Partial<AutoSyncPrefs>;
    return {
      autoApiSync:
        typeof parsed.autoApiSync === 'boolean'
          ? parsed.autoApiSync
          : DEFAULT_AUTO_SYNC_PREFS.autoApiSync,
      autoAdvanceFinished:
        typeof parsed.autoAdvanceFinished === 'boolean'
          ? parsed.autoAdvanceFinished
          : DEFAULT_AUTO_SYNC_PREFS.autoAdvanceFinished,
      helperSpeedupTimers:
        typeof parsed.helperSpeedupTimers === 'boolean'
          ? parsed.helperSpeedupTimers
          : DEFAULT_AUTO_SYNC_PREFS.helperSpeedupTimers,
    };
  } catch {
    return { ...DEFAULT_AUTO_SYNC_PREFS };
  }
}

export function saveAutoSyncPrefs(
  prefs: AutoSyncPrefs,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(AUTO_SYNC_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota / privacy mode failures
  }
}
