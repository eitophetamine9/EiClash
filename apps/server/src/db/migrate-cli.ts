import { runMigrations } from './migrate';
import { createPostgresPool, loadServerEnv } from './pool';

loadServerEnv();

async function main(): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL_UNPOOLED?.trim() ||
    process.env.DIRECT_URL?.trim() ||
    process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('DATABASE_URL (or DATABASE_URL_UNPOOLED) environment variable is required to run migrations.');
    process.exitCode = 1;
    return;
  }

  const pool = createPostgresPool(databaseUrl);
  try {
    const applied = await runMigrations(pool);
    if (applied.length === 0) {
      console.log('Database schema is already up to date.');
    } else {
      console.log(`Applied migrations: ${applied.join(', ')}`);
    }
  } finally {
    await pool.end();
  }
}

void main();
