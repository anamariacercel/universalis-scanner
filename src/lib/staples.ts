// Staples engine: items whose price holds steady over time and across worlds,
// that sell every day, and that the player can produce with their own job
// levels. Pure filtering over two precomputed files that the nightly GitHub
// Action publishes next to the app:
//
//   data/sources.json        — how each marketable item is obtained, with level
//                              requirements and its expansion (scripts/build-sources.ts)
//   data/market/{DC}.json    — 30-day stability stats per item for one data
//                              center, with per-world volume and price (scripts/build-market.ts)
//
// The browser makes no Universalis requests in this mode.

import type { MarketStats } from './marketStats';

export const CRAFTERS = ['CRP', 'BSM', 'ARM', 'GSM', 'LTW', 'WVR', 'ALC', 'CUL'] as const;
export const GATHERERS = ['MIN', 'BTN', 'FSH'] as const;
export type CrafterCode = (typeof CRAFTERS)[number];
export type GathererCode = (typeof GATHERERS)[number];
export type LevelKey = CrafterCode | GathererCode | 'COMBAT' | 'RETAINER';

export const LEVEL_LABELS: Record<LevelKey, string> = {
  CRP: 'Carpenter', BSM: 'Blacksmith', ARM: 'Armorer', GSM: 'Goldsmith',
  LTW: 'Leatherworker', WVR: 'Weaver', ALC: 'Alchemist', CUL: 'Culinarian',
  MIN: 'Miner', BTN: 'Botanist', FSH: 'Fisher',
  COMBAT: 'Combat job', RETAINER: 'Retainer',
};

// ─── Data file shapes ──────────────────────────────────────────────────────

export type Source =
  | { k: 'craft'; job: CrafterCode; lvl: number; yield: number; ingredients: Array<[number, number]> }
  | { k: 'gather'; job: GathererCode; lvl: number; timed: boolean; legendary: boolean }
  | { k: 'drop'; lvl: number | null }
  | { k: 'venture'; job: 'COMBAT' | GathererCode; lvl: number }
  | { k: 'voyage' }
  | { k: 'trade'; currency: number; cost: number; qty: number }
  | { k: 'vendor'; price: number }
  | { k: 'treasure' };

export interface Expansion {
  ex: number;
  name: string;
}

export interface SourcesData {
  generatedAt: string;
  expansions: Expansion[];
  currencies: Record<string, string>;
  items: Record<string, { name: string; ex: number; sources: Source[] }>;
}

export interface MarketRow extends MarketStats {
  id: number;
  hq: boolean;
}

export interface MarketData {
  generatedAt: string;
  dataCenter: string;
  windowDays: number;
  worlds: string[];
  // DC-wide average sale price per item: [NQ, HQ]. Used to cost craft materials.
  prices: Record<string, [number | null, number | null]>;
  rows: MarketRow[];
}

// ─── Player profile + thresholds ───────────────────────────────────────────

export type SourceKind = 'craft' | 'gather' | 'drop' | 'venture' | 'voyage' | 'trade';

export const SOURCE_KIND_LABELS: Record<SourceKind, string> = {
  craft: 'Crafting',
  gather: 'Gathering & fishing',
  drop: 'Mob drops',
  venture: 'Retainer ventures',
  voyage: 'Airship / submarine voyages',
  trade: 'Currency exchanges (scrips, gemstones…)',
};

export interface Profile {
  expansions: number[];               // `ex` values; empty = all
  levels: Record<LevelKey, number>;
  kinds: Record<SourceKind, boolean>;
}

export interface StapleThresholds {
  maxTimeCV: number;           // price swing over the window
  maxWorldCV: number;          // price gap between worlds
  minActiveDayFrac: number;    // share of days with sales
  maxTrendDrift: number;       // last-7-days median within ±this of the rest
  minHomeUnitsPerDay: number;
  minPrice: number;
}

export const THRESHOLD_PRESETS: Record<'strict' | 'loose', StapleThresholds> = {
  strict: { maxTimeCV: 0.2, maxWorldCV: 0.2, minActiveDayFrac: 0.85, maxTrendDrift: 0.2, minHomeUnitsPerDay: 1, minPrice: 150 },
  // Older-expansion markets are thinner and noisier; strict hides most of them.
  loose: { maxTimeCV: 0.3, maxWorldCV: 0.3, minActiveDayFrac: 0.6, maxTrendDrift: 0.25, minHomeUnitsPerDay: 0.3, minPrice: 100 },
};

