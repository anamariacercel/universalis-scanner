// Builds public/data/sources.json: for every marketable item, how it is
// obtained (craft / gather / mob drop / venture / voyage / currency exchange)
// with the level each route needs, plus the expansion it belongs to.
//
//   npm run build-data:sources
//
// Source data: FFXIV Teamcraft's extracts (the same data teamcraft.app uses)
// and Universalis's marketable-item list. Set DATA_CACHE=<dir> to keep the
// ~40 MB of downloads between local runs.

import { fetchCachedJson, fetchJson, writeJson } from './lib/fetchJson';
import { expansionName } from '../src/data/expansions';
import type { Source, SourcesData, CrafterCode, GathererCode } from '../src/lib/staples';

const TC = 'https://raw.githubusercontent.com/ffxiv-teamcraft/ffxiv-teamcraft/staging/libs/data/src/lib';
const OUT = 'public/data/sources.json';

// Teamcraft DataType values (libs/types … data-type.ts).
const T = { CRAFTED_BY: 1, TRADE_SOURCES: 2, VENDORS: 3, VOYAGES: 9, DROPS: 10, TREASURES: 13, VENTURES: 15 } as const;
const GATHERED_BY = 7;

const CRAFT_JOB: Record<number, CrafterCode> = { 8: 'CRP', 9: 'BSM', 10: 'ARM', 11: 'GSM', 12: 'LTW', 13: 'WVR', 14: 'ALC', 15: 'CUL' };
// Gathering node types: 0 mining, 1 quarrying, 2 logging, 3 harvesting, 4 spearfishing, -5 fishing.
const NODE_JOB: Record<number, GathererCode> = { 0: 'MIN', 1: 'MIN', 2: 'BTN', 3: 'BTN', 4: 'FSH', [-5]: 'FSH' };
// Retainer venture ClassJobCategory: 17 MIN, 18 BTN, 19 FSH, 34 DoW/DoM (hunting).
// Ventures without a category are random Quick Explorations — not a targeted source.
const VENTURE_JOB: Record<number, 'COMBAT' | GathererCode> = { 17: 'MIN', 18: 'BTN', 19: 'FSH', 34: 'COMBAT' };
const GIL = 1;
const MAX_TRADES = 3;

interface TcSource { type: number; data: any }

function minBy<T>(items: T[], key: (t: T) => number): T | undefined {
  let best: T | undefined;
  for (const it of items) if (best === undefined || key(it) < key(best)) best = it;
  return best;
}

