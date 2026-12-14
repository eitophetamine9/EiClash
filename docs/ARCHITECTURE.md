# EiClashTracker – Architecture Plan

EiClashTracker is a fan-made Clash of Clans upgrade tracker. It is built in five phases in one monorepo.

## 1. What the data sources actually provide (checked 2026-12-14)

| Source | Provides | Does NOT provide |
|---|---|---|
| Official API `GET /v1/players/{tag}` | `townHallLevel`, `townHallWeaponLevel`, `builderHallLevel`, `heroes[]`, `troops[]`, `spells[]`, `heroEquipment[]` (each `{name, level, maxLevel, village}`), achievements, labels, league data | Buildings, walls, traps, active upgrade timers, pets as a separate array (pets show up inside `troops`), any data IDs (items are matched **by name**) |
| In-game village export (Settings → More Settings → Export village data) | `buildings`, `traps`, `units`, `siege_machines`, `spells`, `heroes`, `pets`, `equipment`, `helpers`, `guardians`, `boosts`, Builder Base `*2` sections. Entries are `{data, lvl, cnt?, timer?, helper_timer?, extra?, weapon?, supercharge?, gear_up?}` | Names (only numeric data IDs) |

**Verification caveat:** the official docs at developer.clashofclans.com require a logged-in developer account, and the swagger endpoint returned `401` to an anonymous request. So the player schema above was confirmed against the community-maintained typed mirror in `clashperk/clashofclans.js` (`src/types/api.ts`, `APIPlayer`), not against the official page. The export field list was confirmed against the export parser in `mathsman5133/coc.py` (`coc/game_data.py`, `AccountData`). **Buildings are still not available from the API**, so the design stays hybrid: the export is the source of truth for buildings, walls, traps and timers.

## 2. Monorepo layout

```
EiClashTracker/
├─ packages/
│  ├─ data/        @eiclashtracker/data   versioned JSON: upgrades.json, id-map.json, discounts.json + generator script
│  └─ core/        @eiclashtracker/core   pure TypeScript domain logic (no DOM, no Node APIs) + Vitest tests
├─ apps/
│  ├─ web/         @eiclashtracker/web    React + Vite + TypeScript + Tailwind (Phase 1+)
│  └─ server/      @eiclashtracker/server Node + TypeScript + Postgres (Phase 2+)
└─ docs/
```

`core` is shared by the browser and the server. The same parser, calculator, merge logic and polling scheduler run in both places.

## 3. Domain model (core)

- **Village** keyed by `villageId` (normalised player tag, e.g. `#ABC123`, or a generated `local-…` ID when the export has no tag). Storage is always `villages[villageId]`, so multiple villages work from day one.
- **Sourced values**: every level carries `{ value, source: 'export' | 'api' | 'manual', at }`. `manual` covers the Phase 1 start/cancel/complete buttons. Merge rule (Phase 3): for heroes, troops, spells and equipment, `api` beats `export` when it is newer. Buildings only ever come from `export` or `manual`.
- **ItemGroup**: `{ uid, itemId, level, count, supercharge?, weapon? }`. This mirrors the export's `cnt` grouping, so 300 walls stay one row per level.
- **ActiveUpgrade**: `{ id, itemId, groupUid, kind: 'level'|'supercharge'|'weapon', fromLevel, toLevel, endsAt (absolute ms), source, status }`, where `endsAt = baseTime + timer*1000`.
  - Stored status: `in_progress | confirmed_finished | stale`.
  - Derived status: `probably_finished` when `in_progress` and `now ≥ endsAt`.
  - Countdowns are client-side math against `endsAt`.
- **Dataset** (`upgrades.json`): items keyed by data ID, each with `levels[] = { level, cost{resource:amount}, time, hall }`. Here `cost`/`time` mean "to **reach** this level" and `hall` is the required Town Hall (or Builder Hall). It also holds per-Town-Hall unlock counts, merges (Multi-Archer Tower, etc.), supercharges and Town Hall weapons. It is generated from community data by a script and committed with its source commit hash.
- **Discounts** (`discounts.json`): named rules with tiers, applied as cost and time multipliers per queue (builder / lab / pet), with item exclusions and a stacking mode. No code changes are needed to update it.

## 4. Phase plan

| Phase | Deliverable |
|---|---|
| 1 | Static web app: paste/upload the export → validate → localStorage (per village). Town Hall progress, remaining cost/time, discount toggles, live countdowns, "probably finished" state, last-synced label, manual start/cancel/complete. Core unit tests. |
| 2 | `apps/server`: Fastify + Postgres (Drizzle or SQL migrations), session auth (argon2 + httpOnly cookie), villages/upgrades tables, dataset served from `/api/dataset`, localStorage → account migration, Docker Compose, VPS notes. |
| 3 | Server-side official API client (key only in env), request queue + token bucket + `Cache-Control` respect + exponential backoff + circuit breaker. Merge by name, tagged `api`. Event-driven checks at `endsAt + N min`, plus a slow safety poll. Confirm, or flag stale/cancelled. |
| 4 | Notification scheduler (web push via VAPID, Discord webhook, SMTP email), wording based on confidence, per-user preferences, an idempotency table so nothing is sent twice. |
| 5 | Builder/lab timeline planner, Builder Base, supercharges, Season Boost variants, share links (random read-only token), stale-data nudges. |

## 5. Key runtime rules

- The API key lives only in server env vars. The browser never talks to api.clashofclans.com.
- The server must run on a host with a static egress IP that is whitelisted on the key. Serverless hosts with rotating IPs are not supported.
- The export always stays the source of truth for buildings and timers. Polling only confirms hero/lab work.
