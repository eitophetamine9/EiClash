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
  detectConciseRequest,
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
  leagueTierName?: string;
  legacyLeagueName?: string;
  trophies?: number;
  warStars?: number;
  builderCount?: number;
  heroesSummary?: string;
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
  if (typeof ctx.builderCount === 'number' && ctx.builderCount > 0) parts.push(`${ctx.builderCount} builders`);
  if (typeof ctx.activeTimers === 'number') parts.push(`${ctx.activeTimers} active timers`);
  if (ctx.leagueTierName) parts.push(`Ranked: ${ctx.leagueTierName}`);
  else if (ctx.legacyLeagueName) parts.push(`League: ${ctx.legacyLeagueName}`);
  if (typeof ctx.trophies === 'number' && ctx.trophies > 0) parts.push(`${ctx.trophies} trophies`);
  if (typeof ctx.warStars === 'number' && ctx.warStars > 0) parts.push(`${ctx.warStars} war stars`);
  if (ctx.heroesSummary) parts.push(`Heroes: ${ctx.heroesSummary}`);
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

/** Condenses a previous multi-sentence or bulleted assistant reply into a tight TL;DR. */
export function condensePreviousReply(previousReply: string): string {
  const clean = previousReply.trim();
  const lines = clean
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const bullets = lines.filter((l) => l.startsWith('- ') || l.startsWith('• '));
  if (bullets.length >= 2) {
    const condensed = bullets.slice(0, 3).map((b) => {
      const stripped = b.replace(/^[-•]\s*/, '');
      const firstSentence = stripped.split(/(?<=[.!])\s+/)[0] ?? stripped;
      return `- ${firstSentence.length > 88 ? `${firstSentence.slice(0, 85).trimEnd()}…` : firstSentence}`;
    });
    return condensed.join('\n');
  }

  const sentences = clean
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length === 0) return clean;
  const first = sentences[0]!;
  if (first.length >= 90 || sentences.length === 1) {
    return first.length > 210 ? `${first.slice(0, 207).trimEnd()}…` : first;
  }
  const combined = `${first} ${sentences[1]!}`;
  return combined.length > 230 ? first : combined;
}

function isPureShortenFollowUp(message: string): boolean {
  if (!detectConciseRequest(message)) return false;
  // Strip common brevity/filler words; if almost nothing topic-specific remains, user wants previous answer shortened.
  const remainder = message
    .toLowerCase()
    .replace(
      /\b(please|pls|can|could|you|make|keep|give|me|a|an|the|it|that|this|your|answer|reply|response|shorter|short|brief|briefly|concise|tldr|tl;dr|too|long|summarize|summary|in|1|one|2|two|sentence|sentences|quick|bullet|bullets|points|only|fewer|words|less|text|cut|down|simpler|be|more)\b/g,
      ' ',
    )
    .replace(/[^a-z0-9]/g, ' ')
    .trim();
  return remainder.length < 3;
}