function parseSources(
  itemId: number,
  raw: TcSource[],
  mobLevel: (id: number) => number | null,
  marketable: Set<number>,
  currencies: Set<number>,
): Source[] {
  const out: Source[] = [];
  for (const s of raw) {
    switch (s.type) {
      case T.CRAFTED_BY:
        for (const r of s.data as any[]) {
          const job = CRAFT_JOB[r.job];
          if (!job || r.isIslandRecipe) continue;
          out.push({
            k: 'craft', job, lvl: r.lvl, yield: r.yield ?? 1,
            ingredients: (r.ingredients ?? []).map((i: any) => [i.id, i.amount] as [number, number]),
          });
        }
        break;

      case GATHERED_BY: {
        const nodes: any[] = s.data?.nodes ?? [];
        const byJob = new Map<GathererCode, any[]>();
        for (const n of nodes) {
          const job = NODE_JOB[n.type];
          if (!job) continue;
          byJob.set(job, [...(byJob.get(job) ?? []), n]);
        }
        for (const [job, list] of byJob) {
          const lvl = Math.min(...list.map((n) => n.level ?? s.data.level ?? 1));
          const atLvl = list.filter((n) => (n.level ?? s.data.level) === lvl);
          out.push({
            k: 'gather', job, lvl,
            timed: atLvl.every((n) => n.limited),
            legendary: atLvl.every((n) => n.legendary),
          });
        }
        break;
      }

      case T.DROPS: {
        const levels = (s.data as any[]).map((d) => mobLevel(d.id));
        const known = levels.filter((l): l is number => l != null);
        out.push({ k: 'drop', lvl: known.length ? Math.min(...known) : null });
        break;
      }

      case T.VENTURES: {
        const best = new Map<'COMBAT' | GathererCode, number>();
        for (const v of s.data as any[]) {
          const job = VENTURE_JOB[v.category];
          if (!job) continue;
          best.set(job, Math.min(best.get(job) ?? Infinity, v.lvl ?? 1));
        }
        for (const [job, lvl] of best) out.push({ k: 'venture', job, lvl });
        break;
      }

      case T.VOYAGES:
        out.push({ k: 'voyage' });
        break;

      case T.VENDORS: {
        const regular = (s.data as any[]).filter((v) => !v.festival && v.price > 0);
        const cheapest = minBy(regular, (v) => v.price);
        if (cheapest) out.push({ k: 'vendor', price: cheapest.price });
        break;
      }

      case T.TRADE_SOURCES: {
        // Keep the cheapest trade per currency, up to MAX_TRADES currencies.
        const best = new Map<number, { cost: number; qty: number }>();
        for (const shop of s.data as any[]) {
          for (const tr of shop.trades ?? []) {
            const got = (tr.items ?? []).find((i: any) => i.id === itemId);
            if (!got || (tr.currencies ?? []).length !== 1) continue;
            const cur = tr.currencies[0];
            // Gil is a vendor, not an exchange. A marketable "currency" (garden crops,
            // Voidrake…) is really an item-for-item swap, not something you earn by playing.
            if (cur.id === GIL || !cur.amount || marketable.has(cur.id)) continue;
            const prev = best.get(cur.id);
            if (!prev || cur.amount / got.amount < prev.cost / prev.qty) best.set(cur.id, { cost: cur.amount, qty: got.amount || 1 });
          }
        }
        [...best.entries()].slice(0, MAX_TRADES).forEach(([currency, t]) => {
          currencies.add(currency);
          out.push({ k: 'trade', currency, cost: t.cost, qty: t.qty });
        });
        break;
      }

      case T.TREASURES:
        out.push({ k: 'treasure' });
        break;
    }
  }
  return out;
}

async function main() {
  console.log('Downloading Teamcraft data and the Universalis marketable list…');
  const [extracts, itemPatch, patchNames, names, monsters, marketable] = await Promise.all([
    fetchCachedJson<Record<string, { sources: TcSource[] }>>(`${TC}/extracts/extracts.json`),
    fetchCachedJson<Record<string, number>>(`${TC}/json/item-patch.json`),
    fetchCachedJson<Record<string, { id: number; ex: number }>>(`${TC}/json/patch-names.json`),
    fetchCachedJson<Record<string, { en: string }>>(`${TC}/json/items.json`),
    fetchCachedJson<Record<string, { positions?: Array<{ level: number }> }>>(`${TC}/json/monsters.json`),
    fetchJson<number[]>('https://universalis.app/api/v2/marketable'),
  ]);

  const patchEx = new Map<number, number>();
  for (const p of Object.values(patchNames)) patchEx.set(p.id, p.ex);

  const mobLevelCache = new Map<number, number | null>();
  const mobLevel = (id: number) => {
    if (!mobLevelCache.has(id)) {
      const levels = (monsters[id]?.positions ?? []).map((p) => p.level).filter((l) => l > 0);
      mobLevelCache.set(id, levels.length ? Math.min(...levels) : null);
    }
    return mobLevelCache.get(id)!;
  };

  const marketableSet = new Set(marketable);
  const currencies = new Set<number>();
  const items: SourcesData['items'] = {};
  const exSeen = new Set<number>();
  for (const id of marketable) {
    const name = names[id]?.en;
    if (!name) continue;
    const ex = patchEx.get(itemPatch[id]) ?? 0;
    exSeen.add(ex);
    items[id] = { name, ex, sources: parseSources(id, extracts[id]?.sources ?? [], mobLevel, marketableSet, currencies) };
  }

  const data: SourcesData = {
    generatedAt: new Date().toISOString(),
    expansions: [...exSeen].sort((a, b) => a - b).map((ex) => ({ ex, name: expansionName(ex) })),
    currencies: Object.fromEntries([...currencies].map((c) => [c, names[c]?.en ?? `#${c}`])),
    items,
  };
  const withSources = Object.values(items).filter((i) => i.sources.length).length;
  console.log(`  ${Object.keys(items).length} marketable items, ${withSources} with a known source`);
  writeJson(OUT, data);
}

main().catch((err) => { console.error(err); process.exit(1); });