// A window shorter than this can't say much about stability.
const MIN_SPAN_DAYS = 20;
const MB_TAX = 0.05;

// Mobs without a known level fall back to the expansion's starting level.
export function expansionFloorLevel(ex: number): number {
  return ex <= 0 ? 1 : 40 + ex * 10;
}

// ─── Output ────────────────────────────────────────────────────────────────

export interface EligibleSource {
  kind: SourceKind;
  label: string;
}

export interface CraftMargin {
  job: CrafterCode;
  lvl: number;
  matCost: number;        // per unit, buying every material at the DC average
  net: number;            // per unit after 5% tax
  missingPrices: number;  // ingredients with no market price (cost understated)
}

export interface TradeRate {
  currency: string;
  cost: number;
  gilPerCurrency: number;
}

export interface StapleRow {
  id: number;
  name: string;
  hq: boolean;
  ex: number;
  homePrice: number;
  homePriceFromDc: boolean;   // home world had too few sales; DC median shown
  homeUnitsPerDay: number;
  homeGilPerDay: number;
  dcUnitsPerDay: number;
  timeCV: number;
  worldCV: number;
  trend: number;
  activeDayFrac: number;
  sources: EligibleSource[];
  craft: CraftMargin | null;
  trade: TradeRate | null;
  vendorPrice: number | null;   // NPC price — a hard ceiling on the market price
}

function sourceLabel(s: Source, ex: number): string {
  switch (s.k) {
    case 'craft': return `${s.job} ${s.lvl}`;
    // Teamcraft also flags ARR's level-50 unspoiled nodes as legendary, but
    // folklore tomes (what "legendary" means to a player) start at level 60.
    case 'gather': return `${s.job} ${s.lvl}${s.legendary && s.lvl >= 60 ? ' legendary' : s.timed ? ' timed' : ''}`;
    case 'drop': return s.lvl == null ? `Mob drop (~${expansionFloorLevel(ex)})` : `Mob drop ${s.lvl}`;
    case 'venture': return `Venture ${s.job === 'COMBAT' ? 'hunting' : s.job} ${s.lvl}`;
    case 'voyage': return 'Voyages';
    default: return s.k;
  }
}

// Which of an item's sources this player can actually use.
export function eligibleSources(sources: Source[], ex: number, profile: Profile): Source[] {
  const { levels, kinds } = profile;
  return sources.filter((s) => {
    switch (s.k) {
      case 'craft': return kinds.craft && levels[s.job] >= s.lvl;
      case 'gather': return kinds.gather && levels[s.job] >= s.lvl;
      case 'drop': return kinds.drop && levels.COMBAT >= (s.lvl ?? expansionFloorLevel(ex));
      case 'venture': return kinds.venture && levels.RETAINER >= s.lvl;
      case 'voyage': return kinds.voyage;
      case 'trade': return kinds.trade;
      default: return false;   // vendor / treasure are info, not something to farm
    }
  });
}

function unitPrice(prices: MarketData['prices'], id: number): number | null {
  const p = prices[id];
  if (!p) return null;
  return p[0] ?? p[1] ?? null;
}

export function craftMargin(
  recipe: Extract<Source, { k: 'craft' }>,
  sellPrice: number,
  prices: MarketData['prices'],
): CraftMargin {
  let cost = 0;
  let missing = 0;
  for (const [id, amount] of recipe.ingredients) {
    const p = unitPrice(prices, id);
    if (p == null) missing++; else cost += p * amount;
  }
  const perUnit = cost / Math.max(1, recipe.yield);
  return {
    job: recipe.job,
    lvl: recipe.lvl,
    matCost: Math.round(perUnit),
    net: Math.round(sellPrice * (1 - MB_TAX) - perUnit),
    missingPrices: missing,
  };
}

