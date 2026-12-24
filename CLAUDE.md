# Medallion data pipeline

A static TypeScript and Three.js demo of the medallion architecture for Dave's personal page. It makes messy finance data in the browser and shows every step from raw files to conclusions. No framework, server, storage or network requests. Visitors choose and explore data, but never enter any.

## Commands

- `npm run dev`, `npm run build`, `npm run lint`, `npm test`, `npm run test:tools`, `npm run test:e2e`
- `npm run layouts` after changing `tools/generate_layouts.py`. Commit the JSON it writes, because CI compares them.
- `python3 tools/generate_southern_zones.py` refreshes the time zones south of the equator (needs `/usr/share/zoneinfo`).
- If Playwright's own browser is missing, set `CHROMIUM_PATH` to an installed Chromium.

## Structure

- `src/pipeline`: pure logic. `generate.ts` makes the messy files, `bronze.ts`, `silver.ts` and `gold.ts` do the work, `run.ts` keeps the result of each step, `guide.ts` holds the texts and SQL.
- `src/world`: the 3D scene. `coins.ts` decides where each record lies after a step, `world.ts` draws it.
- `src/ui`: the scroll, the ledger with its tables, the journey of one record, and the conclusions.
- `src/app.ts` connects everything. `src/season.ts` picks the season and reads numbers from the address.

## Rules

- Season months, fonts and palettes match the personal page (`Blondestan/Blondestan.github.io`). Change both together.
- Money is whole cents. Never add up decimals.
- The pipeline must recover exactly the payments that were not damaged beyond repair. `pipeline.test.ts` checks this on 225 batches. New mess needs a repair or a reason.
- The SQL in `guide.ts` is DuckDB. Run it in DuckDB after changing it.
- Everything shown goes through `textContent` or `append`. Never parse HTML.
- Keep the content security policy in `vite.config.ts` strict. No inline scripts or styles, outside hosts or storage.
- Treat address options as hostile. Compare them with a fixed list or a number pattern.
- Keep it light: one instanced mesh for all coins, and few frames when nothing moves.
- Every bug fix comes with a test that fails without it. Don't duplicate code.
- Pin GitHub Actions to commit hashes. Use small commits with clear messages.
