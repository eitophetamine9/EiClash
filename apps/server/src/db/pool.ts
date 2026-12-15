import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool, type PoolConfig } from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Load `.env` from the current working directory or monorepo root when running
 * via npm workspaces (`apps/server` -> repo root). Never overwrites existing env vars.
 */
export function loadServerEnv(): void {
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../../.env'),
    resolve(__dirname, '../../../../.env'),
  ];
  const seen = new Set<string>();
  for (const filePath of candidates) {
    if (seen.has(filePath) || !existsSync(filePath)) continue;
    seen.add(filePath);
    try {
      process.loadEnvFile?.(filePath);
    } catch {
      // Ignore unreadable or malformed optional .env
    }
  }
}

export function isNeonConnectionString(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    return parsed.hostname.endsWith('.neon.tech') || parsed.hostname === 'neon.tech';
  } catch {
    return connectionString.includes('neon.tech');
  }
}

/**
 * Build a `pg.PoolConfig` tuned for both Neon serverless Postgres (TLS + cold-start
 * connection timeout + shorter idle timeout) and standard local/VPS PostgreSQL.
 */
export function buildPoolConfig(
  connectionString: string,
  env: NodeJS.ProcessEnv = process.env,
): PoolConfig {
  const isNeon = isNeonConnectionString(connectionString);
  let sslMode: string | null = null;
  try {
    sslMode = new URL(connectionString).searchParams.get('sslmode')?.toLowerCase() ?? null;
  } catch {
    sslMode = null;
  }

  const sslDisabled = sslMode === 'disable' || env.PGSSLMODE?.toLowerCase() === 'disable';
  const sslRequired =
    !sslDisabled &&
    (isNeon ||
      sslMode === 'require' ||
      sslMode === 'verify-ca' ||
      sslMode === 'verify-full' ||
      env.PGSSLMODE?.toLowerCase() === 'require');

  const rejectUnauthorized = env.PGSSL_REJECT_UNAUTHORIZED?.toLowerCase() !== 'false';

  const config: PoolConfig = {
    connectionString,
    max: isNeon ? 10 : 20,
    idleTimeoutMillis: isNeon ? 20_000 : 30_000,
    connectionTimeoutMillis: isNeon ? 15_000 : 10_000,
  };

  if (sslRequired) {
    config.ssl = { rejectUnauthorized };
  }

  return config;
}

export function createPostgresPool(
  connectionString: string,
  logger?: { warn?: (obj: unknown, msg?: string) => void },
): Pool {
  const pool = new Pool(buildPoolConfig(connectionString));
  // Neon closes idle pooled connections when scaling to zero; handle 'error' so Node never crashes.
  pool.on('error', (err) => {
    if (logger?.warn) {
      logger.warn({ err }, 'Idle PostgreSQL client disconnected');
    } else {
      console.warn('Idle PostgreSQL client disconnected:', err.message);
    }
  });
  return pool;
}
