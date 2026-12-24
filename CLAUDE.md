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
- `src/daylight.ts`: the height of the sun from the clock, with the length of day of the season on the screen. The same as in the personal page. Add `?time=21:30` to see a time of day.
- `src/world/lighting.ts`: colours of day, dusk and night. By day they are exactly those of the theme. `lanterns.ts`: lights that only show in the dark. `lamps.ts` bakes their light into the shapes once, which is much cheaper than real lights. Every `glow` part of a `Model` is a lamp.
- `src/ui`: the scroll, the ledger with its tables, the journey of one record, and the conclusions.
- `src/app.ts` connects everything. `src/season.ts` picks the season and reads numbers from the address.

## Rules for this project

- Season months, daylight, night colours, fonts and palettes match the personal page (`Blondestan/Blondestan.github.io`). Change both together.
- Money is whole cents. Never add up decimals.
- The pipeline must recover exactly the payments that were not damaged beyond repair. `pipeline.test.ts` checks this on 225 batches. New mess needs a repair or a reason.
- The SQL in `guide.ts` is DuckDB. Run it in DuckDB after changing it.
- Everything shown goes through `textContent` or `append`. Never parse HTML.
- Keep the content security policy in `vite.config.ts` strict. No inline scripts or styles, outside hosts or storage.
- Treat address options as hostile. Compare them with a fixed list or a number pattern.
- Keep it light: one instanced mesh for all coins, and few frames when nothing moves.

## Dave's standing rules

The same in all four repositories. Change them together.

- One look: the season picks the scenery, the scroll and the colours. New projects get names without a season.
- Every feature gets tests, and every bug fix a test that fails without it. All of them run in CI.
- Check every change for security problems. Never commit private details such as a phone number, a home or email address, or a key.
- Before publishing a larger change, have separate agents review the code, try to break it and judge the design.
- Every push to `main` is tested and then goes live. Never skip a failing check. Pin GitHub Actions to a commit and give each job only the permissions it needs.
- Don't duplicate code. Keep it clean, and keep pages fast on a phone.
- Save cost: Python scripts for whatever can be generated, small models for simple work.
- Small commits with short messages in the imperative.
- Dave's copy is in `D:\Programiranje\medallion-data-pipeline`. Bring it up to date after publishing; don't ask Dave to pull.
- Keep this file short and true. Update it in the commit that changes what it describes.
