import { describe, expect, it } from 'vitest';
import { getSyncWebhookUrl } from '../src/api';
import {
  AUTO_SYNC_PREFS_KEY,
  DEFAULT_AUTO_SYNC_PREFS,
  loadAutoSyncPrefs,
  saveAutoSyncPrefs,
} from '../src/autoSyncPrefs';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('Auto-Sync preferences & webhook URL helper', () => {
  it('returns sensible defaults when storage is empty or malformed', () => {
    const store = createMemoryStorage();
    expect(loadAutoSyncPrefs(store)).toEqual(DEFAULT_AUTO_SYNC_PREFS);

    store.setItem(AUTO_SYNC_PREFS_KEY, '{not-valid-json');
    expect(loadAutoSyncPrefs(store)).toEqual(DEFAULT_AUTO_SYNC_PREFS);
  });

  it('persists and reloads user auto-sync preferences cleanly', () => {
    const store = createMemoryStorage();
    saveAutoSyncPrefs(
      {
        autoApiSync: false,
        autoAdvanceFinished: true,
        helperSpeedupTimers: false,
      },
      store,
    );

    expect(loadAutoSyncPrefs(store)).toEqual({
      autoApiSync: false,
      autoAdvanceFinished: true,
      helperSpeedupTimers: false,
    });
  });

  it('builds a properly encoded personal Auto-Sync webhook URL', () => {
    expect(getSyncWebhookUrl('abc_123-XYZ', 'https://eiclash-web.onrender.com/')).toBe(
      'https://eiclash-web.onrender.com/api/sync/webhook/abc_123-XYZ',
    );
  });
});
