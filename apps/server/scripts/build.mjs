import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const serverRoot = resolve(__dirname, '..');
const distDir = resolve(serverRoot, 'dist');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

const sharedOptions = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: true,
  packages: 'external',
  // Bundle workspace TypeScript packages so Node can run dist without tsx
  external: [
    'fastify',
    '@fastify/cookie',
    '@fastify/cors',
    'pg',
    'pg-native',
    'web-push',
    'nodemailer',
    'undici',
  ],
};

await build({
  ...sharedOptions,
  packages: undefined,
  entryPoints: {
    index: resolve(serverRoot, 'src/index.ts'),
    'migrate-cli': resolve(serverRoot, 'src/db/migrate-cli.ts'),
  },
  outdir: distDir,
});

cpSync(
  resolve(serverRoot, 'src/db/migrations'),
  resolve(distDir, 'migrations'),
  { recursive: true },
);

console.log('Built @eiclashtracker/server to dist/');
