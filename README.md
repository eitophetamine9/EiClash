<div align="center">

  <img src="docs/assets/healer.gif" alt="EiClash Animated Healer" width="112" />

  <h1>EiClash</h1>

  <p>
    A Clash of Clans companion for Home Village &amp; Builder Base tracking, upgrade advising, Magic Item ROI, Ore economy, CWL readiness, and an interactive 44×44 Base Builder with attack simulation.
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

- **Hybrid Sync (Export + Official API):** Import your in-game JSON export (*Settings → More Settings → Export village data*) for buildings, walls, traps, supercharges, helpers, and live timers. Signed-in accounts can also sync heroes, troops, spells, pets, and owned equipment directly from Supercell's official API with event-driven timer confirmation.
- **Progress, Discounts & Helper Hut:** Tracks **Home Village** (TH1–19 + Supercharges) and **Builder Base** (BH1–10) with **Gold Pass / Hammer Jam** discounts, **Builder's Apprentice & Lab Assistant** daily time savings and active upgrade assignments (with daily recurring toggle & timer badges), and **owned-only Hero Equipment** tracking.
- **Account Rank Progression & Active Loadout:** Tracks live Home & Builder Base **Trophies, League badges, Legend stats, War Stars, Donations**, daily **Rank History** charts persisted in Neon Postgres, **Currently Equipped Hero Equipment**, and **Active Super Troops** directly from the official API.
- **Army Composer, Super Troop Planner & Copy Links:** Build TH-capped Troop, Super Troop, Spell, Siege, and Hero/Pet armies with official Clash of Clans `CopyArmy` deep links & QR codes, import existing CoC army links, track 2-slot Super Troop DE costs, and log attacks to see your **Most Used Armies, Troops, Heroes, and Pets**.
- **Clan Dashboard & War Tracker:** Inspect any Clan (or auto-load yours from API sync) to view CWL League, war win streak, sortable Member Roster (by TH, Trophies, Donations, Rank), and live Clan War scoreboard with remaining attacks per member.
- **Upgrade Advisor, Magic Items & Economy:** Switch between **Strategic Rush**, **Balanced**, and **Full Max** recommendations, find top-value targets for **Books, CWL Hammers, Potions, Runes, and Wall Rings**, project **Shiny / Glowy / Starry Ore** timelines, check **War & CWL hero readiness**, and track the **6th Builder (B.O.B)** unlock checklist.
- **3D Isometric Base Builder Studio, Community Gallery & Attack Simulator:** Standalone full-viewport 44×44 diamond 3D studio (separate from the tracker, accessible from the landing page and `/base-builder`) with `< Town Hall 1–19 >` / Builder Hall presets on the go or 1-click real village sync, **real-time 3D building drag-and-drop** (live floating sprite with valid/invalid collision glow, live placement & multi-tile wall-line previews), **in-grid Official Clash of Clans Sceneries** (terrain & 3D beveled island rim applied directly on the 44×44 grid), **authentic per-building Clash of Clans SFX** (triggered on pickup, initial placement, wall drawing, erase, and frame-synced battle audio with Web Audio fallback & mute toggle), opt-in **Community Base Gallery** (filter by TH/BH & category, 1-click **Clone to Studio**, and instant **Test Attack**), depth-sorted ClashKing sprites, 3D walls, floating shortcut dock, **DPS heatmaps**, **range/blind-spot rings**, **Zap/EQ clusters**, **1-tile E-Drag chain gaps**, **Fireball value**, persistent Neon/localStorage slots, scannable **QR codes** (EiClash `/share/layout/:token` & official CoC `OpenLayout` links), and **3D isometric attack replays** (arcing Super Bowler 3-bounce boulders, 5.5-tile Fireball blast, Giant Arrow corridor, Spiky Ball ricochets, E-Drag chains, spell ellipses, elevated air units, and defense/trap fire).
- **VillagEirAI Assistant:** Floating Home Village Villager chatbot strictly scoped to Clash of Clans & EiClash with 3-layer **security prompt guards** (blocks prompt injection, jailbreaks, Fair Play violations, and off-topic queries), optional free-tier LLM providers (`Gemini Free`, `Groq Free`, `OpenRouter :free`), and a built-in \$0 Clash of Clans knowledge & live dataset fallback.
- **Timers, Accounts, PWA & Sceneries:** Installable **PWA** with offline shell/dataset caching and code-split lazy bundles, live 1-second countdowns (with explicit manual JSON re-import prompts when boosts or Helpers shift timers), manual Start/Complete/Cancel controls, multi-lane **Timeline Planner**, guest `localStorage` or cloud-synced accounts, confidence-aware **Web Push / Discord / Email** notifications, read-only share links, **Light / Dark** themes, compact **Official Clash of Clans Scenery** dropdown, and an updated **Interactive Tour** covering both the tracker and 3D Base Builder with a Skip option on every step.

