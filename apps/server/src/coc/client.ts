import {
  computeBackoffMs,
  normalizeTag,
  parseApiPlayer,
  type ApiPlayerPayload,
} from '@eiclashtracker/core';
import { ProxyAgent, fetch as undiciFetch, type RequestInit as UndiciRequestInit } from 'undici';

export type CocApiErrorCode =
  | 'API_NOT_CONFIGURED'
  | 'INVALID_TAG'
  | 'PLAYER_NOT_FOUND'
  | 'API_KEY_REJECTED'
  | 'API_MAINTENANCE'
  | 'API_RATE_LIMITED'
  | 'API_UPSTREAM_ERROR';

export class CocApiError extends Error {
  readonly code: CocApiErrorCode;
  readonly httpStatus: number;
  readonly retryAfterMs?: number;

  constructor(code: CocApiErrorCode, httpStatus: number, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'CocApiError';
    this.code = code;
    this.httpStatus = httpStatus;
    if (retryAfterMs !== undefined) {
      this.retryAfterMs = retryAfterMs;
    }
  }
}

export interface CocApiStatus {
  configured: boolean;
  healthy: boolean;
  circuitOpenUntil: number | null;
  lastError: string | null;
}

export interface CocApiClanMember {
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
  league?: { name: string; iconUrls?: { small?: string; tiny?: string; medium?: string } };
}

export interface CocApiClanProfile {
  tag: string;
  name: string;
  description?: string;
  clanLevel: number;
  clanPoints: number;
  clanBuilderBasePoints?: number;
  warWins: number;
  warWinStreak: number;
  warTies?: number;
  warLosses?: number;
  isWarLogPublic: boolean;
  members: number;
  warLeague?: { id?: number; name: string };
  badgeUrls?: { small?: string; medium?: string; large?: string };
  memberList: CocApiClanMember[];
}

export interface CocApiWarMember {
  tag: string;
  name: string;
  townhallLevel: number;
  mapPosition: number;
  attacks?: { defenderTag: string; stars: number; destructionPercentage: number }[];
  opponentAttacks?: number;
  bestOpponentAttack?: { stars: number; destructionPercentage: number };
}

export interface CocApiCurrentWar {
  state: string;
  teamSize?: number;
  attacksPerMember?: number;
  preparationStartTime?: string;
  startTime?: string;
  endTime?: string;
  clan?: {
    tag: string;
    name: string;
    badgeUrls?: { small?: string; medium?: string };
    clanLevel: number;
    attacks: number;
    stars: number;
    destructionPercentage: number;
    members?: CocApiWarMember[];
  };
  opponent?: {
    tag: string;
    name: string;
    badgeUrls?: { small?: string; medium?: string };
    clanLevel: number;
    attacks: number;
    stars: number;
    destructionPercentage: number;
    members?: CocApiWarMember[];
  };
}

export interface FetchPlayerResult {
  player: ApiPlayerPayload;
  cached: boolean;
  cacheExpiresAt: number;
}

export interface FetchClanResult {
  clan: CocApiClanProfile;
  cached: boolean;
  cacheExpiresAt: number;
}

export interface FetchClanWarResult {
  war: CocApiCurrentWar | null;
  privateWarLog: boolean;
  cached: boolean;
  cacheExpiresAt: number;
}

export interface CocApiClientOptions {
  apiKey?: string;
  /** Optional HTTP/HTTPS static-IP proxy URL (e.g. Webshare/Fixie) for platforms with dynamic egress IPs. */
  proxyUrl?: string;
  baseUrl?: string;
  maxRps?: number;
  fetchFn?: typeof fetch;
  nowFn?: () => number;
  sleepFn?: (ms: number) => Promise<void>;
  maxRetries?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  circuitCooldown403Ms?: number;
  circuitCooldown503Ms?: number;
  defaultCacheTtlMs?: number;
}

interface CacheEntry {
  player: ApiPlayerPayload;
  expiresAt: number;
}

const DEFAULT_BASE_URL = 'https://api.clashofclans.com/v1';
const DEFAULT_MAX_RPS = 10;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BACKOFF_BASE_MS = 1_000;
const DEFAULT_BACKOFF_MAX_MS = 30_000;
const DEFAULT_CIRCUIT_403_MS = 15 * 60 * 1000;
const DEFAULT_CIRCUIT_503_MS = 5 * 60 * 1000;
const DEFAULT_CACHE_TTL_MS = 60 * 1000;