export function buildBuiltinClashReply(
  message: string,
  dataset: Dataset,
  ctx?: VillageChatContext,
  history: ChatHistoryTurn[] = [],
  concise = false,
): string {
  const wantsShort = concise || detectConciseRequest(message);

  // 0. If user asked to shorten the previous answer ("shorter", "make it shorter", "tldr", etc.)
  if (isPureShortenFollowUp(message)) {
    const lastAssistant = [...history].reverse().find((t) => t.role === 'assistant');
    if (lastAssistant) {
      return condensePreviousReply(lastAssistant.content);
    }
    return 'Got it, Chief — I will keep my Clash of Clans answers short and straight to the point! What do you need help with?';
  }

  const lower = message.toLowerCase();
  const thMatch = lower.match(/\bth\s*(\d{1,2})\b/);
  const targetTh = thMatch ? Number(thMatch[1]) : ctx?.townHall;
  const pick = (detailed: string, short: string) => (wantsShort ? short : detailed);

  // 1. Direct dataset lookup if the user named a specific Clash item
  const item = findMentionedItem(message, dataset);
  if (
    item &&
    (/\b(cost|time|max|level|upgrade|unlock|how\s+long|how\s+much|stats?|info|about|worth|tell\s+me)\b/i.test(
      lower,
    ) ||
      lower.split(/\s+/).length <= 5)
  ) {
    const absMax = absoluteMaxLevel(item);
    const thMax =
      item.village === 'home' && targetTh ? maxLevelAt(dataset, item, targetTh) : absMax;
    const topLvl = item.levels.find((l) => l.level === (thMax > 0 ? thMax : absMax));
    const hallTag = item.village === 'home' && targetTh ? `TH${targetTh}` : item.village === 'home' ? 'Home' : 'Builder Base';
    if (wantsShort) {
      const costBit = topLvl ? ` · ${formatItemCost(topLvl.cost)}, ${formatDuration(topLvl.time)}` : '';
      return `**${item.name}** (${hallTag}): max **Lv ${thMax > 0 ? thMax : absMax}**${absMax > thMax && thMax > 0 ? ` (overall Lv ${absMax})` : ''}${costBit}.`;
    }
    const hallLine =
      item.village === 'home' && targetTh
        ? `At TH${targetTh}, max level is **Lv ${thMax}** (overall max Lv ${absMax}).`
        : `Overall max level is **Lv ${absMax}**.`;
    const topLine = topLvl
      ? ` Reaching Lv ${topLvl.level} costs **${formatItemCost(topLvl.cost)}** and takes **${formatDuration(topLvl.time)}** (before Gold Pass discounts).`
      : '';
    return `${item.name} (${item.village === 'home' ? 'Home Village' : 'Builder Base'}): ${hallLine}${topLine}`;
  }

  // 2. Ranked Battles & Legacy Leagues
  if (/\b(ranked|league\s*tier|skeleton\s*league|barbarian\s*league|dragon\s*league|electro\s*league|legacy\s*rank|legend\s*league|troph(y|ies)|rank)\b/i.test(lower)) {
    return pick(
      'Clash of Clans **Ranked Battles** uses a 34-tier weekly league ladder: **Skeleton (1–3) → Barbarian (4–6) → Archer (7–9) → Wizard (10–12) → Valkyrie (13–15) → Witch (16–18) → Golem (19–21) → P.E.K.K.A (22–24) → Titan (25–27) → Dragon (28–30) → Electro (31–33) → Legend (III–I)**.\n' +
        'Higher tiers boost your daily Star Bonus **Shiny & Glowy Ore**. Check EiClash’s **Rank & Loadout** tab to see both your live Ranked Battles tier and your classic Legacy Rank!',
      '**Ranked Battles** runs 34 tiers: Skeleton → Barbarian → Archer → Wizard → Valkyrie → Witch → Golem → P.E.K.K.A → Titan → Dragon → Electro → Legend. Higher tiers give better daily Ore Star Bonus!',
    );
  }

  // 3. Hero Hall, Minion Prince & 5 Heroes
  if (/\b(minion\s*prince|hero\s*hall|hero\s*order|which\s*hero|heroes)\b/i.test(lower)) {
    return pick(
      'With **Hero Hall**, you can own all 5 Home Heroes (**Barbarian King, Archer Queen, Grand Warden, Royal Champion, Minion Prince**) while bringing 4 into battle — keeping 1 hero upgrading without hurting your army!\n' +
        '- **Upgrade priority:** Grand Warden & Royal Champion first (biggest army impact), then Archer Queen, then Minion Prince (amazing in air attacks) & Barbarian King.\n' +
        '- Tip: Use the **Custom Planner** tab to total exact Dark Elixir & hero days for your next levels!',
      '**Hero priority:** Grand Warden & Royal Champion first → Archer Queen → Minion Prince (great for air) & King. Rotate your 5th Hero Hall slot while upgrading!',
    );
  }

  // 4. Hero Pets
  if (/\b(pet|pets|spirit\s*fox|phoenix|diggy|frosty|angry\s*jelly|unicorn|sneezy|poison\s*lizard|owl|yak|lassi|l\.a\.s\.s\.i)\b/i.test(lower)) {
    return pick(
      'Best **Hero Pet pairings** in the current meta:\n' +
        '- **Royal Champion:** **Spirit Fox** (invis cycle — S-tier) or **Phoenix**.\n' +
        '- **Archer Queen:** **Unicorn** (sustain) or **Frosty**.\n' +
        '- **Grand Warden:** **Angry Jelly** (for Fireball pathing), **Diggy**, **Frosty**, or **Electro Owl** (air).\n' +
        '- **Barbarian King:** **Phoenix** (extra rage life) or **Frosty**.\n' +
        '- **Minion Prince:** **Phoenix**, **Electro Owl**, or **Angry Jelly**.',
      '**Top Pet pairs:** RC → Spirit Fox · Queen → Unicorn · King → Phoenix · Warden → Angry Jelly / Frosty · Minion Prince → Phoenix / Owl.',
    );
  }

  // 5. B.O.B / 6th Builder
  if (/\b(b\.?o\.?b|6th\s*builder|sixth\s*builder|otto)\b/i.test(lower)) {
    return pick(
      'To unlock the **6th Builder (B.O.B Control)** at Builder Hall 9+, finish 4 tasks:\n' +
        '1. Gear up 3 Home defenses (Cannon, Archer Tower, Mortar).\n' +
        '2. Upgrade any Builder Base troop to **Lv 18** (Baby Dragon or Power P.E.K.K.A).\n' +
        '3. Upgrade any Builder Base defense to **Lv 9** (Multi Mortar also covers the gear-up).\n' +
        '4. Reach **45 combined Hero levels** (Battle Machine + Battle Copter, e.g. 23 + 22). Track all 4 in EiClash’s Builder Base tab!',
      '**6th Builder (B.O.B) at BH9+:** 3 Home gear-ups + 1 BB troop Lv 18 + 1 BB defense Lv 9 (Multi Mortar) + 45 combined BB Hero levels.',
    );
  }

  // 6. Magic Items
  if (/\b(magic\s*item|book\s*of|hammer\s*of|rune\s*of|potion|wall\s*ring|raid\s*medals?|cwl\s*medals?)\b/i.test(lower)) {
    return pick(
      'Best **Magic Item & Medal value**, Chief:\n' +
        '- **Book / Hammer of Building:** Save for 10–16d bottlenecks (Clan Castle, Lab, Hero Hall, Monolith, Army Camps).\n' +
        '- **Book of Heroes:** Use on 7–8d Hero levels before War/CWL.\n' +
        '- **Builder Potions:** Use with all 6 builders active (saves 54 builder-hours each).\n' +
        '- **Raid & CWL Medals:** Spend Raid Medals on **Starry/Glowy Ore & Research Potions**; spend CWL Medals on **Hammers** or **Builder Potions** during Hammer Jam.',
      '**Best value:** Books/Hammers on 10–16d buildings (CC, Lab, Hero Hall) · Builder Potions with 6 busy builders · Raid Medals on Ores & Research Potions.',
    );
  }

  // 7. Helper Hut
  if (/\b(helper|apprentice|lab\s*assistant)\b/i.test(lower)) {
    return pick(
      'The **Builder’s Apprentice** and **Lab Assistant** work 1 hour daily at multiplied speed (up to 8× at Lv 8 / 12× at Lv 12). ' +
        'Assign them to your biggest bottleneck (Heroes or Lab) and toggle **Daily** in EiClash’s Helper Hut bar — EiClash now factors daily Helper boosts straight into your live countdowns!',
      'Assign **Builder’s Apprentice** (Heroes/long buildings) & **Lab Assistant** (Lab) daily. Toggle **Daily** in EiClash so countdowns auto-adjust!',
    );
  }

  // 8. Ores & Hero Equipment
  if (/\b(ore|ores|shiny|glowy|starry|equipment|gear|fireball|spiky\s*ball|giant\s*arrow|gauntlet|eternal\s*tome|healing\s*tome|electro\s*boots|magic\s*mirror|action\s*figure|dark\s*orb|blacksmith)\b/i.test(lower)) {
    return pick(
      'For **Hero Equipment & Ores**: stay in the highest **Ranked Battles** tier you can hold for daily Star Bonus Shiny/Glowy Ore, and war continuously for **Starry Ore**.\n' +
        '- **Best breakpoints:** Common gear to **Lv 15–18**; Epic gear to **Lv 18 → 21 → 24** before maxing to Lv 27.\n' +
        '- **Top meta gear:** Electro Boots (RC), Fireball / Eternal & Healing Tome (Warden), Spiky Ball (King), Giant Arrow / Magic Mirror / Action Figure (Queen), Dark Orb (Minion Prince).',
      '**Ore tip:** Push Ranked tier for Star Bonus + war non-stop for Starry Ore. Stop Epics at **Lv 18/21/24** first; prioritize Electro Boots, Fireball, Spiky Ball & Eternal Tome.',
    );
  }

  // 9. Farming & Loot
  if (/\b(farm|farming|loot|sneaky|goblin|gold\s*pass|hammer\s*jam|walls?)\b/i.test(lower)) {
    return pick(
      'Fastest **Farming** setup:\n' +
        '- **Sneaky Goblins + Super Wall Breakers** with Jump, Haste & Invisibility spells — snipe collectors & Town Halls for non-stop Gold, Elixir, and Dark Elixir.\n' +
        '- Keep 1 builder free during **Hammer Jam** or high-loot streaks to dump extra resources into **Walls**.\n' +
        '- Always complete your daily **Star Bonus** for free Ores!',
      '**Best farming:** Sneaky Goblins + Super Wall Breakers (Jump/Haste/Invis). Keep 1 builder free on Hammer Jam for Walls and never miss daily Star Bonus Ores.',
    );
  }

  // 10. Attack strategies (TH-aware!)
  if (/\b(attack|army|armies|strategy|strat|meta|root\s*rider|fireball|e-?drag|lalo|hybrid|bowler|dragon|cwl|war)\b/i.test(lower)) {
    const th = targetTh ?? 16;
    if (th <= 11) {
      return pick(
        `Strong **TH${th}** armies:\n` +
          '- **Zap Dragons + Balloons:** Clear 2 Air Defenses with Lightning + Giant Arrow, then sweep with Dragons.\n' +
          '- **GoWitch / Zap Witch:** Crushes single-target Infernos and spread layouts.\n' +
          '- **Queen Charge Hybrid (Hogs + Miners at TH10–11):** Reliable 3-star war staple.',
        `**TH${th} meta:** Zap Dragons (easiest), Zap Witch (vs single Infernos), or QC Hybrid (TH10–11).`,
      );
    }
    if (th <= 14) {
      return pick(
        `Strong **TH${th}** armies:\n` +
          '- **Super Archer Blimp + Hydra (Dragons/Dragon Riders):** Guts compact cores fast.\n' +
          '- **Queen Charge Hybrid / Yeti Smash:** Very consistent against ring and box bases.\n' +
          '- **Zap Titan / Electro Dragons:** Strong when defenses are tightly clustered.',
        `**TH${th} meta:** Super Archer Blimp Hydra, QC Hybrid, or Yeti Smash. Open **Army Composer** to build & copy links!`,
      );
    }
    return pick(
      `Top meta armies for **TH${th}**:\n` +
        '- **RC Electro Boots Charge + Dragons / Root Riders:** Invis-walk RC to delete core defenses, then steamroll.\n' +
        '- **Root Riders + Valkyries / Overgrowth:** High 3-star consistency against compact cores.\n' +
        '- **Warden Fireball + Super Witch / Super Bowler:** Massive value when defenses clump within 5.5 tiles.\n' +
        'Tip: Preview Fireball blasts & bounces in EiClash’s **3D Base Builder → Simulate**!',
      `**TH${th} meta:** RC Electro Boots Charge + Dragons, Root Riders + Valks/Overgrowth, or Warden Fireball + Super Witch/Bowler.`,
    );
  }

  // 11. Base building
  if (/\b(base|layout|design|spacing|zap|chain|qr|scenery)\b/i.test(lower)) {
    return pick(
      'Key **Base Building** rules:\n' +
        '- Leave **2-tile gaps** between key defenses to stop Electro Dragon chains.\n' +
        '- Separate Sweepers, Air Defenses, Infernos & Scattershots so one **Zap/EQ** or **5.5-tile Fireball** cannot hit two core defenses.\n' +
        '- Open EiClash’s **3D Base Builder** to check DPS heatmaps, Zap clusters, 1-tile chain warnings, and export a **QR code**!',
      '**Base tips:** Use 2-tile gaps vs E-Drags, split core defenses >5.5 tiles vs Fireball/Zap, and test overlays in EiClash’s **3D Base Builder**.',
    );
  }

  // 12. Rushing vs Maxing & Custom Planner
  if (/\b(rush|rushing|max|maxing|priority|upgrade\s+first|what\s+should\s+i\s+upgrade|planner|plan\s+my)\b/i.test(lower)) {
    return pick(
      'Whether **Strategic Rushing** or **Full Maxing**, upgrade **offense first**: Laboratory, Clan Castle, Hero Hall, Army Camps, Blacksmith & Barracks — then core defenses (Monolith, Eagle, Scattershots, Infernos, X-Bows).\n' +
        'Use **Advisor** for playstyle rankings, or open the new **Custom Planner** tab to pick exact buildings, heroes, pets & gear and see total resources and builder days!',
      '**Priority:** Offense first (CC, Lab, Hero Hall, Camps, Blacksmith), then core defenses. Use **Custom Planner** to total resources & time for any custom list!',
    );
  }

  // 13. Supercharges
  if (/\b(supercharge)\b/i.test(lower)) {
    return pick(
      '**Supercharges** add small temporary stat boosts to maxed-out buildings (Collectors, Defenses) and reset when a new permanent building level releases. Save them for **last** after your permanent buildings & heroes are maxed!',
      '**Supercharges** are temporary boosts on maxed buildings — save them for last after permanent upgrades are done.',
    );
  }

  // 14. EiClash sync / export / timers / shortcuts
  if (/\b(export|import|sync|auto[- ]?sync|shortcut|macrodroid|api|timer|re-?import|resync|eiclash)\b/i.test(lower)) {
    return pick(
      'In **EiClash**, heroes, troops, spells, pets, equipment & Ranked League **auto-sync** from Supercell’s API when you open the app. ' +
        'Because Supercell’s API never includes buildings or builder timers, press **Ctrl+V anywhere**, tap **Paste Sync**, or set up a 1-tap **iPhone Shortcut / Android MacroDroid** button in **Auto-Sync**!',
      'Heroes/lab/gear **auto-sync** via Supercell API. For buildings & timers, copy in-game then press **Ctrl+V** or tap your **Auto-Sync** phone shortcut!',
    );
  }

  // 15. Friendly greeting / general Clash overview
  const thGreet = ctx?.townHall ? ` (TH${ctx.townHall})` : '';
  return pick(
    `Hey Chief! I'm **VillagEirAI**, your Clash of Clans helper${thGreet}. ` +
      'Ask me about **any building/hero/troop cost & max level**, **meta attacks**, **Ranked Battles**, **Hero Pets & Equipment**, **Magic Items**, **6th Builder (B.O.B)**, **Helper Hut**, or **Base Building** — and say **"shorter"** anytime for quick replies!',
    `Hey Chief${thGreet}! Ask me any Clash of Clans question (costs, armies, heroes, pets, gear, Ranked Battles, B.O.B, or Base Building) — I'll keep it short!`,
  );
}

