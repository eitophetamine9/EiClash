# EiClash Technical Documentation

This document explains the complete technical architecture, data pipelines, security controls, database schema, frontend systems, and deployment workflow powering **EiClash**.

---

## 1. Monorepo Architecture

EiClash is an npm workspaces monorepo written in TypeScript:

| Workspace | Package Name | Purpose |
| --- | --- | --- |
| `packages/data` | `@eiclashtracker/data` | Versioned Clash of Clans upgrade (`upgrades.json`), combat (`combat.json`), discount (`discounts.json`), and ID mapping (`id-map.json`) datasets + build scripts. |
| `packages/core` | `@eiclashtracker/core` | Pure, zero-DOM TypeScript domain engines: export parser, upgrade lifecycle, discount & Helper Hut math, progress calculators, Playstyle Advisor, Magic Item ROI, B.O.B checklist, Ore & CWL calculators, Army Composer, 44×44 isometric Base Builder math, and deterministic Attack Simulator. |
| `apps/server` | `@eiclashtracker/server` | Fastify 5 API server with Neon PostgreSQL persistence, session cookie auth, static-IP Supercell API proxy & poller, notification dispatcher, public share/gallery endpoints, and VillagEirAI chat API. |
| `apps/web` | `@eiclashtracker/web` | React 19 + Vite 8 + Tailwind CSS v4 installable PWA with lazy-loaded views, 3D isometric SVG Base Builder Studio, official ClashKingAssets sprites/sceneries/SFX, and Web Push registration. |

---

## 2. Hybrid Data Model (Export + Official Supercell API)

Supercell's official `/v1/players/{playerTag}` API exposes player profile data (Town Hall, Builder Hall, heroes, troops, spells, pets, siege machines, owned/equipped hero equipment, trophies, leagues, war stars, and clan), **but never exposes buildings, walls, traps, or active upgrade timers**.

