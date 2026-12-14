# `@eiclashtracker/data`

Standalone, versioned game datasets for EiClashTracker. Updating costs, times, ID mappings, or seasonal discounts requires editing or regenerating JSON files here — no application code changes are needed.

## Files

- `sources/coc-py/static_data.json` — Upstream community snapshot from [`mathsman5133/coc.py`](https://github.com/mathsman5133/coc.py) (MIT license).
- `upgrades.json` — Normalized upgrade costs, times (seconds), required Town Hall / Builder Hall levels, unlocks, merges, and supercharges.
- `id-map.json` — Maps Clash of Clans export `data` IDs to human-readable names, categories, and village types.
- `discounts.json` — Configurable discount rules (Gold Pass tiers, Season Boost placeholders), stacking mode (`multiply` or `add`), rounding rules, and excluded categories.

## Updating After a Clash of Clans Patch

1. Download the updated `static_data.json` from `mathsman5133/coc.py` (`coc/static/static_data.json`) into `packages/data/sources/coc-py/static_data.json` (or save it elsewhere and pass `--source`).
2. Update `SOURCE_META` (`commit`, `commitDate`, `url`) in `packages/data/scripts/build-dataset.mjs`.
3. Regenerate the JSON files from the repository root:
   ```bash
   npm run dataset:build
   ```
4. Review any sanity warnings printed by the script, then run `npm test` to confirm all calculations and parsers pass.

## Updating Discount Rules

Edit `packages/data/discounts.json` directly:
- Set `"verified": true` and `"placeholder": false` once values are confirmed against official patch notes.
- Each tier multiplier is applied to cost and time (`0.8` = 20% off).