export function parseCacheControlMaxAgeMs(header: string | null, fallbackMs: number): number {
  if (!header) return fallbackMs;
  const lower = header.toLowerCase();
  if (lower.includes('no-store') || lower.includes('no-cache')) return 0;
  const match = /(?:^|,|\s)(?:s-maxage|max-age)\s*=\s*(\d+)/i.exec(header);
  if (!match) return fallbackMs;
  const seconds = Number.parseInt(match[1]!, 10);
  if (!Number.isFinite(seconds) || seconds < 0) return fallbackMs;
  return seconds * 1000;
}

export function parseRetryAfterSec(header: string | null, nowMs: number): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    const sec = Number.parseInt(trimmed, 10);
    return Number.isFinite(sec) && sec > 0 ? sec : undefined;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs) && dateMs > nowMs) {
    return Math.ceil((dateMs - nowMs) / 1000);
  }
  return undefined;
}

export class CocApiClient {
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly maxRps: number;
  private readonly fetchFn: typeof fetch;
  private readonly proxyAgent: ProxyAgent | undefined;
  private readonly nowFn: () => number;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly maxRetries: number;
  private readonly backoffBaseMs: number;
  private readonly backoffMaxMs: number;
  private readonly circuitCooldown403Ms: number;
  private readonly circuitCooldown503Ms: number;
  private readonly defaultCacheTtlMs: number;

  // Token bucket state
  private tokens: number;
  private lastRefillMs: number;
  private rateQueue: Promise<void> = Promise.resolve();

  // Response cache & in-flight deduplication
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<FetchPlayerResult>>();
  private readonly clanCache = new Map<string, { data: unknown; expiresAt: number }>();

  // Circuit breaker & health state
  private circuitOpenUntil: number | null = null;
  private circuitErrorCode: 'API_KEY_REJECTED' | 'API_MAINTENANCE' | null = null;
  private lastError: string | null = null;
  private consecutiveFailures = 0;

