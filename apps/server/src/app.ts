import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { CocApiClient } from './coc/client';
import { loadConfig, type ServerConfig } from './config';
import { loadDatasetAssets, type DatasetAssets } from './dataset';
import type { StoreRepository } from './db/repository';
import { NotificationChannels } from './notifications/channels';
import { registerAiRoutes } from './routes/ai';
import { registerAuthRoutes } from './routes/auth';
import { registerClanRoutes } from './routes/clan';
import { registerHealthAndDatasetRoutes } from './routes/health-dataset';
import { registerLayoutRoutes } from './routes/layouts';
import { registerNotificationRoutes } from './routes/notifications';
import { registerShareRoutes } from './routes/shares';
import { registerSyncRoutes } from './routes/sync';
import { registerVillageRoutes } from './routes/villages';

export interface BuildAppOptions {
  config?: ServerConfig;
  repo: StoreRepository;
  assets?: DatasetAssets;
  cocClient?: CocApiClient;
  notificationChannels?: NotificationChannels;
  nowFn?: () => number;
  closeRepoOnShutdown?: boolean;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const config = options.config ?? loadConfig();
  const assets = options.assets ?? loadDatasetAssets();

  const app = Fastify({
    logger:
      config.logLevel === 'silent'
        ? false
        : {
            level: config.logLevel,
          },
    trustProxy: config.trustProxy,
    bodyLimit: 4 * 1024 * 1024, // 4 MiB to comfortably support large village migration batches
  });

  await app.register(cors, {
    origin: config.corsOrigin,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(cookie);

  const cocClient =
    options.cocClient ??
    new CocApiClient({
      apiKey: config.cocApiKey,
      proxyUrl: config.cocProxyUrl,
      baseUrl: config.cocApiBaseUrl,
      maxRps: config.cocApiMaxRps,
      nowFn: options.nowFn,
    });

  const notificationChannels =
    options.notificationChannels ?? new NotificationChannels({ config });

  registerHealthAndDatasetRoutes(app, { repo: options.repo, assets });
  registerAuthRoutes(app, { repo: options.repo, config });
  registerVillageRoutes(app, {
    repo: options.repo,
    config,
    dataset: assets.parsedDataset,
    discounts: assets.parsedDiscounts,
    nowFn: options.nowFn,
  });
  registerShareRoutes(app, { repo: options.repo, config });
  registerLayoutRoutes(app, { repo: options.repo, config });
  registerSyncRoutes(app, {
    repo: options.repo,
    config,
    cocClient,
    dataset: assets.parsedDataset,
    idMap: assets.parsedIdMap,
    nowFn: options.nowFn,
  });
  registerNotificationRoutes(app, {
    repo: options.repo,
    config,
    channels: notificationChannels,
  });
  registerAiRoutes(app, {
    config,
    dataset: assets.parsedDataset,
    nowFn: options.nowFn,
  });
  registerClanRoutes(app, { cocClient });

  app.setErrorHandler((err, _request, reply) => {
    const fastifyErr = err as { statusCode?: number; code?: string; message?: string };
    const statusCode =
      typeof fastifyErr.statusCode === 'number' && fastifyErr.statusCode >= 400
        ? fastifyErr.statusCode
        : 500;

    if (statusCode >= 500) {
      app.log.error(err);
      return reply.code(500).send({
        error: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred.',
      });
    }

    return reply.code(statusCode).send({
      error: fastifyErr.code ?? 'BAD_REQUEST',
      message: fastifyErr.message ?? 'Request failed.',
    });
  });

  if (options.closeRepoOnShutdown) {
    app.addHook('onClose', async () => {
      await options.repo.close();
    });
  }

  return app;
}