async function callGeminiFree(
  apiKey: string,
  model: string,
  message: string,
  history: ChatHistoryTurn[],
  contextNote: string,
  wantsConcise: boolean,
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const brevityNote = wantsConcise
    ? '\n[FORMAT RULE: User wants a SHORT response — reply in 1-2 crisp sentences or max 3 short bullet points, under 55 words total.]'
    : '';
  const userPrefix = [contextNote, brevityNote].filter(Boolean).join('\n');
  const contents = [
    ...history.map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: sanitizeText(h.content).slice(0, 600) }],
    })),
    {
      role: 'user',
      parts: [{ text: userPrefix ? `${userPrefix}\n\n${message}` : message }],
    },
  ];

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: VILLAGEIR_SYSTEM_PROMPT }] },
      contents,
      generationConfig: {
        temperature: wantsConcise ? 0.35 : 0.5,
        maxOutputTokens: wantsConcise ? 120 : 420,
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
  wantsConcise: boolean,
  extraHeaders?: Record<string, string>,
): Promise<string> {
  const brevityNote = wantsConcise
    ? 'FORMAT RULE: User wants a SHORT response — reply in 1-2 crisp sentences or max 3 short bullet points, under 55 words total.'
    : '';
  const systemText = [VILLAGEIR_SYSTEM_PROMPT, contextNote, brevityNote].filter(Boolean).join('\n');
  const messages = [
    { role: 'system', content: systemText },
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
      temperature: wantsConcise ? 0.35 : 0.5,
      max_tokens: wantsConcise ? 120 : 420,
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
  concise?: boolean;
  config: ServerConfig;
  dataset: Dataset;
}): Promise<VillagEirReply> {
  const { message, history, villageContext, concise, config, dataset } = params;
  const trimmedHistory = history.slice(-MAX_CHAT_HISTORY_TURNS);
  const contextNote = buildContextNote(villageContext);
  const wantsConcise = Boolean(concise) || detectConciseRequest(message);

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
          wantsConcise,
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
          wantsConcise,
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
          wantsConcise,
          { 'HTTP-Referer': 'https://eiclash-web.onrender.com', 'X-Title': 'EiClash VillagEirAI' },
        );
        return { reply: checkAssistantOutput(raw), provider: 'openrouter' };
      }
    } catch {
      // Fall back seamlessly to built-in zero-cost Clash of Clans assistant
    }
  }

  return {
    reply: checkAssistantOutput(
      buildBuiltinClashReply(message, dataset, villageContext, trimmedHistory, wantsConcise),
    ),
    provider: 'builtin',
  };
}
