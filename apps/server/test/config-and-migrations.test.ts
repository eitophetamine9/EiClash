import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { resolveMigrationsDir, runMigrations } from '../src/db/migrate';
import { buildPoolConfig, isNeonConnectionString } from '../src/db/pool';

describe('server config loading', () => {
  it('enforces required production secrets and enables secure cookies', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET/);
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        SESSION_SECRET: 'a'.repeat(32),
      }),
    ).toThrow(/DATABASE_URL/);

    const prod = loadConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: 'a'.repeat(32),
      DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
      CORS_ORIGIN: 'https://a.example.com, https://b.example.com',
      TRUST_PROXY: 'true',
    });
    expect(prod.cookieSecure).toBe(true);
    expect(prod.corsOrigin).toEqual(['https://a.example.com', 'https://b.example.com']);
    expect(prod.trustProxy).toBe(true);
  });

  it('allows COOKIE_SECURE=true in development and parses custom PORT', () => {
    const dev = loadConfig({
      NODE_ENV: 'development',
      PORT: '4001',
      COOKIE_SECURE: 'true',
      AUTO_MIGRATE: 'false',
      COC_API_KEY: 'secret-token',
      COC_API_MAX_RPS: '5',
    });
    expect(dev.port).toBe(4001);
    expect(dev.cookieSecure).toBe(true);
    expect(dev.autoMigrate).toBe(false);
    expect(dev.cocApiKey).toBe('secret-token');
    expect(dev.cocApiMaxRps).toBe(5);
    expect(dev.cocPollEnabled).toBe(true);

    const noKey = loadConfig({ NODE_ENV: 'development' });
    expect(noKey.cocApiKey).toBeUndefined();
    expect(noKey.cocPollEnabled).toBe(false);
  });
});

describe('SQL migration runner', () => {
  it('locates 001_initial.sql and applies unapplied migrations inside transactions', async () => {
    const dir = resolveMigrationsDir();
    const initialSql = readFileSync(resolve(dir, '001_initial.sql'), 'utf8');
    expect(initialSql).toContain('CREATE TABLE IF NOT EXISTS users');
    expect(initialSql).toContain('CREATE TABLE IF NOT EXISTS sessions');
    expect(initialSql).toContain('CREATE TABLE IF NOT EXISTS villages');
    expect(initialSql).toContain('CREATE TABLE IF NOT EXISTS active_upgrades');

    const executed: string[] = [];
    const appliedSet = new Set<string>();

    const mockClient = {
      async query(sql: string, params?: unknown[]): Promise<Partial<QueryResult>> {
        const trimmed = sql.trim();
        executed.push(trimmed);
        if (trimmed === 'SELECT filename FROM schema_migrations') {
          return { rows: [...appliedSet].map((filename) => ({ filename })) };
        }
        if (trimmed.startsWith('INSERT INTO schema_migrations')) {
          appliedSet.add(String(params?.[0]));
        }
        return { rows: [], rowCount: 0 };
      },
      release() {
        // noop
      },
    } as unknown as PoolClient;

    const mockPool = {
      async connect() {
        return mockClient;
      },
    } as unknown as Pool;

    const firstRun = await runMigrations(mockPool, dir);
    expect(firstRun).toEqual([
      '001_initial.sql',
      '002_api_sync.sql',
      '003_notifications.sql',
      '004_share_links.sql',
      '005_base_layouts.sql',
      '006_player_snapshots.sql',
      '007_public_layouts.sql',
      '008_sync_webhooks.sql',
    ]);
    expect(executed).toContain('BEGIN');
    expect(executed).toContain('COMMIT');

    // Second run is a no-op because 001_initial.sql is already recorded
    const secondRun = await runMigrations(mockPool, dir);
    expect(secondRun).toEqual([]);
  });
});

describe('Neon PostgreSQL pool configuration', () => {
  it('enables TLS and Neon-tuned timeouts automatically for neon.tech URLs', () => {
    const neonUrl =
      'postgresql://neondb_owner:secret@ep-cool-rain-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require';
    expect(isNeonConnectionString(neonUrl)).toBe(true);

    const cfg = buildPoolConfig(neonUrl, {});
    expect(cfg.ssl).toEqual({ rejectUnauthorized: true });
    expect(cfg.max).toBe(10);
    expect(cfg.connectionTimeoutMillis).toBe(15_000);
    expect(cfg.idleTimeoutMillis).toBe(20_000);

    const localUrl = 'postgres://user:pass@localhost:5432/eiclashtracker';
    expect(isNeonConnectionString(localUrl)).toBe(false);
    const localCfg = buildPoolConfig(localUrl, {});
    expect(localCfg.ssl).toBeUndefined();
  });
});