  constructor(options: CocApiClientOptions = {}) {
    this.apiKey = options.apiKey?.trim() || undefined;
    this.baseUrl = (options.baseUrl?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.maxRps =
      typeof options.maxRps === 'number' && Number.isFinite(options.maxRps) && options.maxRps > 0
        ? options.maxRps
        : DEFAULT_MAX_RPS;
    const trimmedProxy = options.proxyUrl?.trim();
    if (trimmedProxy && !options.fetchFn) {
      this.proxyAgent = new ProxyAgent(trimmedProxy);
      const agent = this.proxyAgent;
      this.fetchFn = (input, init) =>
        undiciFetch(input as string | URL, {
          ...(init as UndiciRequestInit),
          dispatcher: agent,
        }) as unknown as Promise<Response>;
    } else {
      this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
    }
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.sleepFn =
      options.sleepFn ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.backoffBaseMs = options.backoffBaseMs ?? DEFAULT_BACKOFF_BASE_MS;
    this.backoffMaxMs = options.backoffMaxMs ?? DEFAULT_BACKOFF_MAX_MS;
    this.circuitCooldown403Ms = options.circuitCooldown403Ms ?? DEFAULT_CIRCUIT_403_MS;
    this.circuitCooldown503Ms = options.circuitCooldown503Ms ?? DEFAULT_CIRCUIT_503_MS;
    this.defaultCacheTtlMs = options.defaultCacheTtlMs ?? DEFAULT_CACHE_TTL_MS;

    this.tokens = this.maxRps;
    this.lastRefillMs = this.nowFn();
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  getStatus(): CocApiStatus {
    if (!this.apiKey) {
      return {
        configured: false,
        healthy: false,
        circuitOpenUntil: null,
        lastError: null,
      };
    }

    const now = this.nowFn();
    const open = this.circuitOpenUntil !== null && now < this.circuitOpenUntil;
    return {
      configured: true,
      healthy: !open,
      circuitOpenUntil: open ? this.circuitOpenUntil : null,
      lastError: open ? this.lastError : this.lastError,
    };
  }

  clearCache(): void {
    this.cache.clear();
  }

  async close(): Promise<void> {
    if (this.proxyAgent) {
      await this.proxyAgent.close();
    }
  }

  private acquireToken(): Promise<void> {
    const next = this.rateQueue.then(async () => {
      const now = this.nowFn();
      const elapsedSec = Math.max(0, (now - this.lastRefillMs) / 1000);
      if (elapsedSec > 0) {
        this.tokens = Math.min(this.maxRps, this.tokens + elapsedSec * this.maxRps);
        this.lastRefillMs = now;
      }

      if (this.tokens < 1) {
        const deficit = 1 - this.tokens;
        const waitMs = Math.ceil((deficit / this.maxRps) * 1000);
        await this.sleepFn(waitMs);
        const after = this.nowFn();
        const afterElapsedSec = Math.max(0, (after - this.lastRefillMs) / 1000);
        this.tokens = Math.min(
          this.maxRps,
          this.tokens + Math.max(afterElapsedSec * this.maxRps, deficit),
        );
        this.lastRefillMs = after;
      }

      this.tokens = Math.max(0, this.tokens - 1);
    });

    this.rateQueue = next.catch(() => {
      // Keep queue chain healthy even if a caller throws
    });
    return next;
  }

  private openCircuit(code: 'API_KEY_REJECTED' | 'API_MAINTENANCE', cooldownMs: number): void {
    const now = this.nowFn();
    this.circuitOpenUntil = now + cooldownMs;
    this.circuitErrorCode = code;
    this.lastError = code;
  }

  private assertCircuitClosed(): void {
    const now = this.nowFn();
    if (this.circuitOpenUntil !== null && now < this.circuitOpenUntil) {
      const code = this.circuitErrorCode ?? 'API_MAINTENANCE';
      const remaining = this.circuitOpenUntil - now;
      const message =
        code === 'API_KEY_REJECTED'
          ? 'Clash of Clans API key or server IP was rejected. Sync is temporarily paused.'
          : 'Clash of Clans API is under maintenance. Sync is temporarily paused.';
      throw new CocApiError(code, 503, message, remaining);
    }
  }

  async fetchPlayer(rawTag: string): Promise<FetchPlayerResult> {
    if (!this.apiKey) {
      throw new CocApiError(
        'API_NOT_CONFIGURED',
        503,
        'Clash of Clans API sync is not configured on this server.',
      );
    }

    const tag = normalizeTag(rawTag);
    if (!tag) {
      throw new CocApiError('INVALID_TAG', 400, 'Invalid Clash of Clans player tag.');
    }

    const now = this.nowFn();
    const cached = this.cache.get(tag);
    if (cached && now < cached.expiresAt) {
      return {
        player: structuredClone(cached.player),
        cached: true,
        cacheExpiresAt: cached.expiresAt,
      };
    }

    const existingFlight = this.inFlight.get(tag);
    if (existingFlight) {
      const res = await existingFlight;
      return {
        player: structuredClone(res.player),
        cached: res.cached,
        cacheExpiresAt: res.cacheExpiresAt,
      };
    }

    this.assertCircuitClosed();

    const flight = this.executeFetchWithRetry(tag);
    this.inFlight.set(tag, flight);
    try {
      const res = await flight;
      return {
        player: structuredClone(res.player),
        cached: res.cached,
        cacheExpiresAt: res.cacheExpiresAt,
      };
    } finally {
      this.inFlight.delete(tag);
    }
  }

  /** Fetch a Clash of Clans clan profile + member roster with caching and rate limiting. */
  async fetchClan(rawTag: string): Promise<FetchClanResult> {
    if (!this.apiKey) {
      throw new CocApiError(
        'API_NOT_CONFIGURED',
        503,
        'Official Clash of Clans API key is not configured on this server.',
      );
    }
    const tag = normalizeTag(rawTag);
    if (!tag) {
      throw new CocApiError('INVALID_TAG', 400, `Invalid Clash of Clans clan tag: ${rawTag}`);
    }
    const cacheKey = `clan:${tag}`;
    const now = this.nowFn();
    const hit = this.clanCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return {
        clan: structuredClone(hit.data as CocApiClanProfile),
        cached: true,
        cacheExpiresAt: hit.expiresAt,
      };
    }

    this.assertCircuitClosed();
    await this.acquireToken();

    const url = `${this.baseUrl}/clans/${encodeURIComponent(tag)}`;
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${this.apiKey}`, Accept: 'application/json' },
      });
    } catch {
      throw new CocApiError('API_UPSTREAM_ERROR', 502, 'Could not reach the Clash of Clans API.');
    }

    if (response.status === 404) {
      throw new CocApiError('PLAYER_NOT_FOUND', 404, `No Clash of Clans clan found for tag ${tag}.`);
    }
    if (response.status === 403) {
      this.openCircuit('API_KEY_REJECTED', this.circuitCooldown403Ms);
      throw new CocApiError(
        'API_KEY_REJECTED',
        503,
        'Clash of Clans API key or server IP was rejected.',
        this.circuitCooldown403Ms,
      );
    }
    if (response.status === 503) {
      this.openCircuit('API_MAINTENANCE', this.circuitCooldown503Ms);
      throw new CocApiError(
        'API_MAINTENANCE',
        503,
        'Clash of Clans API is currently under maintenance.',
        this.circuitCooldown503Ms,
      );
    }
    if (response.status === 429) {
      throw new CocApiError('API_RATE_LIMITED', 429, 'Clash of Clans API rate limit exceeded.');
    }
    if (!response.ok) {
      throw new CocApiError(
        'API_UPSTREAM_ERROR',
        502,
        `Clash of Clans API returned HTTP ${response.status}.`,
      );
    }

    const clan = (await response.json()) as CocApiClanProfile;
    const ttlMs = parseCacheControlMaxAgeMs(
      response.headers.get('cache-control'),
      this.defaultCacheTtlMs,
    );
    const expiresAt = this.nowFn() + ttlMs;
    if (ttlMs > 0) this.clanCache.set(cacheKey, { data: clan, expiresAt });
    return { clan: structuredClone(clan), cached: false, cacheExpiresAt: expiresAt };
  }

  /** Fetch a clan's current war, gracefully handling private war logs (HTTP 403 accessDenied). */
  async fetchClanCurrentWar(rawTag: string): Promise<FetchClanWarResult> {
    if (!this.apiKey) {
      throw new CocApiError(
        'API_NOT_CONFIGURED',
        503,
        'Official Clash of Clans API key is not configured on this server.',
      );
    }
    const tag = normalizeTag(rawTag);
    if (!tag) {
      throw new CocApiError('INVALID_TAG', 400, `Invalid Clash of Clans clan tag: ${rawTag}`);
    }
    const cacheKey = `war:${tag}`;
    const now = this.nowFn();
    const hit = this.clanCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      const val = hit.data as { war: CocApiCurrentWar | null; privateWarLog: boolean };
      return {
        war: structuredClone(val.war),
        privateWarLog: val.privateWarLog,
        cached: true,
        cacheExpiresAt: hit.expiresAt,
      };
    }

    this.assertCircuitClosed();
    await this.acquireToken();

    const url = `${this.baseUrl}/clans/${encodeURIComponent(tag)}/currentwar`;
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${this.apiKey}`, Accept: 'application/json' },
      });
    } catch {
      throw new CocApiError('API_UPSTREAM_ERROR', 502, 'Could not reach the Clash of Clans API.');
    }

    if (response.status === 403) {
      const errBody = (await response.json().catch(() => null)) as { reason?: string } | null;
      // Supercell returns 403 { reason: "accessDenied" } when a clan's war log is private
      if (errBody?.reason === 'accessDenied') {
        const expiresAt = this.nowFn() + 120_000;
        this.clanCache.set(cacheKey, { data: { war: null, privateWarLog: true }, expiresAt });
        return { war: null, privateWarLog: true, cached: false, cacheExpiresAt: expiresAt };
      }
      this.openCircuit('API_KEY_REJECTED', this.circuitCooldown403Ms);
      throw new CocApiError(
        'API_KEY_REJECTED',
        503,
        'Clash of Clans API key or server IP was rejected.',
        this.circuitCooldown403Ms,
      );
    }
    if (response.status === 404) {
      throw new CocApiError('PLAYER_NOT_FOUND', 404, `No Clash of Clans clan found for tag ${tag}.`);
    }
    if (!response.ok) {
      throw new CocApiError(
        'API_UPSTREAM_ERROR',
        502,
        `Clash of Clans API returned HTTP ${response.status}.`,
      );
    }

    const war = (await response.json()) as CocApiCurrentWar;
    const ttlMs = parseCacheControlMaxAgeMs(
      response.headers.get('cache-control'),
      this.defaultCacheTtlMs,
    );
    const expiresAt = this.nowFn() + ttlMs;
    if (ttlMs > 0) {
      this.clanCache.set(cacheKey, { data: { war, privateWarLog: false }, expiresAt });
    }
    return { war: structuredClone(war), privateWarLog: false, cached: false, cacheExpiresAt: expiresAt };
  }

  private async executeFetchWithRetry(tag: string): Promise<FetchPlayerResult> {
    const encodedTag = encodeURIComponent(tag);
    const url = `${this.baseUrl}/players/${encodedTag}`;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      this.assertCircuitClosed();
      await this.acquireToken();

      let response: Response;
      try {
        response = await this.fetchFn(url, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: 'application/json',
          },
        });
      } catch {
        this.consecutiveFailures += 1;
        this.lastError = 'API_UPSTREAM_ERROR';
        if (attempt < this.maxRetries) {
          const delay = computeBackoffMs(
            this.consecutiveFailures,
            undefined,
            this.backoffBaseMs,
            this.backoffMaxMs,
          );
          await this.sleepFn(delay);
          continue;
        }
        throw new CocApiError(
          'API_UPSTREAM_ERROR',
          502,
          'Could not reach the Clash of Clans API.',
        );
      }

      if (response.status === 200) {
        const rawJson: unknown = await response.json().catch(() => null);
        const player = parseApiPlayer(rawJson);
        if (!player) {
          this.lastError = 'API_UPSTREAM_ERROR';
          throw new CocApiError(
            'API_UPSTREAM_ERROR',
            502,
            'Clash of Clans API returned an unexpected player payload.',
          );
        }

        const now = this.nowFn();
        const ttlMs = parseCacheControlMaxAgeMs(
          response.headers.get('cache-control'),
          this.defaultCacheTtlMs,
        );
        const cacheExpiresAt = now + ttlMs;
        if (ttlMs > 0) {
          this.cache.set(tag, { player, expiresAt: cacheExpiresAt });
        } else {
          this.cache.delete(tag);
        }

        this.consecutiveFailures = 0;
        this.circuitOpenUntil = null;
        this.circuitErrorCode = null;
        this.lastError = null;

        return { player, cached: false, cacheExpiresAt };
      }

      if (response.status === 404) {
        throw new CocApiError(
          'PLAYER_NOT_FOUND',
          404,
          `No Clash of Clans player found for tag ${tag}.`,
        );
      }

      if (response.status === 403) {
        this.openCircuit('API_KEY_REJECTED', this.circuitCooldown403Ms);
        throw new CocApiError(
          'API_KEY_REJECTED',
          503,
          'Clash of Clans API key or server IP was rejected.',
          this.circuitCooldown403Ms,
        );
      }

      if (response.status === 503) {
        const retrySec = parseRetryAfterSec(response.headers.get('retry-after'), this.nowFn());
        const cooldownMs = retrySec ? Math.max(retrySec * 1000, this.circuitCooldown503Ms) : this.circuitCooldown503Ms;
        this.openCircuit('API_MAINTENANCE', cooldownMs);
        throw new CocApiError(
          'API_MAINTENANCE',
          503,
          'Clash of Clans API is currently under maintenance.',
          cooldownMs,
        );
      }

      if (response.status === 429 || response.status >= 500) {
        this.consecutiveFailures += 1;
        const retrySec = parseRetryAfterSec(response.headers.get('retry-after'), this.nowFn());
        const backoffMs = computeBackoffMs(
          this.consecutiveFailures,
          retrySec,
          this.backoffBaseMs,
          this.backoffMaxMs,
        );
        this.lastError = response.status === 429 ? 'API_RATE_LIMITED' : 'API_UPSTREAM_ERROR';

        if (attempt < this.maxRetries) {
          await this.sleepFn(backoffMs);
          continue;
        }

        if (response.status === 429) {
          throw new CocApiError(
            'API_RATE_LIMITED',
            429,
            'Clash of Clans API rate limit exceeded. Please try again shortly.',
            backoffMs,
          );
        }
        throw new CocApiError(
          'API_UPSTREAM_ERROR',
          502,
          `Clash of Clans API returned HTTP ${response.status}.`,
          backoffMs,
        );
      }

      this.lastError = 'API_UPSTREAM_ERROR';
      throw new CocApiError(
        'API_UPSTREAM_ERROR',
        502,
        `Clash of Clans API returned HTTP ${response.status}.`,
      );
    }

    throw new CocApiError('API_UPSTREAM_ERROR', 502, 'Clash of Clans API request failed.');
  }
}
