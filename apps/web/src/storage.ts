import type { DiscountSelection, Village } from '@eiclashtracker/core';

export const STORAGE_KEY = 'eiclashtracker:v1';

export interface LocalStoreState {
  schemaVersion: 1;
  activeVillageId: string | null;
  villages: Record<string, Village>;
  discounts: Record<string, DiscountSelection>;
}

export function emptyStore(): LocalStoreState {
  return {
    schemaVersion: 1,
    activeVillageId: null,
    villages: {},
    discounts: {},
  };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function loadStore(storage: StorageLike | null = defaultStorage()): {
  state: LocalStoreState;
  recoveredFromError?: string;
} {
  if (!storage) return { state: emptyStore() };
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return { state: emptyStore() };

  try {
    const parsed = JSON.parse(raw) as Partial<LocalStoreState>;
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1 || !parsed.villages || typeof parsed.villages !== 'object') {
      return {
        state: emptyStore(),
        recoveredFromError: 'Saved browser data had an unexpected format and was reset.',
      };
    }
    const villages: Record<string, Village> = {};
    for (const [id, v] of Object.entries(parsed.villages)) {
      if (id === '#2PP8YQ9V' && v?.name === 'Sample TH12 Village') continue;
      villages[id] = v;
    }
    const ids = Object.keys(villages);
    const activeVillageId =
      parsed.activeVillageId && villages[parsed.activeVillageId]
        ? parsed.activeVillageId
        : (ids[0] ?? null);

    return {
      state: {
        schemaVersion: 1,
        activeVillageId,
        villages,
        discounts: parsed.discounts && typeof parsed.discounts === 'object' ? parsed.discounts : {},
      },
    };
  } catch {
    return {
      state: emptyStore(),
      recoveredFromError: 'Saved browser data could not be read (corrupted JSON) and was reset.',
    };
  }
}

export function saveStore(state: LocalStoreState, storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function upsertVillage(state: LocalStoreState, village: Village): LocalStoreState {
  return {
    ...state,
    activeVillageId: village.id,
    villages: {
      ...state.villages,
      [village.id]: village,
    },
  };
}

export function removeVillage(state: LocalStoreState, villageId: string): LocalStoreState {
  const nextVillages = { ...state.villages };
  const nextDiscounts = { ...state.discounts };
  delete nextVillages[villageId];
  delete nextDiscounts[villageId];
  const remainingIds = Object.keys(nextVillages);
  const nextActive =
    state.activeVillageId === villageId ? (remainingIds[0] ?? null) : state.activeVillageId;

  return {
    ...state,
    activeVillageId: nextActive,
    villages: nextVillages,
    discounts: nextDiscounts,
  };
}

export function updateDiscountSelection(
  state: LocalStoreState,
  villageId: string,
  selection: DiscountSelection,
): LocalStoreState {
  return {
    ...state,
    discounts: {
      ...state.discounts,
      [villageId]: selection,
    },
  };
}
