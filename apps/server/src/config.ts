export const SERVER_VERSION = '0.2.0';
export const SESSION_COOKIE_NAME = 'eict_session';

const DEFAULT_DEV_SESSION_SECRET = 'dev-only-insecure-session-secret-change-in-production';
const DEFAULT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface ServerConfig {
  port: number;
  host: string;
  nodeEnv: string;
  databaseUrl: string | undefined;
  /** Optional direct (non-pooler) Neon connection string used for running SQL migrations. */
  databaseUrlUnpooled: string | undefined;
  sessionSecret: string;
  sessionTtlMs: number;
  corsOrigin: string | string[] | boolean;
  cookieSecure: boolean;
  autoMigrate: boolean;
  logLevel: string;
  trustProxy: boolean;
  cocApiKey: string | undefined;
  cocProxyUrl: string | undefined;
  cocApiBaseUrl: string;
  cocApiMaxRps: number;
  cocPollEnabled: boolean;
  vapidPublicKey: string | undefined;
  vapidPrivateKey: string | undefined;
  vapidSubject: string | undefined;
  smtpHost: string | undefined;
  smtpPort: number;
  smtpUser: string | undefined;
  smtpPass: string | undefined;
  smtpFrom: string | undefined;
  notificationsPollEnabled: boolean;
  villageirAiProvider: 'gemini' | 'groq' | 'openrouter';
  villageirAiApiKey: string | undefined;
  villageirAiModel: string | undefined;
}

function parsePort(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT value: ${raw}`);
  }
  return parsed;
}

function parseCorsOrigin(raw: string | undefined): string | string[] | boolean {
  if (!raw || raw.trim() === '') return 'http://localhost:5173';
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  const parts = trimmed
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (parts.length === 0) return 'http://localhost:5173';
  return parts.length === 1 ? parts[0]! : parts;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const nodeEnv = env.NODE_ENV?.trim() || 'development';
  const isProd = nodeEnv === 'production';

  const rawSecret = env.SESSION_SECRET?.trim();
  if (isProd && (!rawSecret || rawSecret.length < 32)) {
    throw new Error('SESSION_SECRET must be set to at least 32 characters in production.');
  }

  const databaseUrl = env.DATABASE_URL?.trim() || undefined;
  const databaseUrlUnpooled =
    env.DATABASE_URL_UNPOOLED?.trim() || env.DIRECT_URL?.trim() || undefined;
  if (isProd && !databaseUrl) {
    throw new Error('DATABASE_URL must be set in production.');
  }

  const cookieSecure = isProd || env.COOKIE_SECURE?.trim().toLowerCase() === 'true';

  const rawTtlDays = env.SESSION_TTL_DAYS?.trim();
  const ttlDays = rawTtlDays ? Number(rawTtlDays) : NaN;
  const sessionTtlMs =
    Number.isFinite(ttlDays) && ttlDays > 0
      ? Math.round(ttlDays * 24 * 60 * 60 * 1000)
      : DEFAULT_SESSION_TTL_MS;

  const cocApiKey = env.COC_API_KEY?.trim() || undefined;
  const cocProxyUrl = env.COC_PROXY_URL?.trim() || undefined;
  const cocApiBaseUrl = (env.COC_API_BASE_URL?.trim() || 'https://api.clashofclans.com/v1').replace(/\/+$/, '');
  const rawMaxRps = env.COC_API_MAX_RPS?.trim();
  const parsedMaxRps = rawMaxRps ? Number(rawMaxRps) : NaN;
  const cocApiMaxRps = Number.isFinite(parsedMaxRps) && parsedMaxRps > 0 ? parsedMaxRps : 10;
  const rawPollEnabled = env.COC_POLL_ENABLED?.trim().toLowerCase();
  const cocPollEnabled =
    rawPollEnabled === 'true'
      ? true
      : rawPollEnabled === 'false'
        ? false
        : Boolean(cocApiKey);

  const vapidPublicKey = env.VAPID_PUBLIC_KEY?.trim() || undefined;
  const vapidPrivateKey = env.VAPID_PRIVATE_KEY?.trim() || undefined;
  const vapidSubject = env.VAPID_SUBJECT?.trim() || undefined;

  const smtpHost = env.SMTP_HOST?.trim() || undefined;
  const rawSmtpPort = env.SMTP_PORT?.trim();
  const parsedSmtpPort = rawSmtpPort ? Number.parseInt(rawSmtpPort, 10) : NaN;
  const smtpPort =
    Number.isFinite(parsedSmtpPort) && parsedSmtpPort >= 1 && parsedSmtpPort <= 65535
      ? parsedSmtpPort
      : 587;
  const smtpUser = env.SMTP_USER?.trim() || undefined;
  const smtpPass = env.SMTP_PASS?.trim() || undefined;
  const smtpFrom = env.SMTP_FROM?.trim() || undefined;

  const rawNotificationsPoll = env.NOTIFICATIONS_POLL_ENABLED?.trim().toLowerCase();
  const notificationsPollEnabled =
    rawNotificationsPoll === 'false' ? false : true;

  const rawAiProvider = env.VILLAGEIR_AI_PROVIDER?.trim().toLowerCase();
  const villageirAiProvider: 'gemini' | 'groq' | 'openrouter' =
    rawAiProvider === 'groq' || rawAiProvider === 'openrouter' ? rawAiProvider : 'gemini';
  const villageirAiApiKey = env.VILLAGEIR_AI_API_KEY?.trim() || undefined;
  const villageirAiModel = env.VILLAGEIR_AI_MODEL?.trim() || undefined;

  return {
    port: parsePort(env.PORT, 3001),
    host: env.HOST?.trim() || '0.0.0.0',
    nodeEnv,
    databaseUrl,
    databaseUrlUnpooled,
    sessionSecret: rawSecret || DEFAULT_DEV_SESSION_SECRET,
    sessionTtlMs,
    corsOrigin: parseCorsOrigin(env.CORS_ORIGIN),
    cookieSecure,
    autoMigrate: env.AUTO_MIGRATE?.trim().toLowerCase() !== 'false',
    logLevel: env.LOG_LEVEL?.trim() || (nodeEnv === 'test' ? 'silent' : 'info'),
    trustProxy: env.TRUST_PROXY?.trim().toLowerCase() === 'true',
    cocApiKey,
    cocProxyUrl,
    cocApiBaseUrl,
    cocApiMaxRps,
    cocPollEnabled,
    vapidPublicKey,
    vapidPrivateKey,
    vapidSubject,
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpFrom,
    notificationsPollEnabled,
    villageirAiProvider,
    villageirAiApiKey,
    villageirAiModel,
  };
}
