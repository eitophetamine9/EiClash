import type {
  Dataset,
  DiscountConfig,
  DiscountSelection,
  IdMap,
  Village,
} from '@eiclashtracker/core';
import type { LocalStoreState } from './storage';

export interface ApiUser {
  id: string;
  email: string;
  displayName?: string | null;
  createdAt: string;
}

export interface ServerVillageRecord {
  id: string;
  village: Village;
  discounts: DiscountSelection;
  updatedAt: string;
}

export interface MigratePayloadItem {
  village: Village;
  discounts?: DiscountSelection;
}

export interface MigrateResponse {
  imported: number;
  skipped: number;
  villages: ServerVillageRecord[];
}

export type DatasetSource = 'server' | 'bundled';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly isNetworkError: boolean;

  constructor(
    message: string,
    status: number,
    options?: { code?: string; isNetworkError?: boolean },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = options?.code;
    this.isNetworkError = options?.isNetworkError ?? false;
  }
}

export type FetchLike = typeof fetch;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
}

async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let res: Response;
  try {
    res = await fetchFn(path, {
      method: options.method ?? 'GET',
      credentials: 'include',
      headers,
      body,
      signal: options.signal,
    });
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Request timed out.'
        : 'Cannot reach the EiClashTracker server. Continuing in offline mode.';
    throw new ApiError(msg, 0, { isNetworkError: true });
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    const message =
      (typeof record?.message === 'string' && record.message) ||
      (typeof record?.error === 'string' && record.error) ||
      `Request failed with status ${res.status}`;
    const code =
      (typeof record?.code === 'string' && record.code) ||
      (typeof record?.error === 'string' && record.error) ||
      undefined;
    throw new ApiError(message, res.status, { code });
  }

  return payload as T;
}

// ---------------------------------------------------------------- dataset ---

export async function fetchDataset(fetchImpl?: FetchLike, signal?: AbortSignal): Promise<Dataset> {
  return apiRequest<Dataset>('/api/dataset', { fetchImpl, signal });
}

export async function fetchIdMap(fetchImpl?: FetchLike, signal?: AbortSignal): Promise<IdMap> {
  return apiRequest<IdMap>('/api/id-map', { fetchImpl, signal });
}

export async function fetchDiscounts(
  fetchImpl?: FetchLike,
  signal?: AbortSignal,
): Promise<DiscountConfig> {
  return apiRequest<DiscountConfig>('/api/discounts', { fetchImpl, signal });
}

export interface LoadedGameData {
  dataset: Dataset;
  idMap: IdMap;
  discountConfig: DiscountConfig;
  source: DatasetSource;
}

/**
 * Attempt to load the versioned dataset from the backend `/api/*` endpoints.
 * Falls back seamlessly to the bundled `@eiclashtracker/data` package if the server is offline.
 */
