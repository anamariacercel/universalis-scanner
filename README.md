# Universalis Scanner

FFXIV market-board tools, in two modes:

- **Arbitrage** — buys cheap on your data center, identifies items that **actually sell** on your home world, and ranks by profit.
- **Staples** — items whose price holds steady over time and across worlds, that sell every day, and that *you* can produce with your job levels (gathering, crafting, mob drops, retainer ventures, voyages, currency exchanges). Filter by expansion and level.

## Tech stack (100% free)

- **Vite + React 18 + TypeScript + Tailwind CSS** — static build, no runtime backend.
- **Universalis API** (`https://universalis.app/api/v2/`) — current listings + sales history. CORS-enabled, no key.
- **XIVAPI** (`https://xivapi.com`) — item discovery / icons. CORS-enabled, no key.
- **FFXIV Teamcraft data** — item sources and level requirements, read at build time.
- **GitHub Pages** (or Netlify / Vercel / Cloudflare Pages) for hosting. No serverless functions required.

The entire app runs in the browser. Settings are persisted in `localStorage`.

## Setup

```bash
npm install
npm run dev
```

Then open the printed local URL.

## Deploying to GitHub Pages

The workflow in `.github/workflows/pages.yml` does it all: nightly (and on every push to `main`) it builds the Staples data, builds the app and pushes `dist/` to the `gh-pages` branch. In repo Settings → Pages, choose the `gh-pages` branch. You can also run it by hand from the Actions tab.

`npm run build && npm run deploy` still works for a manual deploy, but it publishes whatever is in `public/data/` locally — run `npm run build-data` first or the Staples mode will have no data until the next nightly run.

### Staples data locally

```bash
npm run build-data -- --dc Light   # item sources + one data center (~2 min)
npm run build-data                 # every data center (~25 min)
```

Set `DATA_CACHE=<dir>` to keep the ~40 MB of Teamcraft downloads between runs. Output goes to `public/data/` (gitignored).

## How the arbitrage engine works

1. **Item discovery** — XIVAPI search returns IDs for the selected preset (Materia, raid food, potions, etc.).
2. **DC scan** — Universalis `/api/v2/{DC}/{ids}` returns the lowest current price across the entire data center, including which world owns the listing.
3. **Home scan** — same endpoint against the home world for the target sell price.
4. **History scan** — `/api/v2/history/{DC}/{ids}` returns recent sales. Sales/day is computed from the observed window (or `regularSaleVelocity` if richer).
5. **Filtering** — drop items where:
   - Last sale > N hours ago (default 48)
   - Sales/day below threshold (default 3)
   - Profit below floor (default 1,000 gil)
   - Cheapest listing already on the home world

## How the Staples mode works

Everything heavy happens in the nightly build, so the browser makes **no** Universalis requests in this mode:

1. **`scripts/build-sources.ts`** → `data/sources.json`. For every marketable item: its expansion, and each way to get it with the level it needs — recipes (job, level, ingredients), gathering nodes (MIN/BTN/FSH level, timed/legendary), mob drops (mob level), retainer ventures, voyages, currency exchanges and NPC vendor price. Source: [FFXIV Teamcraft](https://github.com/ffxiv-teamcraft/ffxiv-teamcraft) data.
2. **`scripts/build-market.ts`** → `data/market/{DC}.json`. Prefilters every marketable item on the aggregated endpoint, then pulls 30 days of DC sales history for the survivors and computes, per item and quality: median price, units/day, share of days with sales, price swing over time (coefficient of variation of daily medians), price gap between worlds, last-7-days trend, and per-world units/day and median price.
3. **In the browser**, `src/lib/staples.ts` joins the two with your profile (expansions, crafter/gatherer/combat/retainer levels, which kinds of source you want) and the stability thresholds (Strict, or Loose for thinner older-expansion markets). Crafted items show profit per unit buying all materials at the DC average price; exchanges show gil per unit of currency.

Caveats: mob-drop coverage is limited to what Teamcraft records; craft costs ignore master recipe books and assume NQ materials.

## Rate limiting

Universalis allows ~25 req/sec. The client batches **100 item IDs per request** and uses a token-bucket queue (`src/lib/rateLimit.ts`) capped at **~12 req/sec with concurrency 4** — safely under the limit.

## File map

```
src/
  App.tsx                 # Page shell + scan orchestration
  main.tsx, index.css
  components/
    Settings.tsx          # Region / DC / Home World / thresholds
    ResultsTable.tsx      # Sortable, filterable opportunities table
  data/
    worlds.ts             # DC + world list (static snapshot)
    presets.ts            # XIVAPI search definitions per category
    expansions.ts         # Expansion display names
  lib/
    universalis.ts        # Batched current + history fetches
    xivapi.ts             # Item search + icon URLs
    rateLimit.ts          # Token-bucket queue + chunk helper
    arbitrage.ts          # Core engine
    marketStats.ts        # Price-stability stats (shared with the nightly build)
    staples.ts            # Staples filter: sources × market × your levels
scripts/
  build-sources.ts        # → public/data/sources.json
  build-market.ts         # → public/data/market/{DC}.json
```

## Caveats

- World/DC lists are a static snapshot. Square Enix shuffles them occasionally; refresh from Universalis's `/api/v2/data-centers` if needed.
- Universalis data quality depends on user uploads in your DC. Sparse DCs = noisier results.
- This app does **not** account for the 5% market tax — adjust `minProfitGil` accordingly.
