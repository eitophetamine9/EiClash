<div align="center">

  <img src="docs/assets/healer.gif" alt="EiClash Animated Healer" width="112" />

  <h1>EiClash</h1>

  <p>
    A Clash of Clans companion and upgrade tracker for Home Village &amp; Builder Base progression, live timers, discounted costs, upgrade queues, official API sync, and completion alerts.
  </p>

  <p>
    <a href="https://eiclash-web.onrender.com">
      <img src="https://img.shields.io/badge/Live_App-eiclash--web.onrender.com-E8AA2C?style=for-the-badge&logo=render&logoColor=161311" alt="Live App" />
    </a>
  </p>

  <p>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B1120" alt="React 19" /></a>
    <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5" /></a>
    <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" /></a>
    <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" /></a>
    <a href="https://fastify.dev/"><img src="https://img.shields.io/badge/Fastify-5-000000?style=for-the-badge&logo=fastify&logoColor=white" alt="Fastify 5" /></a>
    <a href="https://neon.tech/"><img src="https://img.shields.io/badge/Neon_PostgreSQL-16-00E599?style=for-the-badge&logo=postgresql&logoColor=0B1120" alt="Neon PostgreSQL 16" /></a>
    <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20+" /></a>
    <a href="https://vitest.dev/"><img src="https://img.shields.io/badge/Vitest-5-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest 5" /></a>
    <a href="https://www.docker.com/"><img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker Compose" /></a>
  </p>

</div>

