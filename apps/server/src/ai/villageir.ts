import {
  absoluteMaxLevel,
  formatDuration,
  formatResource,
  maxLevelAt,
  type Dataset,
  type DatasetItem,
} from '@eiclashtracker/core';
import type { ServerConfig } from '../config';
import {
  MAX_CHAT_HISTORY_TURNS,
  VILLAGEIR_SYSTEM_PROMPT,
  checkAssistantOutput,
  sanitizeText,
} from './guard';

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface VillageChatContext {
  townHall?: number;
  builderHall?: number;
  percent?: number;
  activeTimers?: number;
}

export interface VillagEirReply {
  reply: string;
  provider: 'gemini' | 'groq' | 'openrouter' | 'builtin';
}

function buildContextNote(ctx?: VillageChatContext): string {
  if (!ctx) return '';
  const parts: string[] = [];
  if (typeof ctx.townHall === 'number' && ctx.townHall > 0) parts.push(`TH${ctx.townHall}`);
  if (typeof ctx.builderHall === 'number' && ctx.builderHall > 0) parts.push(`BH${ctx.builderHall}`);
  if (typeof ctx.percent === 'number') parts.push(`${Math.round(ctx.percent * 100)}% maxed`);
  if (typeof ctx.activeTimers === 'number') parts.push(`${ctx.activeTimers} active timers`);
  return parts.length > 0 ? `User village context: ${parts.join(', ')}.` : '';
}

function formatItemCost(cost: Record<string, number>): string {
  const entries = Object.entries(cost).filter(([, amt]) => amt > 0);
  if (entries.length === 0) return 'Free';
  return entries.map(([res, amt]) => `${formatResource(amt)} ${res}`).join(' + ');
}

