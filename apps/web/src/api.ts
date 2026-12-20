import type {
  BaseLayoutCategory,
  BaseLayoutData,
  BaseLayoutRecord,
  Dataset,
  DiscountConfig,
  DiscountSelection,
  IdMap,
  PlayerSnapshot,
  Village,
  VillageType,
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
        : 'Cannot reach the EiClash server. Continuing in offline mode.';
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

export function encodeVillagePathId(villageId: string): string {
  const trimmed = villageId.trim();
  // Strip leading '#' so static-site rewrite proxies never decode %23 as a URL fragment
  return encodeURIComponent(trimmed.startsWith('#') ? trimmed.slice(1) : trimmed);
}

export async function saveServerVillage(
  villageId: string,
  village: Village,
  discounts: DiscountSelection,
  fetchImpl?: FetchLike,
): Promise<ServerVillageRecord> {
  const encodedId = encodeVillagePathId(villageId);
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
  const encodedId = encodeVillagePathId(villageId);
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

// ------------------------------------------------- Phase 3: official API ---

/** Village with the optional Phase 3 API-sync fields (added to core `Village` in Phase 3). */
export type ApiSyncedVillage = Village & {
  lastApiSyncAt?: number | null;
  lastApiError?: string | null;
};

export interface SyncStatus {
  configured: boolean;
  healthy: boolean;
  circuitOpenUntil: number | string | null;
  lastError: string | null;
}

export interface ApiSyncSummary {
  updatedItems: number;
  confirmedUpgrades: number;
  staleUpgrades: number;
  unmatchedApiNames: string[];
}

export interface ApiSyncResponse {
  record: ServerVillageRecord;
  summary: ApiSyncSummary;
  cached: boolean;
  cacheExpiresAt: number | string | null;
  syncedAt: number | string;
}

/** Coerce an epoch-ms number or ISO date string into epoch ms (or null). */
export function toEpochMs(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const asNum = Number(value);
  if (Number.isFinite(asNum)) return asNum;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function fetchSyncStatus(fetchImpl?: FetchLike): Promise<SyncStatus> {
  const data = await apiRequest<Partial<SyncStatus> | null>('/api/sync/status', { fetchImpl });
  return {
    configured: Boolean(data?.configured),
    healthy: Boolean(data?.healthy),
    circuitOpenUntil: data?.circuitOpenUntil ?? null,
    lastError: typeof data?.lastError === 'string' ? data.lastError : null,
  };
}

export async function updateVillageTag(
  villageId: string,
  tag: string | null,
  fetchImpl?: FetchLike,
): Promise<ServerVillageRecord> {
  const encodedId = encodeVillagePathId(villageId);
  const data = await apiRequest<{ record: ServerVillageRecord }>(
    `/api/villages/${encodedId}/tag`,
    { method: 'PUT', body: { tag }, fetchImpl },
  );
  return data.record;
}

export async function syncVillageFromApi(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<ApiSyncResponse> {
  const encodedId = encodeVillagePathId(villageId);
  const data = await apiRequest<ApiSyncResponse>(`/api/villages/${encodedId}/sync`, {
    method: 'POST',
    fetchImpl,
  });
  return {
    ...data,
    summary: {
      updatedItems: data.summary?.updatedItems ?? 0,
      confirmedUpgrades: data.summary?.confirmedUpgrades ?? 0,
      staleUpgrades: data.summary?.staleUpgrades ?? 0,
      unmatchedApiNames: Array.isArray(data.summary?.unmatchedApiNames)
        ? data.summary.unmatchedApiNames
        : [],
    },
    cached: Boolean(data.cached),
    cacheExpiresAt: data.cacheExpiresAt ?? null,
  };
}

export type SyncErrorKind =
  | 'offline'
  | 'unauthenticated'
  | 'no_tag'
  | 'not_configured'
  | 'maintenance'
  | 'key_rejected'
  | 'rate_limited'
  | 'not_found'
  | 'unknown';

/** Map any API sync failure into a stable kind + concise, user-facing message. */
export function describeSyncError(err: unknown): { kind: SyncErrorKind; message: string } {
  if (!(err instanceof ApiError)) {
    return { kind: 'unknown', message: 'API sync failed. Re-import still works.' };
  }
  if (err.isNetworkError) {
    return { kind: 'offline', message: 'Server offline — API sync unavailable. Re-import still works.' };
  }
  const code = err.code ?? '';
  if (err.status === 401) {
    return { kind: 'unauthenticated', message: 'Sign in to sync from the official API.' };
  }
  if (code === 'API_NOT_CONFIGURED') {
    return { kind: 'not_configured', message: 'Official API sync is not configured on this server.' };
  }
  if (code === 'API_MAINTENANCE') {
    return { kind: 'maintenance', message: 'Clash of Clans is in maintenance. Try again later.' };
  }
  if (code === 'API_KEY_REJECTED' || err.status === 403) {
    return { kind: 'key_rejected', message: 'Supercell rejected the server API key. Try again later.' };
  }
  if (code === 'API_RATE_LIMITED' || err.status === 429) {
    return { kind: 'rate_limited', message: 'Too many sync requests. Wait a moment and retry.' };
  }
  if (code === 'PLAYER_NOT_FOUND' || err.status === 404) {
    return { kind: 'not_found', message: 'No player found for this tag. Check the Player Tag.' };
  }
  if (err.status === 400) {
    return { kind: 'no_tag', message: err.message || 'Add a valid Player Tag first.' };
  }
  if (err.status === 503) {
    return { kind: 'maintenance', message: 'Official API temporarily unavailable. Try again later.' };
  }
  return { kind: 'unknown', message: err.message || 'API sync failed. Re-import still works.' };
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

// ------------------------------------------------ Phase 4: notifications ---

export type NotificationChannel = 'web_push' | 'discord' | 'email';

export type NotificationEventKind = 'confirmed_finished' | 'should_be_done' | 'stale';

export interface NotificationStatus {
  webPushConfigured: boolean;
  vapidPublicKey: string | null;
  emailConfigured: boolean;
  discordEnabled: boolean;
}

export interface NotificationPreferences {
  webPushEnabled: boolean;
  discordEnabled: boolean;
  discordWebhookUrl: string | null;
  emailEnabled: boolean;
  emailAddress: string | null;
  notifyFinished: boolean;
  notifyShouldBeDone: boolean;
  notifyStale: boolean;
  updatedAt?: string;
}

export interface NotificationPreferencesResponse {
  preferences: NotificationPreferences;
  pushSubscriptionCount: number;
}

export interface WebPushSubscriptionPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
}

export interface NotificationDeliveryItem {
  id: string;
  villageId: string;
  upgradeId: string;
  channel: NotificationChannel;
  eventKind: NotificationEventKind | 'test';
  title: string;
  body: string;
  status: 'sent' | 'failed' | 'pending';
  error?: string | null;
  sentAt: string | number;
}

export interface TestNotificationResponse {
  ok: boolean;
  message: string;
}

export const DISCORD_WEBHOOK_RE =
  /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+(?:\?.*)?$/;

export function isValidDiscordWebhookUrl(url: string): boolean {
  return DISCORD_WEBHOOK_RE.test(url.trim());
}

/**
 * Convert a base64url-encoded VAPID public key into a Uint8Array for PushManager.subscribe().
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const cleaned = base64String.trim();
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = globalThis.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

export async function fetchNotificationStatus(
  fetchImpl?: FetchLike,
): Promise<NotificationStatus> {
  const data = await apiRequest<Partial<NotificationStatus> | null>(
    '/api/notifications/status',
    { fetchImpl },
  );
  return {
    webPushConfigured: Boolean(data?.webPushConfigured),
    vapidPublicKey: typeof data?.vapidPublicKey === 'string' ? data.vapidPublicKey : null,
    emailConfigured: Boolean(data?.emailConfigured),
    discordEnabled: data?.discordEnabled !== undefined ? Boolean(data.discordEnabled) : true,
  };
}

export async function fetchNotificationPreferences(
  fetchImpl?: FetchLike,
): Promise<NotificationPreferencesResponse> {
  const data = await apiRequest<NotificationPreferencesResponse>(
    '/api/notifications/preferences',
    { fetchImpl },
  );
  return {
    preferences: data.preferences,
    pushSubscriptionCount: Number(data.pushSubscriptionCount ?? 0),
  };
}

export async function updateNotificationPreferences(
  prefs: Partial<NotificationPreferences>,
  fetchImpl?: FetchLike,
): Promise<NotificationPreferencesResponse> {
  const data = await apiRequest<NotificationPreferencesResponse>(
    '/api/notifications/preferences',
    {
      method: 'PUT',
      body: prefs,
      fetchImpl,
    },
  );
  return {
    preferences: data.preferences,
    pushSubscriptionCount: Number(data.pushSubscriptionCount ?? 0),
  };
}

export async function subscribeWebPush(
  subscription: WebPushSubscriptionPayload,
  fetchImpl?: FetchLike,
): Promise<{ id: string; pushSubscriptionCount: number }> {
  return apiRequest<{ id: string; pushSubscriptionCount: number }>(
    '/api/notifications/push/subscribe',
    {
      method: 'POST',
      body: subscription,
      fetchImpl,
    },
  );
}

export async function unsubscribeWebPush(
  endpoint: string,
  fetchImpl?: FetchLike,
): Promise<{ pushSubscriptionCount: number }> {
  return apiRequest<{ pushSubscriptionCount: number }>(
    '/api/notifications/push/subscribe',
    {
      method: 'DELETE',
      body: { endpoint },
      fetchImpl,
    },
  );
}

export async function sendTestNotification(
  channel: NotificationChannel,
  fetchImpl?: FetchLike,
): Promise<TestNotificationResponse> {
  return apiRequest<TestNotificationResponse>('/api/notifications/test', {
    method: 'POST',
    body: { channel },
    fetchImpl,
  });
}

export async function fetchNotificationHistory(
  fetchImpl?: FetchLike,
): Promise<NotificationDeliveryItem[]> {
  const data = await apiRequest<{ deliveries?: NotificationDeliveryItem[] }>(
    '/api/notifications/history',
    { fetchImpl },
  );
  return Array.isArray(data?.deliveries) ? data.deliveries : [];
}

// ------------------------------------------------ Phase 5: shareable links ---

export interface ShareLinkResponse {
  token: string;
  urlPath: string;
  createdAt: string;
}

export interface SharedVillageResponse {
  token: string;
  sharedAt: string;
  village: Village;
  discounts: DiscountSelection;
}

export async function createShareLink(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<ShareLinkResponse> {
  const encodedId = encodeVillagePathId(villageId);
  return apiRequest<ShareLinkResponse>(`/api/villages/${encodedId}/share`, {
    method: 'POST',
    fetchImpl,
  });
}

export async function revokeShareLink(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<void> {
  const encodedId = encodeVillagePathId(villageId);
  await apiRequest<void>(`/api/villages/${encodedId}/share`, {
    method: 'DELETE',
    fetchImpl,
  });
}

export async function fetchSharedVillage(
  token: string,
  fetchImpl?: FetchLike,
): Promise<SharedVillageResponse> {
  const encodedToken = encodeURIComponent(token.trim());
  return apiRequest<SharedVillageResponse>(`/api/share/${encodedToken}`, {
    fetchImpl,
  });
}

export interface ClientShareSnapshot {
  v: 1;
  sharedAt: number;
  village: Village;
  discounts: DiscountSelection;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return globalThis.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const cleaned = input.trim();
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, '+').replace(/_/g, '/');
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encode a compact, read-only village snapshot into a URL-safe base64url token
 * so guest/offline users can share progress links without an account.
 */
export function encodeShareSnapshot(
  village: Village,
  discounts: DiscountSelection,
  now = Date.now(),
): string {
  const compactVillage: Village = {
    ...village,
    history: [],
    warnings: [],
    unknownIds: [],
  };
  const payload: ClientShareSnapshot = {
    v: 1,
    sharedAt: now,
    village: compactVillage,
    discounts,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(bytes);
}

/**
 * Decode a client-side `#share=...` snapshot token. Returns null if malformed.
 */
export function decodeShareSnapshot(encoded: string): ClientShareSnapshot | null {
  try {
    const bytes = base64UrlToBytes(encoded);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<ClientShareSnapshot>;
    if (
      !parsed ||
      parsed.v !== 1 ||
      !parsed.village ||
      typeof parsed.village !== 'object' ||
      !parsed.village.id ||
      !parsed.village.townHall ||
      !Array.isArray(parsed.village.groups) ||
      !Array.isArray(parsed.village.upgrades)
    ) {
      return null;
    }
    return {
      v: 1,
      sharedAt: typeof parsed.sharedAt === 'number' ? parsed.sharedAt : Date.now(),
      village: parsed.village,
      discounts:
        parsed.discounts && typeof parsed.discounts === 'object' ? parsed.discounts : {},
    };
  } catch {
    return null;
  }
}

// ------------------------------------------------- Builder Base & Summary ---

export interface BuilderBaseSectionResponse {
  villageId: string;
  builderHall: number | null;
  hasBuilderBase: boolean;
  builders: number;
  progress: unknown;
  activeUpgrades: Village['upgrades'];
  groups: Village['groups'];
  updatedAt: string;
}

export interface VillageSummaryResponse {
  villageId: string;
  townHall: number;
  builderHall: number | null;
  hasBuilderBase: boolean;
  home: unknown;
  builderBase: unknown;
  updatedAt: string;
}

export async function fetchBuilderBaseSection(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<BuilderBaseSectionResponse> {
  const encodedId = encodeVillagePathId(villageId);
  return apiRequest<BuilderBaseSectionResponse>(`/api/villages/${encodedId}/builder-base`, {
    fetchImpl,
  });
}

export async function fetchVillageSummary(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<VillageSummaryResponse> {
  const encodedId = encodeVillagePathId(villageId);
  return apiRequest<VillageSummaryResponse>(`/api/villages/${encodedId}/summary`, {
    fetchImpl,
  });
}

// ------------------------------------------------ Milestone B: base layouts ---

export interface SaveBaseLayoutPayload {
  name: string;
  category: BaseLayoutCategory;
  villageType: VillageType;
  layout: BaseLayoutData;
  cocLayoutUrl?: string | null;
  isPublic?: boolean;
  tags?: string[];
}

export interface PublicSharedLayoutResponse {
  token: string;
  name: string;
  category: BaseLayoutCategory;
  villageType: VillageType;
  layout: BaseLayoutData;
  cocLayoutUrl: string | null;
  tags?: string[];
  cloneCount?: number;
  updatedAt: string;
}

export async function fetchVillageLayouts(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<BaseLayoutRecord[]> {
  const encodedId = encodeVillagePathId(villageId);
  const res = await apiRequest<{ layouts: BaseLayoutRecord[] }>(
    `/api/villages/${encodedId}/layouts`,
    { fetchImpl },
  );
  return res.layouts;
}

export async function createVillageLayout(
  villageId: string,
  payload: SaveBaseLayoutPayload,
  fetchImpl?: FetchLike,
): Promise<BaseLayoutRecord> {
  const encodedId = encodeVillagePathId(villageId);
  const res = await apiRequest<{ layout: BaseLayoutRecord }>(
    `/api/villages/${encodedId}/layouts`,
    {
      method: 'POST',
      body: payload,
      fetchImpl,
    },
  );
  return res.layout;
}

export async function updateVillageLayout(
  villageId: string,
  layoutId: string,
  payload: SaveBaseLayoutPayload,
  fetchImpl?: FetchLike,
): Promise<BaseLayoutRecord> {
  const encodedId = encodeVillagePathId(villageId);
  const res = await apiRequest<{ layout: BaseLayoutRecord }>(
    `/api/villages/${encodedId}/layouts/${encodeURIComponent(layoutId)}`,
    {
      method: 'PUT',
      body: payload,
      fetchImpl,
    },
  );
  return res.layout;
}

export async function deleteVillageLayout(
  villageId: string,
  layoutId: string,
  fetchImpl?: FetchLike,
): Promise<void> {
  const encodedId = encodeVillagePathId(villageId);
  await apiRequest<void>(
    `/api/villages/${encodedId}/layouts/${encodeURIComponent(layoutId)}`,
    {
      method: 'DELETE',
      fetchImpl,
    },
  );
}

export async function fetchSharedLayout(
  token: string,
  fetchImpl?: FetchLike,
): Promise<PublicSharedLayoutResponse> {
  return apiRequest<PublicSharedLayoutResponse>(
    `/api/share/layout/${encodeURIComponent(token)}`,
    { fetchImpl },
  );
}

export async function fetchPublicLayouts(
  params?: { villageType?: VillageType; th?: number; category?: BaseLayoutCategory; limit?: number },
  fetchImpl?: FetchLike,
): Promise<PublicSharedLayoutResponse[]> {
  const qs = new URLSearchParams();
  if (params?.villageType) qs.set('villageType', params.villageType);
  if (params?.th) qs.set('th', String(params.th));
  if (params?.category) qs.set('category', params.category);
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiRequest<{ layouts: PublicSharedLayoutResponse[] }>(
    `/api/layouts/public${suffix}`,
    { fetchImpl },
  );
  return Array.isArray(res.layouts) ? res.layouts : [];
}

export async function clonePublicLayout(
  token: string,
  fetchImpl?: FetchLike,
): Promise<PublicSharedLayoutResponse> {
  const res = await apiRequest<{ layout: PublicSharedLayoutResponse }>(
    `/api/layouts/public/${encodeURIComponent(token)}/clone`,
    { method: 'POST', fetchImpl },
  );
  return res.layout;
}

// ------------------------------------------------------------ VillagEirAI ---

export interface VillagEirChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface VillagEirVillageContext {
  townHall?: number;
  builderHall?: number;
  percent?: number;
  activeTimers?: number;
  leagueTierName?: string;
  legacyLeagueName?: string;
  trophies?: number;
  warStars?: number;
  builderCount?: number;
  heroesSummary?: string;
}

export interface VillagEirChatResponse {
  reply: string;
  guarded: boolean;
  reason?: string;
  provider: 'gemini' | 'groq' | 'openrouter' | 'builtin' | 'guard';
}

export async function fetchPlayerSnapshots(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<PlayerSnapshot[]> {
  const encodedId = encodeVillagePathId(villageId);
  const res = await apiRequest<{ snapshots: PlayerSnapshot[] }>(
    `/api/villages/${encodedId}/snapshots`,
    { fetchImpl },
  );
  return Array.isArray(res.snapshots) ? res.snapshots : [];
}

export async function sendVillagEirChat(
  payload: {
    message: string;
    history?: VillagEirChatTurn[];
    villageContext?: VillagEirVillageContext;
    concise?: boolean;
  },
  fetchImpl?: FetchLike,
): Promise<VillagEirChatResponse> {
  return apiRequest<VillagEirChatResponse>('/api/ai/chat', {
    method: 'POST',
    body: payload,
    fetchImpl,
  });
}

// ------------------------------------------------------------------ Clans ---

export interface ClanMemberInfo {
  tag: string;
  name: string;
  role: string;
  townHallLevel: number;
  expLevel: number;
  trophies: number;
  builderBaseTrophies: number;
  clanRank: number;
  donations: number;
  donationsReceived: number;
}

export interface ClanProfileResponse {
  clan: {
    tag: string;
    name: string;
    description?: string;
    clanLevel: number;
    clanPoints: number;
    warWins: number;
    warWinStreak: number;
    warTies?: number;
    warLosses?: number;
    isWarLogPublic: boolean;
    members: number;
    warLeague?: { id?: number; name: string };
    badgeUrls?: { small?: string; medium?: string; large?: string };
    memberList: ClanMemberInfo[];
  };
  cached: boolean;
  cacheExpiresAt: number;
}

export interface ClanWarMemberInfo {
  tag: string;
  name: string;
  townhallLevel: number;
  mapPosition: number;
  attacks?: { defenderTag: string; stars: number; destructionPercentage: number }[];
}

export interface ClanWarResponse {
  war: {
    state: string;
    teamSize?: number;
    attacksPerMember?: number;
    clan?: {
      tag: string;
      name: string;
      badgeUrls?: { small?: string; medium?: string };
      clanLevel: number;
      attacks: number;
      stars: number;
      destructionPercentage: number;
      members?: ClanWarMemberInfo[];
    };
    opponent?: {
      tag: string;
      name: string;
      badgeUrls?: { small?: string; medium?: string };
      clanLevel: number;
      attacks: number;
      stars: number;
      destructionPercentage: number;
    };
  } | null;
  privateWarLog: boolean;
  cached: boolean;
}

function cleanClanPathTag(rawTag: string): string {
  return encodeURIComponent(rawTag.trim().replace(/^#/, ''));
}

export async function fetchClanProfile(
  clanTag: string,
  fetchImpl?: FetchLike,
): Promise<ClanProfileResponse> {
  return apiRequest<ClanProfileResponse>(`/api/clans/${cleanClanPathTag(clanTag)}`, { fetchImpl });
}

export async function fetchClanCurrentWar(
  clanTag: string,
  fetchImpl?: FetchLike,
): Promise<ClanWarResponse> {
  return apiRequest<ClanWarResponse>(`/api/clans/${cleanClanPathTag(clanTag)}/currentwar`, {
    fetchImpl,
  });
}

// -------------------------------------------------- Auto-Sync Webhooks ---

export interface SyncWebhookInfo {
  villageId: string;
  token: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export function getSyncWebhookUrl(token: string, origin?: string): string {
  const base =
    origin ??
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://eiclash-web.onrender.com');
  return `${base.replace(/\/$/, '')}/api/sync/webhook/${encodeURIComponent(token.trim())}`;
}

export async function fetchSyncWebhook(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<SyncWebhookInfo | null> {
  const encodedId = encodeVillagePathId(villageId);
  const res = await apiRequest<{ webhook: SyncWebhookInfo | null }>(
    `/api/villages/${encodedId}/sync-webhook`,
    { fetchImpl },
  );
  return res.webhook ?? null;
}

export async function createSyncWebhook(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<SyncWebhookInfo> {
  const encodedId = encodeVillagePathId(villageId);
  const res = await apiRequest<{ webhook: SyncWebhookInfo }>(
    `/api/villages/${encodedId}/sync-webhook`,
    { method: 'POST', fetchImpl },
  );
  return res.webhook;
}

export async function deleteSyncWebhook(
  villageId: string,
  fetchImpl?: FetchLike,
): Promise<void> {
  const encodedId = encodeVillagePathId(villageId);
  await apiRequest<void>(`/api/villages/${encodedId}/sync-webhook`, {
    method: 'DELETE',
    fetchImpl,
  });
}
