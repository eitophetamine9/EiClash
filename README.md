# EiClashTracker

**EiClashTracker** is a fan-made Clash of Clans upgrade tracker (similar in purpose to Clash Ninja). Players paste or upload their official in-game village export to track Town Hall progress, remaining costs by resource, remaining upgrade times, active countdown timers, and discount reductions.

> **Fan Content Disclaimer:** This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: [www.supercell.com/fan-content-policy](https://www.supercell.com/fan-content-policy).

---

## Project Architecture & Phases

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full architecture plan and [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md) for all verified vs assumed facts.

- **Phase 1 (Current — Complete):** Static client-side tracker (`packages/data`, `packages/core`, `apps/web`) with export parsing/validation, `localStorage` persistence keyed by `villageId`, Town Hall progress, Gold Pass & Season Boost discounts, live countdown timers with `"probably finished"` state, manual start/cancel/complete controls, and unit tests.
- **Phase 2 (Planned):** Node/TypeScript + Postgres backend (`apps/server`), Docker setup, static-IP VPS deployment, user accounts/auth, server-side multi-village storage, Phase 1 `localStorage` migration.
- **Phase 3 (Planned):** Official Clash of Clans API sync & event-driven polling from a static-IP server (merging heroes, troops, spells, and equipment by name with `api` source tags).
- **Phase 4 (Planned):** Web Push (VAPID), Discord webhook, and email notifications with confidence-aware wording.
- **Phase 5 (Planned):** Builder/Lab timeline planner, Builder Base UI, Supercharges, Season Boost variants, shareable read-only links, stale-data nudges.

---

## Monorepo Layout

```
EiClashTracker/
├─ packages/
│  ├─ data/        @eiclashtracker/data   Versioned upgrades.json, id-map.json, discounts.json & generator
│  └─ core/        @eiclashtracker/core   Pure TypeScript domain logic & Vitest unit tests
├─ apps/
│  └─ web/         @eiclashtracker/web    React + Vite + TypeScript + Tailwind v4 frontend
└─ docs/
   ├─ ARCHITECTURE.md
   └─ ASSUMPTIONS.md
```

---

## Local Setup

**Prerequisites:** Node.js `>= 20` and npm.

```bash
# 1. Install workspace dependencies
npm install

# 2. Start the development server (http://localhost:5173)
npm run dev

# 3. Run unit tests across all workspaces
npm test

# 4. Type-check all packages
npm run typecheck

# 5. Build production bundle (apps/web/dist)
npm run build
```

---

## How to Export Your Village from Clash of Clans

Supercell's official API (`developer.clashofclans.com`) exposes Town Hall level, heroes, troops, spells, and hero equipment, **not** buildings, walls, traps, or active builder timers. EiClashTracker treats the official in-game JSON export as the source of truth for buildings, walls, traps, and timers:

1. Open Clash of Clans and go to **Settings → More Settings**.
2. Scroll to **Data Export** and tap **Copy** (exports village data in JSON format to your clipboard).
3. Paste the JSON into EiClashTracker (or save it as a `.json` file and upload it).

---

## Upgrade Dataset, Data Sources & Updating Each Patch

Supercell does not publish upgrade costs or times via the official API. EiClashTracker keeps all game costs, times, ID mappings, and discount rules in standalone, versioned JSON files under `packages/data/` so balance patches can be applied without code changes:

- **`packages/data/upgrades.json`** & **`packages/data/id-map.json`**
  - **Source:** Community-maintained [`coc.py` `static_data.json`](https://github.com/mathsman5133/coc.py/blob/12e8230dbdc93afcf65dde937cdf75dcbe11e506/coc/static/static_data.json) (MIT license, commit `12e8230dbd`, dated `2025-12-01`).
  - **Caveat:** Data reflects the December 2025 game snapshot and may lag behind newer patches. Unknown data IDs from newer game versions are reported as-is in the UI rather than guessed.
- **`packages/data/discounts.json`**
  - **Gold Pass** (`10%`, `15%`, `20%`): sourced from secondary community summaries (`"verified": false`).
  - **Season Boost**: **placeholder values** (`"placeholder": true`) — edit `packages/data/discounts.json` with the active season's announced reductions.

### Updating for a New Game Patch

See [packages/data/README.md](packages/data/README.md) for detailed instructions. In short:

```bash
# Replace packages/data/sources/coc-py/static_data.json with the latest upstream file
# (or pass --source /path/to/static_data.json), then regenerate:
npm run dataset:build

# Verify all tests still pass:
npm test
```

---

## Environment Variables & Official API Key (Phases 2–3)

Phase 1 runs 100% in the browser and requires **no environment variables or secrets**.

Starting in Phases 2–3, secrets will live exclusively in server environment variables (never committed to git and never exposed to the client):

| Variable | Phase | Description |
|---|---|---|
| `DATABASE_URL` | Phase 2 | PostgreSQL connection string |
| `SESSION_SECRET` | Phase 2 | Random secret for signing session cookies |
| `COC_API_KEY` | Phase 3 | Supercell Clash of Clans API bearer token (IP-restricted) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Phase 4 | Web Push VAPID key pair |

### Obtaining & Whitelisting a Supercell API Key (for Phase 3)

1. Provision a server/VPS with a **static outbound IPv4 address** (do **not** use serverless platforms with rotating egress IPs).
2. Sign in at [developer.clashofclans.com](https://developer.clashofclans.com/), open **My Account → Create New Key**.
3. Enter your server's static IP address in **Allowed IP Addresses**.
4. Store the generated token in `COC_API_KEY` in the server's `.env` file (excluded from git via `.gitignore`).

---

## Deployment

### Phase 1 (Static Web App)

Build the static bundle with `npm run build` and deploy `apps/web/dist` to any static host (Nginx, Caddy, Cloudflare Pages, Netlify, GitHub Pages, etc.).

### Phases 2–5 (Backend + API Sync)

Because Supercell binds API keys to whitelisted static IP addresses, the Phase 2+ backend must be hosted on a VPS or container host with a fixed egress IP (e.g., Hetzner, DigitalOcean, Linode/Akamai, AWS EC2 with Elastic IP). Docker Compose and VPS deployment files will be added in Phase 2.

---

## License

MIT (see repository metadata). All Clash of Clans game names, data IDs, and trademarks belong to Supercell Oy.