export async function loadGameDataWithFallback(
  bundled: { dataset: Dataset; idMap: IdMap; discountConfig: DiscountConfig },
  options?: { fetchImpl?: FetchLike; timeoutMs?: number },
): Promise<LoadedGameData> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timeoutMs = options?.timeoutMs ?? 3500;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : undefined;

  try {
    const [remoteDataset, remoteIdMap, remoteDiscounts] = await Promise.all([
      fetchDataset(options?.fetchImpl, controller?.signal),
      fetchIdMap(options?.fetchImpl, controller?.signal),
      fetchDiscounts(options?.fetchImpl, controller?.signal),
    ]);

    if (
      remoteDataset &&
      typeof remoteDataset === 'object' &&
      remoteDataset.items &&
      remoteIdMap &&
      typeof remoteIdMap === 'object' &&
      remoteIdMap.ids &&
      remoteDiscounts &&
      typeof remoteDiscounts === 'object' &&
      Array.isArray(remoteDiscounts.rules)
    ) {
      return {
        dataset: remoteDataset,
        idMap: remoteIdMap,
        discountConfig: remoteDiscounts,
        source: 'server',
      };
    }

    return { ...bundled, source: 'bundled' };
  } catch {
    return { ...bundled, source: 'bundled' };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// ------------------------------------------------------------------- auth ---

export async function fetchCurrentUser(fetchImpl?: FetchLike): Promise<ApiUser | null> {
  const data = await apiRequest<{ user: ApiUser | null }>('/api/auth/me', { fetchImpl });
  return data.user ?? null;
}

export async function registerAccount(
  input: { email: string; password: string; displayName?: string },
  fetchImpl?: FetchLike,
): Promise<ApiUser> {
  const data = await apiRequest<{ user: ApiUser }>('/api/auth/register', {
    method: 'POST',
    body: {
      email: input.email.trim(),
      password: input.password,
      ...(input.displayName?.trim() ? { displayName: input.displayName.trim() } : {}),
    },
    fetchImpl,
  });
  return data.user;
}

export async function loginAccount(
  input: { email: string; password: string },
  fetchImpl?: FetchLike,
): Promise<ApiUser> {
  const data = await apiRequest<{ user: ApiUser }>('/api/auth/login', {
    method: 'POST',
    body: {
      email: input.email.trim(),
      password: input.password,
    },
    fetchImpl,
  });
  return data.user;
}

export async function logoutAccount(fetchImpl?: FetchLike): Promise<void> {
  await apiRequest<void>('/api/auth/logout', {
    method: 'POST',
    fetchImpl,
  });
}

// --------------------------------------------------------------- villages ---

export async function fetchServerVillages(
  fetchImpl?: FetchLike,
): Promise<ServerVillageRecord[]> {
  const data = await apiRequest<{ villages: ServerVillageRecord[] }>('/api/villages', {
    fetchImpl,
  });
  return Array.isArray(data.villages) ? data.villages : [];
}

export async function saveServerVillage(
  villageId: string,
  village: Village,
  discounts: DiscountSelection,
  fetchImpl?: FetchLike,
): Promise<ServerVillageRecord> {
  const encodedId = encodeURIComponent(villageId);
  const data = await apiRequest<{ record: ServerVillageRecord }>(`/api/villages/${encodedId}`, {
    method: 'PUT',
    body: { village, discounts },
    fetchImpl,
  });
  return data.record;
}

export async function deleteServerVillage(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<void> {
  const encodedId = encodeURIComponent(villageId);
  await apiRequest<void>(`/api/villages/${encodedId}`, {
    method: 'DELETE',
    fetchImpl,
  });
}

export async function migrateLocalVillages(
  villages: MigratePayloadItem[],
  options?: { force?: boolean; fetchImpl?: FetchLike },
): Promise<MigrateResponse> {
  return apiRequest<MigrateResponse>('/api/villages/migrate', {
    method: 'POST',
    body: {
      villages,
      ...(options?.force ? { force: true } : {}),
    },
    fetchImpl: options?.fetchImpl,
  });
}

// ------------------------------------------------------ migration helpers ---

/**
 * Identify Phase 1 localStorage villages that are not yet present on the signed-in account.
 */
export function findLocalVillagesToMigrate(
  localStore: LocalStoreState,
  serverRecords: ServerVillageRecord[],
): MigratePayloadItem[] {
  const serverIds = new Set(serverRecords.map((r) => r.id));
  const pending: MigratePayloadItem[] = [];

  for (const village of Object.values(localStore.villages)) {
    if (!serverIds.has(village.id)) {
      pending.push({
        village,
        discounts: localStore.discounts[village.id] ?? {},
      });
    }
  }

  return pending;
}

/**
 * Convert a list of server village records into the LocalStoreState shape used by the UI.
 */
export function buildStoreFromServerRecords(
  records: ServerVillageRecord[],
  preferredActiveId: string | null = null,
): LocalStoreState {
  const villages: Record<string, Village> = {};
  const discounts: Record<string, DiscountSelection> = {};

  for (const rec of records) {
    const id = rec.village?.id ?? rec.id;
    villages[id] = rec.village;
    discounts[id] = rec.discounts ?? {};
  }

  const ids = Object.keys(villages);
  const activeVillageId =
    preferredActiveId && villages[preferredActiveId] ? preferredActiveId : (ids[0] ?? null);

  return {
    schemaVersion: 1,
    activeVillageId,
    villages,
    discounts,
  };
}
