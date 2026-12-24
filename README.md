# Medallion data pipeline

Watch messy finance data become clean answers. A bank, a card terminal and an office spreadsheet describe the same business in three different ways. Their records travel as coins through bronze, silver and gold, and you can see what happens to them in every step.

- **Raw:** three made-up files with typos, missing values, double payments and broken lines.
- **Bronze:** every line kept exactly as it arrived, with a note of where it came from.
- **Silver:** split, typed, standardised, checked, deduplicated and converted to euros.
- **Gold:** a star schema, monthly totals and conclusions with charts.

Click any record to follow its journey. Every step also shows the same work in SQL. The landscape follows the season and the time of day, with lights in the dark, and the page still works when 3D is unavailable.

All data is made up in your browser. Nothing is sent or stored.

## Run it

You need Node.js 22.13 or newer. Python 3 is only needed to change the scenery.

```sh
npm ci
npm run dev
```

## Address options

| Option | Values | Without it |
| --- | --- | --- |
| `season` | `spring`, `summer`, `autumn`, `winter`, `auto` | `auto`, which follows the month and the hemisphere of the device's time zone |
| `time` | `00:00` to `23:59` | The visitor's own clock |
| `batch` | `0` to `999999` | Random data on each visit |
| `layout` | `0`, `1`, `2` | Random scenery on each visit |

## Tests

```sh
npm run lint
npm test                          # generator, pipeline, seasons
npm run test:tools                # scenery generator
npx playwright install chromium   # once
npm run test:e2e                  # the built page in a real browser
```

## Publishing

Every push to `main` runs all checks, and then publishes to GitHub Pages if they pass. To switch publishing on, make the repository public, open **Settings > Pages** and choose **GitHub Actions** as the source. Then run the **Test and deploy** workflow once from the **Actions** tab.

## Security

The page has no server, accounts, storage, text input or network requests. A content security policy blocks inline scripts and everything from other hosts.
