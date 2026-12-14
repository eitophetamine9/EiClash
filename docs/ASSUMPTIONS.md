# EiClashTracker – Assumptions Log

Each entry is marked **CONFIRMED** (checked against a source) or **ASSUMED** (not verified; may be wrong). Entries are updated as the phases progress.

## Data sources

| # | Statement | Status |
|---|---|---|
| A1 | The official player endpoint returns town hall, heroes, troops, spells and hero equipment, but no buildings, walls, traps or timers. | CONFIRMED against the community typed mirror (`clashperk/clashofclans.js` `APIPlayer`). The official docs need a login, and anonymous swagger access returned 401. |
| A2 | API items have no data IDs, so merging must be **by name** (e.g. `"Barbarian King"`). | CONFIRMED (same source). |
| A3 | Export sections are `buildings, traps, units, siege_machines, spells, heroes, pets, equipment, helpers, guardians, decos, obstacles, skins, sceneries, house_parts, boosts` plus Builder Base `buildings2, traps2, units2, heroes2`. Entry fields are `data, lvl, cnt, timer, helper_timer, extra, recurrent_helper, weapon, supercharge, gear_up, types`. | CONFIRMED against `coc.py` `game_data.py` `AccountData` parser. |
| A4 | Export data IDs equal the `_id` values in `coc.py`'s `static_data.json` (e.g. 1000001 = Town Hall, 28000000 = Barbarian King). | CONFIRMED (coc.py looks up export `data` IDs directly in that table). |
| A5 | During an upgrade, `lvl` is the **current** level and the upgrade goes to `lvl + 1`. | **ASSUMED.** No authoritative statement was found. The parser has one switch (`EXPORT_LVL_IS_CURRENT`) in case this is wrong. |
| A6 | `timer` is the number of seconds remaining at the moment the export was produced. | CONFIRMED (coc.py treats it as a TimeDelta in seconds). Whether that moment is the export time or the paste time cannot be verified. |
| A7 | The export may contain a top-level `tag` (player tag) and `timestamp` (Unix seconds). | **ASSUMED** (commonly reported, not in coc.py's parser). Both are optional. When `timestamp` is present, is earlier than the import time and is less than 7 days old, it is used as the timer base instead of the import time, because that is more accurate. Otherwise the import time is used. |
| A8 | When a superchargeable building is already at its absolute max level, a `timer` on it means a supercharge upgrade. When a Town Hall with a weapon has a timer that fits both upgrades, it is assumed to be the weapon upgrade and is marked `ambiguous`. | **ASSUMED** (heuristic). |

## Upgrade data

| # | Statement | Status |
|---|---|---|
| B1 | Costs and times come from `coc.py` `coc/static/static_data.json` (MIT licence), commit `12e8230dbd` dated 2025-12-01. That data is extracted from the game's own asset CSVs. | CONFIRMED source. **It is likely out of date** for patches after Dec 2025 (today is 2026-12-14). Regenerate it with `npm run dataset:build`. |
| B2 | Buildings and traps: `build_cost`/`build_time` on row L = cost to reach level L. | CONFIRMED (Town Hall level 1 cost is 0 and Wall level 1 cost is 0). |
| B3 | Troops, spells, heroes, pets and equipment: `upgrade_cost`/`upgrade_time` on row L = cost to go from L to L+1 (the last row is 0). `required_townhall` on row L = Town Hall needed to have level L. | CONFIRMED by data shape (last row always 0). The meaning of `required_townhall` is ASSUMED from the CSV convention. |
| B4 | Super troops and seasonal/event troops are excluded from remaining totals. Helpers (gems), guardians and Crafting Station modules are shown but not totalled. | Design decision. |
| B5 | Expected building counts at a Town Hall = sum of the Town Hall's `unlocks` up to that level, minus buildings consumed by merges the player has done (Multi-Archer Tower, Ricochet Cannon, Super Wizard Tower, Multi-Gear Tower, and Eagle Artillery merged into Town Hall 17). | ASSUMED interpretation of the data. |

## Discounts

| # | Statement | Status |
|---|---|---|
| C1 | Gold Pass gives builder and research boosts that reduce both cost and time, at 10%, 15% or 20% depending on season progress. | **UNVERIFIED** (from secondary web sources). The values live in `discounts.json` with `"verified": false`. |
| C2 | "Season Boost" means an extra seasonal or event reduction that changes from season to season. | **ASSUMED meaning.** All values are **PLACEHOLDERS** (`"placeholder": true`) and must be filled in by the maintainer. |
| C3 | Multiple discounts stack multiplicatively, costs round to the nearest unit and times round to the nearest second. Walls and equipment are excluded from discounts. | **ASSUMED.** Stacking is configurable (`stacking: "multiply" \| "add"`). |
| C4 | Builder time estimate = total builder time ÷ number of builders (Builder's Huts + B.O.B's Hut). This is a lower bound and ignores how upgrades are ordered. | Design decision. |
