import {
  computeBackoffMs,
  computeNextPollAt,
  mergeApiPlayer,
  type Dataset,
} from '@eiclashtracker/core';
import type { StoreRepository } from '../db/repository';
import { CocApiError, type CocApiClient } from './client';

export interface PollerLogger {
  info?: (obj: unknown, msg?: string) => void;
  warn?: (obj: unknown, msg?: string) => void;
  error?: (obj: unknown, msg?: string) => void;
}

export interface CocPollerOptions {
  repo: StoreRepository;
  cocClient: CocApiClient;
  dataset: Dataset;
  batchLimit?: number;
  intervalMs?: number;
  nowFn?: () => number;
  logger?: PollerLogger;
}

export interface PollCycleResult {
  processed: number;
  succeeded: number;
  failed: number;
  skippedCircuitOpen: boolean;
}

const DEFAULT_BATCH_LIMIT = 25;
const DEFAULT_INTERVAL_MS = 60_000;

export class CocPoller {
  private readonly repo: StoreRepository;
  private readonly cocClient: CocApiClient;
  private readonly dataset: Dataset;
  private readonly batchLimit: number;
  private readonly intervalMs: number;
  private readonly nowFn: () => number;
  private readonly logger: PollerLogger | undefined;

  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private readonly consecutiveFailures = new Map<string, number>();

  constructor(options: CocPollerOptions) {
    this.repo = options.repo;
    this.cocClient = options.cocClient;
    this.dataset = options.dataset;
    this.batchLimit = options.batchLimit ?? DEFAULT_BATCH_LIMIT;
    this.intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.logger = options.logger;
  }

  start(): void {
    if (this.timer !== null || !this.cocClient.isConfigured()) return;
    this.timer = setInterval(() => {
      void this.runPollCycle();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runPollCycle(nowOverride?: number): Promise<PollCycleResult> {
    if (this.running) {
      return { processed: 0, succeeded: 0, failed: 0, skippedCircuitOpen: false };
    }

    if (!this.cocClient.isConfigured()) {
      return { processed: 0, succeeded: 0, failed: 0, skippedCircuitOpen: false };
    }

    const status = this.cocClient.getStatus();
    if (status.circuitOpenUntil !== null) {
      return { processed: 0, succeeded: 0, failed: 0, skippedCircuitOpen: true };
    }

    this.running = true;
    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    let skippedCircuitOpen = false;

    try {
      const now = nowOverride ?? this.nowFn();
      const targets = await this.repo.listDuePollTargets(now, this.batchLimit);

      for (const target of targets) {
        const currentStatus = this.cocClient.getStatus();
        if (currentStatus.circuitOpenUntil !== null) {
          skippedCircuitOpen = true;
          break;
        }

        processed += 1;
        const key = `${target.userId}\0${target.villageId}`;

        try {
          const { player } = await this.cocClient.fetchPlayer(target.playerTag);
          const { village } = mergeApiPlayer(target.record.village, player, this.dataset, now);
          await this.repo.upsertVillage(target.userId, target.villageId, village);
          const nextPoll = computeNextPollAt(village, this.dataset, now);
          await this.repo.updatePollSchedule(
            target.userId,
            target.villageId,
            nextPoll?.at ?? null,
            now,
            null,
          );
          this.consecutiveFailures.delete(key);
          succeeded += 1;
        } catch (err) {
          failed += 1;
          const prevFailures = this.consecutiveFailures.get(key) ?? 0;
          const nextFailures = prevFailures + 1;
          this.consecutiveFailures.set(key, nextFailures);

          if (err instanceof CocApiError) {
            const retryAfterSec = err.retryAfterMs ? Math.ceil(err.retryAfterMs / 1000) : undefined;
            const backoffMs =
              err.code === 'API_KEY_REJECTED' || err.code === 'API_MAINTENANCE'
                ? (err.retryAfterMs ?? computeBackoffMs(nextFailures))
                : computeBackoffMs(nextFailures, retryAfterSec);

            await this.repo.updatePollSchedule(
              target.userId,
              target.villageId,
              now + backoffMs,
              undefined,
              err.code,
            );

            this.logger?.warn?.(
              { villageId: target.villageId, code: err.code, backoffMs },
              'Background CoC API poll failed',
            );

            if (err.code === 'API_KEY_REJECTED' || err.code === 'API_MAINTENANCE') {
              skippedCircuitOpen = true;
              break;
            }
          } else {
            const backoffMs = computeBackoffMs(nextFailures);
            await this.repo.updatePollSchedule(
              target.userId,
              target.villageId,
              now + backoffMs,
              undefined,
              'API_UPSTREAM_ERROR',
            );
            this.logger?.error?.(
              { villageId: target.villageId, err },
              'Unexpected error during background CoC API poll',
            );
          }
        }
      }
    } finally {
      this.running = false;
    }

    return { processed, succeeded, failed, skippedCircuitOpen };
  }
}