---

## File Structure

```text
EiClashTracker/
├── docker-compose.yml / neon.ts / render.yaml
├── docs/
│   ├── ARCHITECTURE.md / ASSUMPTIONS.md / DEPLOYMENT.md
│   └── assets/ (healer.gif, archer-cheer.gif)
├── packages/
│   ├── data/                           # Versioned game & combat datasets
│   │   ├── upgrades.json               # Costs, times, hall unlocks, helpers
│   │   ├── combat.json                 # Tile footprints, DPS, HP, ranges, traps
│   │   ├── discounts.json              # Gold Pass & Season Boost rules
│   │   ├── id-map.json                 # Export data ID -> item mapping
│   │   └── scripts/build-dataset.mjs
│   └── core/                           # Pure TypeScript domain engines & tests
│       ├── src/
│       │   ├── progress.ts / upgrades.ts / discounts.ts / planner.ts
│       │   ├── advisor.ts / magic-items.ts / bob.ts
│       │   ├── ore-economy.ts / cwl-readiness.ts / army-composer.ts / stale.ts
│       │   ├── export/parse.ts         # Village JSON parser & validator
│       │   ├── api/                    # Official API merge & poll scheduler
│       │   ├── notifications/          # Confidence-aware alerts & dedup
│       │   └── base-builder/           # 44×44 grid, 2:1 iso math, overlays, CoC link, simulator
│       └── test/                       # 71 core Vitest unit tests
└── apps/
    ├── server/                         # Fastify 5 + Neon PostgreSQL API
    │   ├── src/
    │   │   ├── ai/ auth/ coc/ notifications/
    │   │   ├── db/ (pool, repos, migrations 001–007)
    │   │   └── routes/ (ai, auth, clan, villages, sync, shares, layouts, notifications)
    │   └── test/                       # 51 server integration tests
    └── web/                            # React 19 + Vite 8 + Tailwind CSS v4
        ├── public/ (manifest.webmanifest, sw.js)   # Installable PWA + Web Push Service Worker
        ├── src/
        │   ├── App.tsx / api.ts / assets.ts / sceneries.ts / sfx.ts / planner.ts / storage.ts
        │   └── components/
        │       ├── ProgressOverview.tsx / HelperHutBar.tsx / DiscountBar.tsx / AccountStatsPanel.tsx / ClanHub.tsx
        │       ├── ActiveTimers.tsx / TimelinePlanner.tsx / UpgradeBrowser.tsx
        │       ├── UpgradeAdvisor.tsx / MagicItemAdvisor.tsx / BobChecklist.tsx / ArmyComposer.tsx
        │       ├── OreAndCwlPanel.tsx / IsometricBaseStudio.tsx / IsometricAttackOverlay.tsx
        │       ├── SceneryPicker.tsx / QrCodeCanvas.tsx / SharedLayoutView.tsx / SharedVillageView.tsx
        │       └── LandingPage.tsx / InteractiveTutorial.tsx / AuthModal.tsx / VillagEirChat.tsx
        └── test/                       # 40 frontend Vitest tests
```

---

> **Fan Content Disclaimer:** This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: [www.supercell.com/fan-content-policy](https://www.supercell.com/fan-content-policy).

<div align="center">
  <img src="docs/assets/archer-cheer.gif" alt="EiClash Animated GIF" width="200" />
</div>
