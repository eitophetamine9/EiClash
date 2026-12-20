import type { FastifyInstance } from 'fastify';
import type { Dataset } from '@eiclashtracker/core';
import type { ServerConfig } from '../config';
import {
  MAX_CHAT_HISTORY_TURNS,
  MAX_CHAT_MESSAGE_LENGTH,
  checkUserInput,
} from '../ai/guard';
import {
  answerWithVillagEirAI,
  type ChatHistoryTurn,
  type VillageChatContext,
} from '../ai/villageir';

interface AiRoutesDeps {
  config: ServerConfig;
  dataset: Dataset;
  nowFn?: () => number;
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;

export function registerAiRoutes(app: FastifyInstance, deps: AiRoutesDeps): void {
  const nowFn = deps.nowFn ?? Date.now;
  const ipHits = new Map<string, number[]>();

  function isRateLimited(ip: string): boolean {
    const now = nowFn();
    const recent = (ipHits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
      ipHits.set(ip, recent);
      return true;
    }
    recent.push(now);
    ipHits.set(ip, recent);
    // Keep map bounded
    if (ipHits.size > 1000) {
      for (const [key, times] of ipHits.entries()) {
        if (times.every((t) => now - t >= RATE_LIMIT_WINDOW_MS)) ipHits.delete(key);
      }
    }
    return false;
  }

  app.post('/api/ai/chat', async (request, reply) => {
    const ip = request.ip || 'unknown';
    if (isRateLimited(ip)) {
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Slow down, Chief! Wait a minute before sending more messages to VillagEirAI.',
      });
    }

    const body = request.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || typeof body.message !== 'string') {
      return reply.code(400).send({
        error: 'BAD_REQUEST',
        message: 'Request body must include a "message" string.',
      });
    }

    if (body.message.length > MAX_CHAT_MESSAGE_LENGTH * 2) {
      return reply.code(400).send({
        error: 'MESSAGE_TOO_LONG',
        message: `Messages must be ${MAX_CHAT_MESSAGE_LENGTH} characters or fewer.`,
      });
    }

    const history: ChatHistoryTurn[] = [];
    if (Array.isArray(body.history)) {
      for (const rawTurn of body.history.slice(-MAX_CHAT_HISTORY_TURNS)) {
        if (
          rawTurn &&
          typeof rawTurn === 'object' &&
          ((rawTurn as { role?: unknown }).role === 'user' ||
            (rawTurn as { role?: unknown }).role === 'assistant') &&
          typeof (rawTurn as { content?: unknown }).content === 'string'
        ) {
          history.push({
            role: (rawTurn as { role: 'user' | 'assistant' }).role,
            content: (rawTurn as { content: string }).content.slice(0, MAX_CHAT_MESSAGE_LENGTH),
          });
        }
      }
    }

    const guard = checkUserInput(body.message, history.length);
    if (!guard.allowed) {
      return reply.code(200).send({
        reply: guard.refusal,
        guarded: true,
        reason: guard.reason,
        provider: 'guard',
      });
    }

    let villageContext: VillageChatContext | undefined;
    if (body.villageContext && typeof body.villageContext === 'object') {
      const vc = body.villageContext as Record<string, unknown>;
      villageContext = {
        townHall: typeof vc.townHall === 'number' ? vc.townHall : undefined,
        builderHall: typeof vc.builderHall === 'number' ? vc.builderHall : undefined,
        percent: typeof vc.percent === 'number' ? vc.percent : undefined,
        activeTimers: typeof vc.activeTimers === 'number' ? vc.activeTimers : undefined,
        leagueTierName:
          typeof vc.leagueTierName === 'string' ? vc.leagueTierName.slice(0, 60) : undefined,
        legacyLeagueName:
          typeof vc.legacyLeagueName === 'string' ? vc.legacyLeagueName.slice(0, 60) : undefined,
        trophies: typeof vc.trophies === 'number' ? vc.trophies : undefined,
        warStars: typeof vc.warStars === 'number' ? vc.warStars : undefined,
        builderCount: typeof vc.builderCount === 'number' ? vc.builderCount : undefined,
        heroesSummary:
          typeof vc.heroesSummary === 'string' ? vc.heroesSummary.slice(0, 140) : undefined,
      };
    }

    const concise = body.concise === true;

    const result = await answerWithVillagEirAI({
      message: guard.sanitized,
      history,
      villageContext,
      concise,
      config: deps.config,
      dataset: deps.dataset,
    });

    return reply.code(200).send({
      reply: result.reply,
      guarded: false,
      provider: result.provider,
    });
  });
}
