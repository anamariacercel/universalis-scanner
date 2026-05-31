// The arbitrage engine.
//
// Strategy:
//  1. Fetch home-world history first — gives velocity + the reference price
//     we use to defend against inflated live listings (see ADR 0001).
//  2. Fetch DC-wide listings for survivors to find the cheap buy.
//  3. Fetch home-world listings purely for display (the struck-through live
//     price shown next to the reference).
//  4. Filters: velocity, recency, sample size for reference, net profit / ROI.

import { fetchCurrent, fetchHistory, CurrentEntry, HistoryEntry } from './universalis';

// FFXIV charges 5% market-board tax on the seller. Net = sell * 0.95 - buy.
const MB_TAX = 0.05;
// Retainers routinely undercut each other by 1 gil, so listings within 1%
// of the cheapest are effectively the same price tier.
const TIER_EPSILON = 0.01;

export interface ArbitrageRow {
  itemId: number;
  itemName: string;
  iconUrl: string | null;
  buyWorld: string;
  buyPrice: number;
  homeWorld: string;
  // Historical median home-world sale price — used as a sanity check on the
  // live listing. See ADR 0001.
  referencePrice: number;
  referenceSampleSize: number;
  referencePooled: boolean;   // true if HQ+NQ history was pooled (markets priced similarly)
  // Cheapest live home listing.
  liveHomePrice: number;
  // The price actually used for profit math: the live listing, unless it
  // exceeded the bait threshold (live > 5 × reference) in which case the
  // reference replaces it.
  sellPrice: number;
  substituted: boolean;       // true iff sellPrice came from the reference (bait detected)
  homeListings: number;
  profitGil: number;       // NET profit per unit after 5% MB tax, vs. sellPrice
  profitPct: number;       // NET ROI after 5% MB tax (vs. buy price)
  salesPerDay: number;
  // Total profit from grabbing the cheap tier: profitGil × tierSupply.
  // Honest about price — counts only units at the headline buy price,
  // not the wider bench down to the user's ROI floor.
  tripProfit: number;
  // Units available at the cheap tier — listings on the buy world,
  // matching HQ-ness, priced within 1% of `buyPrice`. Handles the
  // 1-gil retainer-undercut pattern (750, 751, 752, …).
  tierSupply: number;
  // Highest buy price still clearing the user's minRoiPercent floor
  // against the chosen sell price. "Don't buy above this."
  buyCeiling: number;
  // Total supply (units) at or below `buyCeiling`. Always ≥ tierSupply.
  // Surfaced when the cheap tier is thin but more units are available
  // at thinner-but-still-acceptable margins.
  ceilingSupply: number;
  lastSaleHoursAgo: number;
  hq: boolean;
}

export interface EngineOptions {
  homeWorld: string;
  dataCenter: string;
  itemIds: number[];
  itemNames: Map<number, string>;
  itemIcons: Map<number, string | null>;
  minSalesPerDay: number;        // e.g. 3
  maxLastSaleHours: number;      // e.g. 48
  minProfitGil: number;          // net gil after 5% tax
  minRoiPercent: number;         // net ROI %, e.g. 15
  onProgress?: (msg: string, pct: number) => void;
}

function lowestListing(entry: CurrentEntry | undefined) {
  if (!entry || !entry.listings || entry.listings.length === 0) return null;
  const sorted = [...entry.listings].sort((a, b) => a.pricePerUnit - b.pricePerUnit);
  return sorted[0];
}

