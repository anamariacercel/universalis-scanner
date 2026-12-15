// Builds public/data/market/{DC}.json: 30-day price-stability and sales stats
// for every item that trades in meaningful volume on a data center, with
// per-world units/day and median price so the app can show any home world.
//
//   npm run build-data:market                 # every data center
//   npm run build-data:market -- --dc Light   # one (repeatable)
//
// Runs nightly in GitHub Actions so the browser never has to make these
// requests. Per data center: ~170 aggregated calls to prefilter, then ~200
// history calls for the survivors.

import { fetchJson, universalisLimiter, writeJson } from './lib/fetchJson';
import { DATA_CENTERS } from '../src/data/worlds';
import { chunk } from '../src/lib/rateLimit';
import { computeMarketStats, type Sale } from '../src/lib/marketStats';
import type { MarketData, MarketRow } from '../src/lib/staples';

const BASE = 'https://universalis.app/api/v2';
const WINDOW_DAYS = 30;
// Prefilter on the aggregated endpoint: DC-wide units/day and average price.
// Deliberately loose; the app applies the user's own thresholds.
const MIN_DC_UNITS_PER_DAY = 2;
const MIN_DC_PRICE = 100;
const MIN_SALES = 10;
const HISTORY_BATCH = 20;
const HISTORY_ENTRIES = 1500;   // per item, first pass
const BUSY_ENTRIES = 9999;      // second pass for items that filled the first cap
const BUSY_BATCH = 5;

interface AggSide {
  averageSalePrice?: { dc?: { price: number } };
  dailySaleVelocity?: { dc?: { quantity: number } };
}
interface AggResult { itemId: number; nq: AggSide; hq: AggSide }

function argDcs(): string[] {
  const out: string[] = [];
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) if (args[i] === '--dc' && args[i + 1]) out.push(args[++i]);
  return out;
}

async function buildDc(dcName: string, marketable: number[]) {
  const dc = DATA_CENTERS.find((d) => d.name === dcName);
  if (!dc) throw new Error(`Unknown data center "${dcName}"`);
  const started = Date.now();
  console.log(`\n${dc.name}: aggregated stats for ${marketable.length} items…`);

  // Any world on the DC returns DC-wide aggregates. Universalis often reports
  // part of a big batch under `failedItems`; those succeed when retried in
  // smaller batches.
  const agg: AggResult[] = [];
  // A 400 means Universalis rejected an ID in the batch: split until it's isolated, then skip it.
  const fetchAgg = async (ids: number[], failed: number[]): Promise<void> => {
    try {
      const json = await fetchJson<{ results: AggResult[]; failedItems?: number[] }>(
        `${BASE}/aggregated/${encodeURIComponent(dc.worlds[0])}/${ids.join(',')}`, universalisLimiter,
      );
      agg.push(...(json.results ?? []));
      failed.push(...(json.failedItems ?? []));
    } catch (err) {
      if (!(err instanceof Error && err.message.startsWith('400')) || ids.length === 1) {
        if (ids.length === 1) return;
        throw err;
      }
      const mid = ids.length >> 1;
      await Promise.all([fetchAgg(ids.slice(0, mid), failed), fetchAgg(ids.slice(mid), failed)]);
    }
  };
  let pending = marketable;
  for (const size of [100, 25, 5]) {
    const failed: number[] = [];
    await Promise.all(chunk(pending, size).map((ids) => fetchAgg(ids, failed)));
    pending = failed;
    if (pending.length === 0) break;
    console.log(`  retrying ${pending.length} items Universalis reported as failed…`);
  }
  if (pending.length) console.warn(`  ${pending.length} items still failed; skipped`);

  const prices: MarketData['prices'] = {};
  const wanted: Array<{ id: number; hq: boolean }> = [];
  for (const r of agg) {
    const nq = r.nq?.averageSalePrice?.dc?.price ?? null;
    const hq = r.hq?.averageSalePrice?.dc?.price ?? null;
    if (nq != null || hq != null) prices[r.itemId] = [nq == null ? null : Math.round(nq), hq == null ? null : Math.round(hq)];
    for (const [side, isHq] of [[r.nq, false], [r.hq, true]] as const) {
      const units = side?.dailySaleVelocity?.dc?.quantity ?? 0;
      const price = side?.averageSalePrice?.dc?.price ?? 0;
      if (units >= MIN_DC_UNITS_PER_DAY && price >= MIN_DC_PRICE) wanted.push({ id: r.itemId, hq: isHq });
    }
  }

  const ids = [...new Set(wanted.map((w) => w.id))];
  console.log(`  ${wanted.length} item/quality pairs pass the prefilter; fetching ${WINDOW_DAYS}-day history for ${ids.length} items…`);
  const history = new Map<number, Array<Sale & { hq: boolean }>>();
  const fetchHistory = async (batchIds: number[], batchSize: number, entries: number) => {
    const params = `entriesToReturn=${entries}&entriesWithin=${WINDOW_DAYS * 86400}`;
    await Promise.all(chunk(batchIds, batchSize).map(async (batch) => {
      const json = await fetchJson<any>(`${BASE}/history/${encodeURIComponent(dc.name)}/${batch.join(',')}?${params}`, universalisLimiter);
      const items: Record<string, any> = json.items ?? { [json.itemID]: json };
      for (const [id, v] of Object.entries(items)) {
        history.set(Number(id), (v.entries ?? []).map((e: any) => ({
          timestamp: e.timestamp, pricePerUnit: e.pricePerUnit, quantity: e.quantity, worldName: e.worldName, hq: !!e.hq,
        })));
      }
    }));
  };
  await fetchHistory(ids, HISTORY_BATCH, HISTORY_ENTRIES);
  // Busy items fill the cap within days. Refetch just those, deeper, so their
  // stats cover the whole window too.
  const capped = ids.filter((id) => (history.get(id)?.length ?? 0) >= HISTORY_ENTRIES);
  if (capped.length) {
    console.log(`  ${capped.length} busy items hit the ${HISTORY_ENTRIES}-sale cap; fetching deeper history…`);
    await fetchHistory(capped, BUSY_BATCH, BUSY_ENTRIES);
  }

  const now = Date.now() / 1000;
  const rows: MarketRow[] = [];
  for (const { id, hq } of wanted) {
    const sales = (history.get(id) ?? []).filter((s) => s.hq === hq);
    if (sales.length < MIN_SALES) continue;
    const stats = computeMarketStats(sales, dc.worlds, now, WINDOW_DAYS);
    if (stats) rows.push({ id, hq, ...stats });
  }

  const data: MarketData = {
    generatedAt: new Date().toISOString(),
    dataCenter: dc.name,
    windowDays: WINDOW_DAYS,
    worlds: dc.worlds,
    prices,
    rows,
  };
  console.log(`  ${rows.length} rows in ${((Date.now() - started) / 1000).toFixed(0)}s`);
  writeJson(`public/data/market/${dc.name}.json`, data);
}

async function main() {
  const dcs = argDcs();
  const targets = dcs.length ? dcs : DATA_CENTERS.map((d) => d.name);
  const marketable = await fetchJson<number[]>(`${BASE}/marketable`, universalisLimiter);
  const failed: string[] = [];
  for (const dc of targets) {
    // One data center failing (Universalis hiccup) shouldn't sink the others.
    try { await buildDc(dc, marketable); } catch (err) { console.error(`  ${dc} failed:`, err); failed.push(dc); }
  }
  if (failed.length === targets.length) process.exit(1);
  if (failed.length) console.warn(`\nFailed: ${failed.join(', ')}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
