import { describe, it, expect } from 'vitest';
import {
  findStaples, eligibleSources, craftMargin, expansionFloorLevel, THRESHOLD_PRESETS,
  type Profile, type SourcesData, type MarketData, type MarketRow, type Source,
} from './staples';

const maxed: Profile['levels'] = {
  CRP: 100, BSM: 100, ARM: 100, GSM: 100, LTW: 100, WVR: 100, ALC: 100, CUL: 100,
  MIN: 100, BTN: 100, FSH: 100, COMBAT: 100, RETAINER: 100,
};
const allKinds: Profile['kinds'] = { craft: true, gather: true, drop: true, venture: true, voyage: true, trade: true };
const profile = (over: Partial<Profile> = {}): Profile => ({ expansions: [], levels: { ...maxed }, kinds: { ...allKinds }, ...over });

const stableRow = (id: number, over: Partial<MarketRow> = {}): MarketRow => ({
  id, hq: false, price: 400, sales: 300, spanDays: 30, salesPerDay: 10, unitsPerDay: 500,
  activeDayFrac: 1, timeCV: 0.1, worldCV: 0.1, trend: 1, perWorld: [[100, 410], [50, 390]], ...over,
});

const sources: SourcesData = {
  generatedAt: '2026-12-15',
  expansions: [{ ex: 0, name: 'A Realm Reborn' }, { ex: 1, name: 'Heavensward' }],
  currencies: { '26807': 'Bicolor Gemstone' },
  items: {
    // Yak Milk: HW mob drop + hunting venture + vendor ceiling.
    '12888': { name: 'Yak Milk', ex: 1, sources: [
      { k: 'drop', lvl: 51 }, { k: 'venture', job: 'COMBAT', lvl: 51 }, { k: 'vendor', price: 617 },
    ] },
    // Fermented Butter: CUL 53, 5 Yak Milk + 7 Fire Shards → 3.
    '12895': { name: 'Fermented Butter', ex: 1, sources: [
      { k: 'craft', job: 'CUL', lvl: 53, yield: 3, ingredients: [[12888, 5], [2, 7]] },
    ] },
    '12534': { name: 'Mythrite Ore', ex: 1, sources: [{ k: 'gather', job: 'MIN', lvl: 55, timed: false, legendary: false }] },
    '5116': { name: 'Cobalt Ore', ex: 0, sources: [{ k: 'gather', job: 'MIN', lvl: 50, timed: false, legendary: false }] },
    '43961': { name: 'Voucher', ex: 5, sources: [{ k: 'trade', currency: 26807, cost: 100, qty: 1 }] },
  },
};

const market: MarketData = {
  generatedAt: '2026-12-15', dataCenter: 'Light', windowDays: 30, worlds: ['Raiden', 'Lich'],
  prices: { '12888': [400, null], '2': [60, null] },
  rows: [stableRow(12888), stableRow(12895, { hq: true, perWorld: [[120, 1000], [10, 900]] }), stableRow(12534), stableRow(5116), stableRow(43961)],
};

describe('eligibleSources', () => {
  it('gates crafting and gathering on the matching job level', () => {
    const recipe: Source = { k: 'craft', job: 'CUL', lvl: 53, yield: 1, ingredients: [] };
    expect(eligibleSources([recipe], 1, profile({ levels: { ...maxed, CUL: 52 } }))).toEqual([]);
    expect(eligibleSources([recipe], 1, profile({ levels: { ...maxed, CUL: 53 } }))).toEqual([recipe]);
  });

  it('falls back to the expansion floor for mobs with no known level', () => {
    const drop: Source = { k: 'drop', lvl: null };
    expect(expansionFloorLevel(1)).toBe(50);
    expect(eligibleSources([drop], 1, profile({ levels: { ...maxed, COMBAT: 49 } }))).toEqual([]);
    expect(eligibleSources([drop], 1, profile({ levels: { ...maxed, COMBAT: 50 } }))).toEqual([drop]);
  });

  it('respects source-kind toggles and never treats vendors as a farm', () => {
    const list: Source[] = [{ k: 'voyage' }, { k: 'vendor', price: 10 }, { k: 'treasure' }];
    expect(eligibleSources(list, 0, profile())).toEqual([{ k: 'voyage' }]);
    expect(eligibleSources(list, 0, profile({ kinds: { ...allKinds, voyage: false } }))).toEqual([]);
  });
});

describe('craftMargin', () => {
  it('costs materials per unit of yield and counts unpriced ingredients', () => {
    const m = craftMargin({ k: 'craft', job: 'CUL', lvl: 53, yield: 3, ingredients: [[12888, 5], [2, 7], [999, 1]] }, 1000, market.prices);
    expect(m.matCost).toBe(Math.round((5 * 400 + 7 * 60) / 3));
    expect(m.net).toBe(Math.round(1000 * 0.95 - (5 * 400 + 7 * 60) / 3));
    expect(m.missingPrices).toBe(1);
  });
});

describe('findStaples', () => {
  const strict = THRESHOLD_PRESETS.strict;

  it('returns items the player can make, priced on the home world', () => {
    const rows = findStaples(sources, market, 'Raiden', profile(), strict);
    const milk = rows.find((r) => r.id === 12888)!;
    expect(milk.homePrice).toBe(410);
    expect(milk.homeUnitsPerDay).toBe(100);
    expect(milk.vendorPrice).toBe(617);
    expect(milk.sources.map((s) => s.label)).toEqual(['Mob drop 51', 'Venture hunting 51']);
    const voucher = rows.find((r) => r.id === 43961)!;
    expect(voucher.trade?.gilPerCurrency).toBeCloseTo((410 * 0.95) / 100, 2);
  });

  it('filters by expansion', () => {
    const rows = findStaples(sources, market, 'Raiden', profile({ expansions: [0] }), strict);
    expect(rows.map((r) => r.id)).toEqual([5116]);
  });

  it('drops items the player is too low level for', () => {
    const low = profile({ levels: { ...maxed, MIN: 54, CUL: 1, COMBAT: 1, RETAINER: 1 }, kinds: { ...allKinds, trade: false } });
    expect(findStaples(sources, market, 'Raiden', low, strict).map((r) => r.id)).toEqual([5116]);
  });

  it('drops unstable or thin markets', () => {
    const noisy: MarketData = { ...market, rows: [
      stableRow(12888, { timeCV: 0.5 }),
      stableRow(12534, { trend: 1.6 }),
      stableRow(5116, { perWorld: [[0.1, 400], [50, 400]] }),
      stableRow(12895, { worldCV: null }),
    ] };
    expect(findStaples(sources, noisy, 'Raiden', profile(), strict)).toEqual([]);
  });

  it('falls back to the DC median when the home world has too few sales', () => {
    const thin: MarketData = { ...market, rows: [stableRow(5116, { perWorld: [[5, null], [50, 400]] })] };
    const [row] = findStaples(sources, thin, 'Raiden', profile(), strict);
    expect(row.homePrice).toBe(400);
    expect(row.homePriceFromDc).toBe(true);
  });
});