function median(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Markets that price HQ within 15% of NQ aren't really distinguishing the
// tiers — pool the samples in that case for a more confident median.
const HQ_NQ_POOL_RATIO = 0.85;
const MIN_REFERENCE_SAMPLES = 5;
// Live listings above 5× the historical median have no buyer support and
// are treated as bait. See ADR 0001 for why 5× specifically.
const BAIT_MULTIPLIER = 5;

interface Reference {
  price: number;
  sampleSize: number;
  pooled: boolean;
}

// See ADR 0001 and CONTEXT.md "Reference price".
function computeReferencePrice(h: HistoryEntry | undefined, hq: boolean): Reference | null {
  if (!h || !h.entries || h.entries.length === 0) return null;

  const hqPrices = h.entries.filter((e) => e.hq).map((e) => e.pricePerUnit);
  const nqPrices = h.entries.filter((e) => !e.hq).map((e) => e.pricePerUnit);

  if (hqPrices.length > 0 && nqPrices.length > 0) {
    const medHQ = median(hqPrices);
    const medNQ = median(nqPrices);
    const ratio = Math.min(medHQ, medNQ) / Math.max(medHQ, medNQ);
    if (ratio >= HQ_NQ_POOL_RATIO) {
      const all = h.entries.map((e) => e.pricePerUnit);
      if (all.length < MIN_REFERENCE_SAMPLES) return null;
      return { price: median(all), sampleSize: all.length, pooled: true };
    }
  }

  const matching = hq ? hqPrices : nqPrices;
  if (matching.length < MIN_REFERENCE_SAMPLES) return null;
  return { price: median(matching), sampleSize: matching.length, pooled: false };
}

function computeSalesPerDay(h: HistoryEntry | undefined): { perDay: number; lastSaleHoursAgo: number } {
  if (!h || !h.entries || h.entries.length === 0) {
    return { perDay: h?.regularSaleVelocity ?? 0, lastSaleHoursAgo: Number.POSITIVE_INFINITY };
  }
  const now = Date.now() / 1000;
  const sorted = [...h.entries].sort((a, b) => b.timestamp - a.timestamp);
  const newest = sorted[0].timestamp;
  const oldest = sorted[sorted.length - 1].timestamp;
  const lastSaleHoursAgo = Math.max(0, (now - newest) / 3600);

  // Sales/day across the observed window, but cap window at 7 days so
  // a one-time sale doesn't get amortized away. `now - oldest` already
  // folds in any dry stretch at the end of the window, so a recent
  // slowdown drags this number down without extra logic.
  const spanSeconds = Math.max(3600, Math.min(now - oldest, 7 * 24 * 3600));
  const longRunPerDay = (sorted.length / spanSeconds) * 86400;

  // Don't take max() with Universalis's regularSaleVelocity — it's a
  // long-window average that can mask recent declines, so picking the
  // larger of the two is biased upward. Observed wins when we have data.
  // Then apply a recency haircut: if the last sale was >24h ago, the
  // *current* rate is almost certainly below the long-run average.
  // Cap at 24h / lastSaleHoursAgo so a 48h gap means ≤0.5/day, regardless
  // of what history says.
  const recencyCap = lastSaleHoursAgo <= 24 ? 1 : 24 / lastSaleHoursAgo;
  const perDay = longRunPerDay * recencyCap;

  return { perDay, lastSaleHoursAgo };
}

export async function runArbitrage(opts: EngineOptions): Promise<ArbitrageRow[]> {
  const { homeWorld, dataCenter, itemIds, itemNames, itemIcons } = opts;
  const progress = opts.onProgress ?? (() => {});

  if (itemIds.length === 0) return [];

  // Pass 1 — fetch home-world history FIRST and drop items that don't sell
  // on the world we'd list on. Velocity filtering before listing fetches
  // cuts API budget on dead items by ~70-90% on a broad scan.
  progress('Fetching home-world sales history…', 0.05);
  const history = await fetchHistory(homeWorld, itemIds, { entriesToReturn: 50 });

  const velocities = new Map<number, { perDay: number; lastSaleHoursAgo: number }>();
  const survivors: number[] = [];
  for (const id of itemIds) {
    const v = computeSalesPerDay(history.get(id));
    if (v.perDay < opts.minSalesPerDay) continue;
    if (v.lastSaleHoursAgo > opts.maxLastSaleHours) continue;
    velocities.set(id, v);
    survivors.push(id);
  }

  if (survivors.length === 0) {
    progress('No items passed the velocity filter.', 1);
    return [];
  }

  // Pass 2 — fetch listings only for items that actually sell.
  progress(`Fetching DC listings (${survivors.length} survivors)…`, 0.5);
  const dcCurrent = await fetchCurrent(dataCenter, survivors, { listings: 5 });

  progress('Fetching home-world listings…', 0.75);
  const homeCurrent = await fetchCurrent(homeWorld, survivors, { listings: 5 });

  progress('Scoring opportunities…', 0.9);
  const rows: ArbitrageRow[] = [];

  for (const id of survivors) {
    const dcEntry = dcCurrent.get(id);
    const homeEntry = homeCurrent.get(id);
    const v = velocities.get(id)!;

    const dcLow = lowestListing(dcEntry);
    const homeLow = lowestListing(homeEntry);
    if (!dcLow || !homeLow) continue;

    // Skip if the cheapest DC listing IS on the home world (no arbitrage).
    const buyWorld = dcLow.worldName ?? '';
    if (buyWorld && buyWorld === homeWorld) continue;

    // No confident reference (too few matching home sales) → drop the row;
    // we can't sanity-check the live listing without history.
    const ref = computeReferencePrice(history.get(id), dcLow.hq);
    if (!ref) continue;

    // Sanity-check: trust the live listing unless it's egregiously above the
    // historical median, in which case treat it as bait and substitute.
    const substituted = homeLow.pricePerUnit > BAIT_MULTIPLIER * ref.price;
    const sellPrice = substituted ? ref.price : homeLow.pricePerUnit;

    const netProfit = sellPrice * (1 - MB_TAX) - dcLow.pricePerUnit;
    const netRoi = (netProfit / dcLow.pricePerUnit) * 100;
    if (netProfit < opts.minProfitGil) continue;
    if (netRoi < opts.minRoiPercent) continue;

    // Cheap-tier supply: listings within 1% of the headline buy price.
    // tripProfit multiplies this (not the wider bench), so the headline
    // gil number is honest — every unit it counts is at ~the same price.
    const tierCeiling = dcLow.pricePerUnit * (1 + TIER_EPSILON);
    const tierSupply = (dcEntry?.listings ?? [])
      .filter((l) => l.worldName === buyWorld && l.hq === dcLow.hq && l.pricePerUnit <= tierCeiling)
      .reduce((sum, l) => sum + l.quantity, 0);

    // Buy ceiling: highest buy price still clearing the user's ROI floor
    // against the *more conservative* of live and historical median.
    // Asymmetric on purpose — we trust the live listing for sell-side
    // display (that's what fetches right now), but the buyer eats the
    // inflation risk, so the ceiling caps against the median. See ADR 0003.
    const ceilingSellPrice = Math.min(sellPrice, ref.price);
    const buyCeiling = Math.floor(
      (ceilingSellPrice * (1 - MB_TAX)) / (1 + opts.minRoiPercent / 100),
    );
    const ceilingSupply = (dcEntry?.listings ?? [])
      .filter((l) => l.worldName === buyWorld && l.hq === dcLow.hq && l.pricePerUnit <= buyCeiling)
      .reduce((sum, l) => sum + l.quantity, 0);

    rows.push({
      itemId: id,
      itemName: itemNames.get(id) ?? `#${id}`,
      iconUrl: itemIcons.get(id) ?? null,
      buyWorld,
      buyPrice: dcLow.pricePerUnit,
      homeWorld,
      referencePrice: Math.round(ref.price),
      referenceSampleSize: ref.sampleSize,
      referencePooled: ref.pooled,
      liveHomePrice: homeLow.pricePerUnit,
      sellPrice: Math.round(sellPrice),
      substituted,
      homeListings: homeEntry?.listings?.length ?? 0,
      profitGil: Math.round(netProfit),
      profitPct: netRoi,
      salesPerDay: v.perDay,
      tripProfit: Math.round(netProfit * tierSupply),
      tierSupply,
      buyCeiling,
      ceilingSupply,
      lastSaleHoursAgo: v.lastSaleHoursAgo,
      hq: dcLow.hq,
    });
  }

  rows.sort((a, b) => b.salesPerDay - a.salesPerDay);
  progress('Done.', 1);
  return rows;
}