EiClash solves this with a tagged hybrid data model (`packages/core/src/types.ts`):
- Every tracked level carries a `Sourced<T>` tag (`source: 'export' | 'api' | 'manual'` and `at: number` epoch ms).
- **In-Game JSON Export (`packages/core/src/export/parse.ts`):** Source of truth for buildings, walls, traps, supercharges, Helper Hut levels (`93000000` Builder's Apprentice, `93000001` Lab Assistant), Helper assignments (`helper_timer` / `recurrent_helper`), and active upgrade timers (`endsAt = timerBase + timer * 1000`). Unknown IDs are preserved verbatim in `unknownIds` instead of guessing.
- **Official API Merge (`packages/core/src/api/merge.ts`, `packages/core/src/ranks.ts`):** Matches heroes, troops, spells, pets, sieges, and owned equipment by name and merges newer API levels over the export. Extracts `playerProfile` including the new 2025/2026 Ranked Battles `leagueTier` (34 tiers from Skeleton League 1 through Electro League 33 & Legend League) while preserving Legacy trophy-based `league` brackets, all-time peak legacy rank, Legend stats, war stars, clan, `heroes[].equipment`, and `troops[].superTroopIsActive`.
- **Event-Driven Confirmation (`packages/core/src/api/scheduler.ts`):** Schedules a background API check shortly after a hero/lab upgrade's `endsAt`. If the API reports the higher level, the upgrade transitions to `confirmed_finished`; if it remains unchanged past the grace window, it is flagged `stale` (`cancelled`).
- **Automated Resync Suite (`packages/core/src/auto-sync.ts`, `apps/server/src/routes/sync.ts`, `apps/web/src/components/AutoSyncModal.tsx`):** Because Supercell's API never exposes buildings, walls, or builder timers, EiClash combines six ToS-compliant automation layers:
  1. **Automatic Official API Sync & Cloud Tab Refresh:** Quietly refreshes heroes, troops, spells, equipment, and trophies on village load/switch and browser `visibilitychange` / `focus` (throttled to Supercell's `Cache-Control` TTL / 2 min), while pulling any newer cloud syncs pushed from another device or mobile shortcut.
  2. **Personal Revocable Auto-Sync Webhook (`POST /api/sync/webhook/:token`):** Accepts raw JSON, `{ export }`, or `text/plain` clipboard bodies from **iPhone Apple Shortcuts** (Back-Tap / Action Button) or **Android MacroDroid / HTTP Shortcuts**, parses & reconciles upgrades into Neon PostgreSQL, and chains an official Supercell API merge automatically.
  3. **Zero-Friction Paste-Anywhere (`Ctrl+V` / `⌘V`) & 1-Tap Clipboard Sync:** Uses `looksLikeVillageExport` + the Web Clipboard API (`navigator.clipboard.readText()`) with graceful modal fallback.
  4. **Helper-Adjusted Live Countdowns (`effectiveUpgradeEndsAt`):** Factors daily recurring Builder's Apprentice & Lab Assistant boosts into running countdowns so timers stay accurate between exports.
  5. **Opt-In Auto-Advance Elapsed Timers (`autoAdvanceFinishedUpgrades`) & Batch Complete:** Automatically promotes finished timers when countdowns reach zero (with a 1-click Undo banner) plus a 1-tap "Complete all X finished" button in `ActiveTimers`.
  6. **Manual Re-Import Fallback:** Remains first-class for exact countdowns after Builder/Research Potions or Book/Hammer usage.

---

## 3. Server API, Static-IP Proxy & Security

### 3.1 Supercell API Client (`apps/server/src/coc/client.ts`)
- Supercell API keys are IP-whitelisted and must never leave the server.
- Supports direct static-IP hosting or outbound routing through an HTTP/HTTPS static-IP proxy via `COC_PROXY_URL` (`undici` `ProxyAgent`), enabling deployment on dynamic-IP PaaS hosts like Render Free.
- Enforces token-bucket rate limiting (`COC_API_MAX_RPS`), respects `Cache-Control: max-age` headers, deduplicates concurrent in-flight requests per player tag, applies exponential backoff on 429/5xx, and opens a temporary circuit breaker on 403 key rejection or 503 maintenance.
- **Private War Log Handling:** `GET /api/clans/:clanTag/currentwar` detects Supercell's `403 { reason: "accessDenied" }` response for private war logs and returns `{ war: null, privateWarLog: true }` without tripping the API key circuit breaker.

### 3.2 REST Endpoints (`apps/server/src/routes/`)
- **Health & Dataset (`health-dataset.ts`):** `GET /api/health`, `GET /api/dataset`, `GET /api/id-map`, `GET /api/discounts` (with ETag & 304 support).
- **Auth (`auth.ts`):** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` (scrypt password hashing + HMAC-SHA256 `httpOnly` `SameSite=Lax` session cookies).
- **Villages (`villages.ts`):** Multi-village CRUD (`/api/villages`, `/api/villages/:villageId`, `/api/villages/migrate`, Builder Base & summary routes). Note: frontend encodes `#` in `:villageId` safely via `encodeVillagePathId` and backend normalizes via `resolveUserVillageParam`.
- **Official Sync, Snapshots & Personal Webhooks (`sync.ts`):** `GET /api/sync/status`, `PUT /api/villages/:villageId/tag`, `POST /api/villages/:villageId/sync` (merges player + records daily `player_snapshots`), `GET /api/villages/:villageId/snapshots`, authenticated `GET/POST/DELETE /api/villages/:villageId/sync-webhook`, and public token-authenticated `POST /api/sync/webhook/:token`.
- **Clan & War (`clan.ts`):** `GET /api/clans/:clanTag`, `GET /api/clans/:clanTag/currentwar`.
- **Base Layouts & Community Gallery (`layouts.ts`):** Authenticated CRUD `/api/villages/:villageId/layouts`, public share lookup `GET /api/share/layout/:token`, public gallery browse `GET /api/layouts/public`, and clone counter `POST /api/layouts/public/:token/clone`.
- **Progress Shares (`shares.ts`):** Create, revoke, and fetch sanitized read-only village share links (`/api/share/:token`).
- **Notifications (`notifications.ts`):** Per-user preferences, Web Push VAPID subscriptions, Discord webhook SSRF validation (blocks private/loopback IPs and non-Discord hosts), and SMTP email transport.
- **VillagEirAI (`ai.ts`):** `POST /api/ai/chat` with per-IP rate limiting (20 req/min).

---

## 4. Database Schema & Migrations (Neon PostgreSQL)

Migrations live in `apps/server/src/db/migrations/` and run transactionally via `migrate.ts` (using `DATABASE_URL_UNPOOLED` when available for direct DDL connections, while app queries use pooled `DATABASE_URL`):

| Migration | Tables / Changes |
| --- | --- |
| `001_initial.sql` | `users`, `sessions`, `villages` (JSONB `village_json` & `discounts_json`), `active_upgrades` |
| `002_api_sync.sql` | `player_tag`, `next_poll_at`, `last_api_sync_at`, `last_api_error` columns & due-poll index |
| `003_notifications.sql` | `notification_preferences`, `push_subscriptions`, `notification_deliveries` (unique idempotency key preventing duplicate alerts) |
| `004_share_links.sql` | `village_shares` (revocable share tokens) |
| `005_base_layouts.sql` | `base_layouts` (44×44 layout JSONB, optional validated CoC `OpenLayout` URL, share token) |
| `006_player_snapshots.sql` | `player_snapshots` (deduplicated daily rank, trophy, war-star, equipped gear & super troop history) |
| `007_public_layouts.sql` | `is_public`, `tags`, `clone_count` columns + partial index for Community Gallery browsing |
| `008_sync_webhooks.sql` | `village_sync_webhooks` (per-village revocable 24-byte `base64url` tokens + `last_used_at` for mobile Shortcut / MacroDroid background sync) |

---

## 5. Core Domain Engines (`packages/core/src/`)

- **Progress & Discounts (`progress.ts`, `discounts.ts`):** Computes per-hall and per-category remaining counts, resource totals, and builder/lab time with configurable multiplicative discount rules (Gold Pass 10%/15%/20%, Hammer Jam) and Helper Hut daily time-saved formulas.
- **Custom Upgrade Planner (`custom-planner.ts`):** Pure resource & time calculator allowing users to select arbitrary buildings, walls, traps, heroes, Hero Equipment, pets, troops, spells, sieges, and Supercharges with custom `fromLevel` → `toLevel` and `quantity`, applying Gold Pass / Season Boost multipliers and Builder's Apprentice / Lab Assistant daily speedups, plus quick-add village presets.
- **Ranked Battles & Legacy Ranks (`ranks.ts`):** Parses Supercell `leagueTier` IDs (`105000001..105000034`) and names onto the 12-family / 34-tier Ranked Battles ladder while preserving Legacy trophy brackets (Bronze III → Legend League) and peak trophy archives.
- **Advisors (`advisor.ts`, `magic-items.ts`, `bob.ts`, `ore-economy.ts`, `cwl-readiness.ts`):** Playstyle-weighted upgrade scoring (Strategic Rush / Balanced / Full Max), Magic Item time/resource ROI ranking, 4-task 6th Builder B.O.B progress, Ore daily income projections, and War/CWL hero timer conflict checks.
- **Army Composer (`army-composer.ts`):** Town Hall troop/spell/siege/super-troop caps, official Clash of Clans `https://link.clashofclans.com/en/?action=CopyArmy&army=u...s...` link generator & parser, and logged attack usage aggregator.
- **Base Builder & Attack Simulator (`base-builder/`):** 44×44 collision-checked grid, 2:1 isometric projection (`iso.ts`), mirror/rotate transforms, DPS heatmaps, Zap/EQ clusters, 1-tile E-Drag chain gap detector, 5.5-tile Fireball hotspot analyzer, official CoC `OpenLayout` URL validator, and deterministic frame-by-frame simulator (`simulator.ts`) modeling 6 attack archetypes with projectiles, bounces, chains, spells, traps, and star progression.

---

## 6. Frontend Systems (`apps/web/src/`)

### 6.1 3D Isometric Base Builder Studio (`IsometricBaseStudio.tsx` + `IsometricAttackOverlay.tsx`)
- Full-viewport 2:1 isometric SVG canvas with mouse wheel/pinch zoom, pan, keyboard shortcuts, and depth-sorted ClashKingAssets sprites.
- **Dynamic 3D Drag-and-Drop:** Tracks a 5px pointer threshold to distinguish tap-select from drag. During drag, the original tile dims with a dashed outline while a lifted 3D sprite follows the pointer in real time with emerald (valid) or crimson (collision/OOB) footprint glow; releasing commits `moveBuilding` or snaps back cleanly.
- **In-Grid Official Sceneries (`sceneries.ts`):** 11 official Clash of Clans sceneries (+ Default) each define a `boardTheme` and clip official scenery artwork directly onto the 44×44 diamond board + 3.5-tile surrounding island rim + 3D beveled cliff edges so scenery pans and zooms with the grid.
- **Authentic Per-Building & Battle SFX (`sfx.ts`):** Maps 35+ building families to verified ClashKingAssets `.ogg` pickup & placement audio (76 verified URLs), plus frame-synced battle audio during active Attack Simulator playback. Includes cooldown throttling, audio pooling, persistent mute (`eiclash:sfx:v1`), and an automatic **Web Audio API synthesized fallback** for Safari/iOS and offline environments.

### 6.2 VillagEirAI Security Prompt Guards & Concise Mode (`apps/server/src/ai/`)
- **Layer 1 — Input Guard (`guard.ts`):** Sanitizes control chars, caps length (`600` chars), blocks prompt-injection / jailbreak patterns, blocks Supercell Fair Play violations (free gems/hacks/bots/private servers), and redirects off-topic queries back to Clash of Clans while safely allowing conversational brevity/follow-up requests (e.g., *"make that shorter please"*, *"TL;DR"*, *"in 1 sentence"*) when chat history exists.
- **Layer 2 — Hardened 2026 CoC Context, Concise Mode & Free Providers (`villageir.ts`):** Injects live village context (TH, BH, % maxed, builders, active timers, Ranked Battles tier, trophies, war stars, hero levels) and 2025/2026 Clash of Clans knowledge (Ranked Battles, Hero Hall, Minion Prince, Hero Pets, Hero Equipment & Ores, Helper Hut, TH17–19 meta, Custom Planner & Auto-Sync). Dynamically tightens `maxOutputTokens` (`120` in Short/concise mode) across free-tier LLMs (`gemini`, `groq`, `openrouter` `:free`), and features a 16-domain \$0 built-in CoC engine with dedicated short/detailed replies and automatic condensation of previous replies.
- **Layer 3 — Output Guard:** Scans responses to prevent system-prompt or environment-variable leakage and bounds length.

### 6.3 Performance Code-Splitting, Lite Mode & PWA (`vite.config.ts`, `perfMode.ts`, `public/sw.js`)
- Vite 8 / Rolldown splits `react-vendor`, `icons-vendor`, `game-data-upgrades`, and `game-data-combat`, while `App.tsx` lazy-loads 14 heavy views via `React.lazy` + `Suspense`.
- **Isolated Live Clocks & Race-Free Persistence:** The root app runs a visibility-aware 30-second clock (pausing when hidden or inside Base Studio) while per-second countdowns run isolated inside `ActiveTimers` only when upgrades are running. Per-village server saves are serialized via a promise chain with monotonic write epochs so background API syncs or tab refreshes never revert a newly re-imported JSON export.
- **Low-Spec / Lite Mode (`perfMode.ts`):** Supports `auto` (detecting low core count, ≤4 GB device memory, Data Saver, or `prefers-reduced-motion`), `lite`, and `full`. Sets `data-perf="lite"` to disable GPU-heavy `backdrop-blur`, full-page scenery textures, and continuous animations, pairs with `UpgradeBrowser` progressive batching (`PAGE_SIZE = 36`, `content-visibility: auto`), `React.memo` static 3D grid/panel layers, `requestAnimationFrame`-throttled pointer drag, and visibility-aware replay pacing.
- `sw.js` caches immutable `/assets/*` (cache-first), `/api/dataset` (network-first with offline cache fallback), and HTML shell navigations while handling background Web Push notifications.

---

## 7. Local Development, Testing & Deployment

### Setup
```bash
npm install
cp .env.example .env   # Configure DATABASE_URL, SESSION_SECRET, and optional COC_API_KEY / VILLAGEIR_AI_API_KEY
npm run db:migrate --workspace=@eiclashtracker/server
npm run dev
```

### Verification Commands
```bash
npm run typecheck      # TypeScript check across core, server, and web
npm test               # Vitest suite (179 tests: 81 core, 52 server, 46 web)
npm run build          # Production builds for server (dist/) and web (dist/)
```

### Environment Variables
See `.env.example` for the full reference:
- **Required in Production:** `DATABASE_URL`, `SESSION_SECRET` (32+ chars), `CORS_ORIGIN`.
- **Optional Neon Direct Migrations:** `DATABASE_URL_UNPOOLED`.
- **Official Supercell API:** `COC_API_KEY`, `COC_PROXY_URL` (static-IP proxy for Render Free), `COC_API_MAX_RPS`, `COC_POLL_ENABLED`.
- **Notifications:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
- **VillagEirAI (Optional Free Tier):** `VILLAGEIR_AI_PROVIDER` (`gemini` | `groq` | `openrouter`), `VILLAGEIR_AI_API_KEY`, `VILLAGEIR_AI_MODEL`.

### Deployment
EiClash is deployed via `render.yaml` (Render Static Site for `apps/web` + Render Web Service for `apps/server`) backed by **Neon PostgreSQL**. See `docs/DEPLOYMENT.md` for step-by-step hosting instructions.