function findMentionedItem(message: string, dataset: Dataset): DatasetItem | null {
  const lower = message.toLowerCase();
  const candidates = Object.values(dataset.items)
    .filter((item) => item.name.length >= 4 && lower.includes(item.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length);
  return candidates[0] ?? null;
}

export function buildBuiltinClashReply(
  message: string,
  dataset: Dataset,
  ctx?: VillageChatContext,
): string {
  const lower = message.toLowerCase();
  const thMatch = lower.match(/\bth\s*(\d{1,2})\b/);
  const targetTh = thMatch ? Number(thMatch[1]) : ctx?.townHall;

  // 1. Direct dataset lookup if the user named a specific Clash item
  const item = findMentionedItem(message, dataset);
  if (item && /\b(cost|time|max|level|upgrade|unlock|how\s+long|how\s+much|stats?)\b/i.test(lower)) {
    const absMax = absoluteMaxLevel(item);
    const thMax =
      item.village === 'home' && targetTh ? maxLevelAt(dataset, item, targetTh) : absMax;
    const topLvl = item.levels.find((l) => l.level === (thMax > 0 ? thMax : absMax));
    const hallLine =
      item.village === 'home' && targetTh
        ? `At TH${targetTh}, max level is **Lv ${thMax}** (overall max Lv ${absMax}).`
        : `Overall max level is **Lv ${absMax}**.`;
    const topLine = topLvl
      ? ` Reaching Lv ${topLvl.level} costs **${formatItemCost(topLvl.cost)}** and takes **${formatDuration(topLvl.time)}** (before Gold Pass discounts).`
      : '';
    return `${item.name} (${item.village === 'home' ? 'Home Village' : 'Builder Base'}): ${hallLine}${topLine}`;
  }

  // 2. B.O.B / 6th Builder
  if (/\b(b\.?o\.?b|6th\s*builder|sixth\s*builder|otto)\b/i.test(lower)) {
    return (
      'To unlock the **6th Builder (B.O.B Control)** at Builder Hall 9+, finish 4 tasks: ' +
      '(1) Gear up 3 Home Village defenses (Cannon, Archer Tower, Mortar), ' +
      '(2) Upgrade any Builder Base troop to **Lv 18** (Baby Dragon or Power P.E.K.K.A are fastest), ' +
      '(3) Upgrade any Builder Base defense to **Lv 9** (Multi Mortar works great since it also covers the Mortar gear-up), and ' +
      '(4) Reach **45 combined Hero levels** between Battle Machine & Battle Copter (e.g. 23 + 22). Check the **6th Builder** tab in EiClash to track all 4!'
    );
  }

  // 3. Magic Items
  if (/\b(magic\s*item|book\s*of|hammer\s*of|rune\s*of|potion|wall\s*ring)\b/i.test(lower)) {
    return (
      'Best **Magic Item value** tips, Chief:\n' +
      '- **Book / Hammer of Building:** Save for your longest 10–16d upgrades (Clan Castle, Laboratory, Monolith, Eagle/TH weapon, Army Camps).\n' +
      '- **Book of Heroes:** Use on 7–8d Hero levels so you never miss War/CWL.\n' +
      '- **Builder Potions:** Highest value when all 6 builders are busy (saves 54 builder-hours per potion).\n' +
      '- Open the **Magic Items** tab in EiClash to see the exact top-value targets for your village!'
    );
  }

  // 4. Helper Hut
  if (/\b(helper|apprentice|lab\s*assistant)\b/i.test(lower)) {
    return (
      'The **Builder’s Apprentice** and **Lab Assistant** work 1 hour every day at multiplied speed (up to 8× at Lv 8 / 12× at Lv 12). ' +
      'Assign them to your longest bottleneck (like Heroes or Lab troops) and toggle **Daily** in EiClash’s Helper Hut bar. ' +
      'Since Helpers shorten active timers in-game, manually **re-import your village JSON** afterward for exact countdowns.'
    );
  }

  // 5. Ores & Hero Equipment
  if (/\b(ore|shiny|glowy|starry|equipment|fireball|spiky\s*ball|giant\s*arrow|gauntlet|eternal\s*tome)\b/i.test(lower)) {
    return (
      'For **Hero Equipment & Ores**: push to the highest league you can maintain for daily **Star Bonus** Shiny/Glowy Ore, and war back-to-back (even during hero upgrades if your clan allows) for **Starry Ore** on Epic gear. ' +
      'Top value breakpoints are usually **Lv 18** (Common) and **Lv 21 / 24** (Epic) before maxing to Lv 27. Check EiClash’s **Ores & CWL** tab to estimate your days to max!'
    );
  }

  // 6. Attack strategies
  if (/\b(attack|army|armies|strategy|strat|root\s*rider|fireball|e-?drag|lalo|hybrid|bowler|dragon|cwl|war)\b/i.test(lower)) {
    const thLabel = targetTh ? `TH${targetTh}` : 'high Town Halls';
    return (
      `Strong meta attacks for **${thLabel}**:\n` +
      '- **Root Riders + Valkyries / Overgrowth:** High consistency against compact cores.\n' +
      '- **Warden Fireball + Super Witch / Super Bowler:** Huge value when defenses clump within 5.5 tiles.\n' +
      '- **Zap/Clone Dragons or Hydra:** Clean air pathing when Air Defenses & Sweepers line up for Giant Arrow.\n' +
      'Tip: Open EiClash’s **3D Base Builder → Simulate** to preview Fireball blasts, Super Bowler bounces, and E-Drag chains on any layout!'
    );
  }

  // 7. Base building
  if (/\b(base|layout|design|spacing|zap|chain|qr|scenery)\b/i.test(lower)) {
    return (
      'Key **Base Building** fundamentals:\n' +
      '- Leave **2-tile gaps** between key defenses to stop Electro Dragon chains.\n' +
      '- Separate Sweepers, Air Defenses, and Inferno/Scattershots so a single **Zap/EQ** or **5.5-tile Fireball** cannot grab two core defenses.\n' +
      '- Use EiClash’s **3D Base Builder** to toggle DPS heatmaps, Zap clusters, 1-tile chain warnings, and export a scannable **QR code**!'
    );
  }

  // 8. Rushing vs Maxing
  if (/\b(rush|max|priority|upgrade\s+first|what\s+should\s+i\s+upgrade)\b/i.test(lower)) {
    return (
      'Whether **Strategic Rushing** or **Full Maxing**, always prioritize offense first: **Laboratory, Clan Castle, Army Camps, Hero Hall/Blacksmith, and Barracks**, then core defenses (Monolith, Eagle, Scattershots, Infernos, X-Bows). ' +
      'Use the **Advisor** tab in EiClash to switch between Strategic Rush, Balanced, and Full Max rankings!'
    );
  }

  // 9. EiClash sync / export / timers
  if (/\b(export|import|sync|api|timer|re-?import|resync|eiclash)\b/i.test(lower)) {
    return (
      'In **EiClash**, Supercell’s official API only provides hero, troop, spell, pet, and owned equipment levels — it never exposes buildings, walls, traps, or active timers. ' +
      'For accurate timers (especially after Potions or Helper Hut boosts), go to **Clash of Clans → Settings → More Settings → Export village data**, then tap **Resync** in EiClash!'
    );
  }

  // 10. Friendly greeting / general Clash overview
  const thGreet = ctx?.townHall ? ` I see you're rocking **TH${ctx.townHall}**!` : '';
  return (
    `Hey Chief! I'm **VillagEirAI**, your Clash of Clans helper.${thGreet} ` +
    'Ask me about **upgrade costs & times** (name any building, hero, troop, or spell), **attack strategies**, **Magic Item value**, **6th Builder (B.O.B)**, **Hero Equipment & Ores**, **Helper Hut**, or **Base Building**!'
  );
}

async function callGeminiFree(
  apiKey: string,
  model: string,
  message: string,
  history: ChatHistoryTurn[],
  contextNote: string,
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const contents = [
    ...history.map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: sanitizeText(h.content).slice(0, 600) }],
    })),
    {
      role: 'user',
      parts: [{ text: contextNote ? `${contextNote}\n\n${message}` : message }],
    },
  ];

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: VILLAGEIR_SYSTEM_PROMPT }] },
      contents,
      generationConfig: {
        temperature: 0.5,
        maxOutputTokens: 320,
      },
    }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error(`Gemini API HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text.trim()) throw new Error('Gemini returned empty response');
  return text;
}

async function callOpenAiCompatibleFree(
  endpoint: string,
  apiKey: string,
  model: string,
  message: string,
  history: ChatHistoryTurn[],
  contextNote: string,
  extraHeaders?: Record<string, string>,
): Promise<string> {
  const messages = [
    {
      role: 'system',
      content: contextNote ? `${VILLAGEIR_SYSTEM_PROMPT}\n${contextNote}` : VILLAGEIR_SYSTEM_PROMPT,
    },
    ...history.map((h) => ({
      role: h.role,
      content: sanitizeText(h.content).slice(0, 600),
    })),
    { role: 'user', content: message },
  ];

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...(extraHeaders ?? {}),
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.5,
      max_tokens: 320,
    }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error(`AI provider HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = data.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) throw new Error('AI provider returned empty response');
  return text;
}

