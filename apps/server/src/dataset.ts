import type { Dataset, DiscountConfig, IdMap } from '@eiclashtracker/core';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

export interface LoadedJsonAsset {
  body: Buffer;
  etag: string;
}

export interface DatasetAssets {
  dataset: LoadedJsonAsset;
  parsedDataset: Dataset;
  idMap: LoadedJsonAsset;
  parsedIdMap: IdMap;
  discounts: LoadedJsonAsset;
  parsedDiscounts: DiscountConfig;
}

function resolveDataDir(overrideDir?: string): string {
  if (overrideDir) return overrideDir;

  try {
    const upgradesPath = require.resolve('@eiclashtracker/data/upgrades.json');
    return dirname(upgradesPath);
  } catch {
    // Fall through to filesystem candidates
  }

  const candidates = [
    resolve(__dirname, '../../../packages/data'),
    resolve(__dirname, '../../../../packages/data'),
    resolve(process.cwd(), 'packages/data'),
    resolve(process.cwd(), '../../packages/data'),
  ];

  for (const dir of candidates) {
    if (existsSync(resolve(dir, 'upgrades.json'))) {
      return dir;
    }
  }

  throw new Error(`Could not locate @eiclashtracker/data directory. Checked: ${candidates.join(', ')}`);
}

function loadJsonAsset(filePath: string): LoadedJsonAsset {
  const body = readFileSync(filePath);
  // Validate that the asset is well-formed JSON at startup.
  JSON.parse(body.toString('utf8'));
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 24);
  return {
    body,
    etag: `"${hash}"`,
  };
}

export function loadDatasetAssets(overrideDir?: string): DatasetAssets {
  const dataDir = resolveDataDir(overrideDir);
  const dataset = loadJsonAsset(resolve(dataDir, 'upgrades.json'));
  const parsedDataset = JSON.parse(dataset.body.toString('utf8')) as Dataset;
  const idMap = loadJsonAsset(resolve(dataDir, 'id-map.json'));
  const parsedIdMap = JSON.parse(idMap.body.toString('utf8')) as IdMap;
  const discounts = loadJsonAsset(resolve(dataDir, 'discounts.json'));
  const parsedDiscounts = JSON.parse(discounts.body.toString('utf8')) as DiscountConfig;
  return {
    dataset,
    parsedDataset,
    idMap,
    parsedIdMap,
    discounts,
    parsedDiscounts,
  };
}