**Live Deployment:** [https://eiclash-web.onrender.com](https://eiclash-web.onrender.com)

---

## How the Web App Works

1. **Hybrid Data Model (Export + Official API)**
   - **In-Game JSON Export** (*Settings → More Settings → Export village data*): Serves as the source of truth for buildings, walls, traps, supercharges, and active builder/lab timers. Exports are validated client-side, mapped from numeric data IDs via a standalone versioned dataset (`packages/data/`), and any unknown IDs are surfaced as-is without guessing.
   - **Official Clash of Clans API Sync**: For registered player tags, the backend (`apps/server`) queries Supercell's `/v1/players/{tag}` endpoint using a server-only IP-whitelisted `COC_API_KEY` (with request queueing, rate limiting, `Cache-Control` caching, backoff, and a circuit breaker). Hero, troop, siege machine, pet, spell, and hero equipment levels merge over the export by name (tagged `synced from API`). Event-driven checks run shortly after hero/lab timers expire to confirm finished upgrades or flag cancelled/stale ones, alongside a slow background safety poll.

2. **Progress, Discounts & Supercharges**
   - Tracks remaining upgrades, completion percentage, resource costs (Gold, Elixir, Dark Elixir, Ores, Builder Gold, Builder Elixir), and remaining Builder / Lab / Pet House times for both **Home Village** (Town Hall 1–18 + Supercharges) and **Builder Base** (Builder Hall 1–10).
   - Configurable **Gold Pass** and **Season Boost / Hammer Jam** multipliers (`packages/data/discounts.json`) dynamically recalculate costs, durations, and manual start timers.

3. **Live Timers, Manual Controls & Timeline Planner**
   - Active upgrades store absolute `endsAt` timestamps for live 1-second client-side countdowns and automatically transition to `"Probably finished"` once elapsed.
   - Players can manually **Start**, **Complete**, **Cancel**, or **Supercharge** upgrades between exports, and queue upcoming upgrades across parallel builder, lab, and pet lanes in the **Timeline Planner**.
   - Stale-data nudges prompt fast re-imports after 24h / 72h of inactivity or unconfirmed finished timers.

4. **Accounts, Notifications & Read-Only Sharing**
   - Works offline in guest mode via browser `localStorage` (keyed by `villageId`), or syncs multiple villages across devices with session-cookie accounts backed by PostgreSQL (including one-click Phase 1 `localStorage` → account migration).
   - Sends confidence-aware **Web Push**, **Discord webhook**, and **Email** notifications (`"finished"` when API-confirmed, `"should be done"` when export-based) with database-enforced duplicate prevention.
   - Generates **shareable read-only progress links** (`/share/:token` or offline `#share=` snapshots) and ships with responsive mobile navigation, a 5-step interactive tutorial, game sprites (via ClashKingAssets), and **Light / Dark** themes.

---

## File Structure

```text
EiClashTracker/
├── .dockerignore
├── .env.example
├── .gitignore
├── docker-compose.yml
├── neon.ts
├── render.yaml
├── package.json
├── tsconfig.base.json
├── README.md
├── docs/
│   ├── ARCHITECTURE.md
│   ├── ASSUMPTIONS.md
│   ├── DEPLOYMENT.md
│   └── assets/healer.gif
├── packages/
│   ├── data/                                # Versioned game data (patchable without code changes)
│   │   ├── README.md
│   │   ├── package.json
│   │   ├── discounts.json                   # Gold Pass & Season Boost / Hammer Jam rules
│   │   ├── id-map.json                      # In-game data ID -> item name/category/village
│   │   ├── upgrades.json                    # Costs, times, hall unlocks, merges, supercharges
│   │   ├── scripts/build-dataset.mjs        # Dataset generator from community snapshot
│   │   └── sources/coc-py/static_data.json
│   └── core/                                # Shared pure TypeScript domain logic & tests
│       ├── package.json
│       ├── tsconfig.json
│       ├── src/
│       │   ├── index.ts
│       │   ├── types.ts
│       │   ├── dataset.ts                   # Item/level/unlock/merge lookups
│       │   ├── discounts.ts                 # Discount multiplier & stacking engine
│       │   ├── progress.ts                  # Home Village, Builder Base & Supercharge totals
│       │   ├── upgrades.ts                  # Upgrade lifecycle & re-import reconciliation
│       │   ├── planner.ts                   # Multi-builder/lab timeline simulator
│       │   ├── stale.ts                     # Inactivity & stale-data nudge evaluator
│       │   ├── format.ts                    # Duration, countdown & resource formatters
│       │   ├── util.ts
│       │   ├── export/parse.ts              # Village JSON export parser & validator
│       │   ├── api/
│       │   │   ├── types.ts
│       │   │   ├── merge.ts                 # Official API name-based merge & verification
│       │   │   └── scheduler.ts             # Event-driven & safety-net poll scheduler
│       │   └── notifications/
│       │       ├── messages.ts              # Confidence-aware notification copy
│       │       └── scheduler.ts             # Due notification evaluation & dedup keys
│       └── test/                            # Core Vitest unit test suites
└── apps/
    ├── server/                              # Fastify + TypeScript + PostgreSQL backend
    │   ├── Dockerfile
    │   ├── package.json
    │   ├── tsconfig.json
    │   ├── vitest.config.ts
    │   ├── scripts/build.mjs
    │   ├── src/
    │   │   ├── index.ts
    │   │   ├── app.ts
    │   │   ├── config.ts
    │   │   ├── dataset.ts
    │   │   ├── validation.ts
    │   │   ├── auth/password.ts             # scrypt hashing & HMAC session tokens
    │   │   ├── coc/
    │   │   │   ├── client.ts                # Rate-limited, cached CoC API client
    │   │   │   └── poller.ts                # Event-driven + safety-net polling worker
    │   │   ├── notifications/
    │   │   │   ├── channels.ts              # Web Push (VAPID), Discord webhook, SMTP
    │   │   │   └── dispatcher.ts            # Idempotent notification delivery worker
    │   │   ├── db/
    │   │   │   ├── pool.ts                  # Neon/PostgreSQL TLS pool & .env loader
    │   │   │   ├── repository.ts
    │   │   │   ├── memory-repository.ts
    │   │   │   ├── postgres-repository.ts
    │   │   │   ├── migrate.ts
    │   │   │   ├── migrate-cli.ts
    │   │   │   └── migrations/
    │   │   │       ├── 001_initial.sql
    │   │   │       ├── 002_api_sync.sql
    │   │   │       ├── 003_notifications.sql
    │   │   │       └── 004_share_links.sql
    │   │   └── routes/
    │   │       ├── auth.ts
    │   │       ├── health-dataset.ts
    │   │       ├── villages.ts
    │   │       ├── sync.ts
    │   │       ├── notifications.ts
    │   │       └── shares.ts
    │   └── test/                            # Server Vitest integration & unit tests
    └── web/                                 # React + Vite + Tailwind CSS v4 frontend
        ├── index.html
        ├── package.json
        ├── tsconfig.json
        ├── vite.config.ts
        ├── public/sw.js                     # Web Push Service Worker
        ├── src/
        │   ├── main.tsx
        │   ├── App.tsx
        │   ├── index.css                    # Light/Dark semantic theme tokens & motion
        │   ├── api.ts                       # Backend API & offline share snapshot client
        │   ├── assets.ts                    # ClashKingAssets WebP sprite resolver
        │   ├── data.ts                      # Bundled dataset fallback
        │   ├── planner.ts                   # Client timeline queue & localStorage store
        │   ├── stale.ts                     # Stale nudge & 24h dismiss helpers
        │   ├── storage.ts                   # Multi-village localStorage persistence
        │   ├── theme.ts                     # Light/Dark theme persistence & detection
        │   ├── tutorialSteps.ts             # 5-step interactive tutorial definition
        │   ├── hooks/useScrollReveal.ts
        │   └── components/
        │       ├── ActiveTimers.tsx
        │       ├── ApiSyncBar.tsx
        │       ├── AuthModal.tsx
        │       ├── DiscountBar.tsx
        │       ├── Footer.tsx
        │       ├── GameAsset.tsx
        │       ├── ImportModal.tsx
        │       ├── InteractiveTutorial.tsx
        │       ├── LandingPage.tsx
        │       ├── MigrationBanner.tsx
        │       ├── MobileBottomNav.tsx
        │       ├── NotificationsModal.tsx
        │       ├── ProgressOverview.tsx
        │       ├── ResourceBadge.tsx
        │       ├── ShareModal.tsx
        │       ├── SharedVillageView.tsx
        │       ├── ThemeToggle.tsx
        │       ├── TimelinePlanner.tsx
        │       ├── UnknownIdsPanel.tsx
        │       └── UpgradeBrowser.tsx
        └── test/                            # Frontend Vitest unit tests
```

---

> **Fan Content Disclaimer:** This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: [www.supercell.com/fan-content-policy](https://www.supercell.com/fan-content-policy).
