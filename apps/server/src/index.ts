import { Pool } from 'pg';
import { buildApp } from './app';
import { loadConfig } from './config';
import { loadDatasetAssets } from './dataset';
import { MemoryRepository } from './db/memory-repository';
import { runMigrations } from './db/migrate';
import { PostgresRepository } from './db/postgres-repository';
import type { StoreRepository } from './db/repository';

try {
  process.loadEnvFile?.();
} catch {
  // .env is optional when environment variables are supplied by the runtime/container
}

async function start(): Promise<void> {
  const config = loadConfig();
  const assets = loadDatasetAssets();

  let repo: StoreRepository;
  if (config.databaseUrl) {
    const pool = new Pool({ connectionString: config.databaseUrl });
    if (config.autoMigrate) {
      const applied = await runMigrations(pool);
      if (applied.length > 0) {
        console.log(`Applied database migrations: ${applied.join(', ')}`);
      }
    }
    repo = new PostgresRepository(pool);
  } else {
    console.warn(
      'DATABASE_URL is not set — running with in-memory repository (data will not persist across restarts).',
    );
    repo = new MemoryRepository();
  }

  const app = await buildApp({
    config,
    repo,
    assets,
    closeRepoOnShutdown: true,
  });

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'Shutting down server...');
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.log.error(err, 'Error during shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: config.port, host: config.host });
}

start().catch((err) => {
  console.error('Failed to start @eiclashtracker/server:', err);
  process.exit(1);
});