export async function answerWithVillagEirAI(params: {
  message: string;
  history: ChatHistoryTurn[];
  villageContext?: VillageChatContext;
  config: ServerConfig;
  dataset: Dataset;
}): Promise<VillagEirReply> {
  const { message, history, villageContext, config, dataset } = params;
  const trimmedHistory = history.slice(-MAX_CHAT_HISTORY_TURNS);
  const contextNote = buildContextNote(villageContext);

  if (config.villageirAiApiKey) {
    try {
      if (config.villageirAiProvider === 'gemini') {
        const model = config.villageirAiModel || 'gemini-2.5-flash';
        const raw = await callGeminiFree(
          config.villageirAiApiKey,
          model,
          message,
          trimmedHistory,
          contextNote,
        );
        return { reply: checkAssistantOutput(raw), provider: 'gemini' };
      }
      if (config.villageirAiProvider === 'groq') {
        const model = config.villageirAiModel || 'llama-3.3-70b-versatile';
        const raw = await callOpenAiCompatibleFree(
          'https://api.groq.com/openai/v1/chat/completions',
          config.villageirAiApiKey,
          model,
          message,
          trimmedHistory,
          contextNote,
        );
        return { reply: checkAssistantOutput(raw), provider: 'groq' };
      }
      if (config.villageirAiProvider === 'openrouter') {
        const model = config.villageirAiModel || 'meta-llama/llama-3.3-70b-instruct:free';
        const raw = await callOpenAiCompatibleFree(
          'https://openrouter.ai/api/v1/chat/completions',
          config.villageirAiApiKey,
          model,
          message,
          trimmedHistory,
          contextNote,
          { 'HTTP-Referer': 'https://eiclash-web.onrender.com', 'X-Title': 'EiClash VillagEirAI' },
        );
        return { reply: checkAssistantOutput(raw), provider: 'openrouter' };
      }
    } catch {
      // Fall back seamlessly to built-in zero-cost Clash of Clans assistant
    }
  }

  return {
    reply: checkAssistantOutput(buildBuiltinClashReply(message, dataset, villageContext)),
    provider: 'builtin',
  };
}