export function passesThresholds(row: MarketRow, homeUnits: number, homePrice: number, t: StapleThresholds): boolean {
  if (row.spanDays < MIN_SPAN_DAYS) return false;
  if (row.timeCV == null || row.timeCV > t.maxTimeCV) return false;
  if (row.worldCV == null || row.worldCV > t.maxWorldCV) return false;
  if (row.trend == null || Math.abs(row.trend - 1) > t.maxTrendDrift) return false;
  if (row.activeDayFrac < t.minActiveDayFrac) return false;
  if (homeUnits < t.minHomeUnitsPerDay) return false;
  if (homePrice < t.minPrice) return false;
  return true;
}

export function findStaples(
  sources: SourcesData,
  market: MarketData,
  homeWorld: string,
  profile: Profile,
  thresholds: StapleThresholds,
): StapleRow[] {
  const homeIdx = market.worlds.indexOf(homeWorld);
  const exFilter = profile.expansions.length ? new Set(profile.expansions) : null;
  const out: StapleRow[] = [];

  for (const row of market.rows) {
    const item = sources.items[row.id];
    if (!item) continue;
    if (exFilter && !exFilter.has(item.ex)) continue;

    const home = homeIdx >= 0 ? row.perWorld[homeIdx] : undefined;
    const homeUnits = home?.[0] ?? 0;
    const homePriceFromDc = home?.[1] == null;
    const homePrice = home?.[1] ?? row.price;
    if (!passesThresholds(row, homeUnits, homePrice, thresholds)) continue;

    const usable = eligibleSources(item.sources, item.ex, profile);
    if (usable.length === 0) continue;

    let craft: CraftMargin | null = null;
    for (const s of usable) {
      if (s.k !== 'craft') continue;
      const m = craftMargin(s, homePrice, market.prices);
      if (!craft || m.net > craft.net) craft = m;
    }

    let trade: TradeRate | null = null;
    for (const s of usable) {
      if (s.k !== 'trade') continue;
      const rate = (homePrice * s.qty * (1 - MB_TAX)) / s.cost;
      if (!trade || rate > trade.gilPerCurrency) {
        trade = { currency: sources.currencies[s.currency] ?? `#${s.currency}`, cost: s.cost, gilPerCurrency: Math.round(rate * 100) / 100 };
      }
    }

    const labels: EligibleSource[] = [];
    const seen = new Set<string>();
    for (const s of usable) {
      if (s.k === 'trade' || s.k === 'vendor' || s.k === 'treasure') continue;
      const label = sourceLabel(s, item.ex);
      if (seen.has(label)) continue;
      seen.add(label);
      labels.push({ kind: s.k, label });
    }
    if (trade) labels.push({ kind: 'trade', label: `${trade.cost} ${trade.currency}` });

    const vendor = item.sources.find((s): s is Extract<Source, { k: 'vendor' }> => s.k === 'vendor');
    out.push({
      id: row.id,
      name: item.name,
      hq: row.hq,
      ex: item.ex,
      homePrice,
      homePriceFromDc,
      homeUnitsPerDay: homeUnits,
      homeGilPerDay: Math.round(homePrice * homeUnits),
      dcUnitsPerDay: row.unitsPerDay,
      timeCV: row.timeCV!,
      worldCV: row.worldCV!,
      trend: row.trend!,
      activeDayFrac: row.activeDayFrac,
      sources: labels,
      craft,
      trade,
      vendorPrice: vendor?.price ?? null,
    });
  }
  out.sort((a, b) => b.homeGilPerDay - a.homeGilPerDay);
  return out;
}

// ─── Loading ───────────────────────────────────────────────────────────────

const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/${path}`;

// A missing file is a 404 on GitHub Pages, but the Vite dev server answers
// with index.html instead — treat anything that isn't JSON as missing.
async function loadJson<T>(path: string, missingMessage: string): Promise<T> {
  const res = await fetch(dataUrl(path));
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) throw new Error(missingMessage);
  return res.json();
}

export function loadSources(): Promise<SourcesData> {
  return loadJson('sources.json', 'Item source data not found. Run "npm run build-data" or wait for the nightly deploy.');
}

export function loadMarket(dataCenter: string): Promise<MarketData> {
  return loadJson(
    `market/${encodeURIComponent(dataCenter)}.json`,
    `No market data for ${dataCenter} yet. Run "npm run build-data -- --dc ${dataCenter}" or wait for the nightly deploy.`,
  );
}
