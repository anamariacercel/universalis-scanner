import { describe, it, expect } from 'vitest';
import { LEGACY_PRESETS, CATEGORIES, TIERS, type TierId } from './presets';

const CONSUMABLE_IDS = ['materia-current', 'meals', 'potions', 'dark-matter', 'glamour-prisms'];
const FLIP_IDS = ['furniture', 'glamour-gear', 'collectables', 'materials', 'dyes'];
const cat = (id: string) => CATEGORIES.find((c) => c.id === id)!;

// Frozen snapshot of the 6 presets exactly as they existed on `main` before the
// matrix refactor. LEGACY_PRESETS must reproduce this byte-for-byte so that the
// App — which still drives scans off this surface — produces identical results.
// This is the regression guard for "no behavior change" (issue 1, Step 1).
const FROZEN_MAIN_PRESETS = [
  {
    id: 'materia-current',
    label: 'Materia — current tier (XI & XII)',
    description: 'Grades XI + XII (both ilvl 690). Highest velocity for current melds.',
    search: '+ItemSearchCategory=57 +LevelItem>=690',
    thresholds: { minSalesPerDay: 20, maxLastSaleHours: 4, minProfitGil: 1000, minRoiPercent: 15 },
  },
  {
    id: 'materia-all',
    label: 'Materia — all grades',
    description: 'All Materia I–XII. Most lower grades are dead; use only for exploration.',
    search: '+ItemSearchCategory=57',
    thresholds: { minSalesPerDay: 3, maxLastSaleHours: 48, minProfitGil: 500, minRoiPercent: 15 },
  },
  {
    id: 'meals',
    label: 'Raid Food (current tier)',
    description: 'Current-tier meals — peak demand during weekly raid lockouts.',
    search: '+ItemSearchCategory=45 +LevelItem>=690',
    thresholds: { minSalesPerDay: 20, maxLastSaleHours: 4, minProfitGil: 1000, minRoiPercent: 15 },
  },
  {
    id: 'potions',
    label: 'Tinctures & Gemdraughts (current)',
    description: 'Current-tier Gemdraughts (DT) and HQ tinctures.',
    search: '+ItemSearchCategory=43 +LevelItem>=690',
    thresholds: { minSalesPerDay: 20, maxLastSaleHours: 4, minProfitGil: 1000, minRoiPercent: 15 },
  },
  {
    id: 'all-market',
    label: 'All marketable items (slow scan)',
    description:
      'Every item with a market-board category. Slow (~30s–2min) but finds opportunities outside the curated presets.',
    search: '+ItemSearchCategory>=1',
    thresholds: { minSalesPerDay: 0.2, maxLastSaleHours: 168, minProfitGil: 500, minRoiPercent: 10, maxItems: 2000 },
  },
  {
    id: 'darkmatter',
    label: 'Other (Dark Matter, dyes, glamour)',
    description: 'Dark Matter, dyes, glamour prisms, dispellers. Mixed/slow velocity.',
    search: '+ItemSearchCategory=59',
    thresholds: { minSalesPerDay: 0.2, maxLastSaleHours: 168, minProfitGil: 200, minRoiPercent: 10 },
  },
];

describe('LEGACY_PRESETS', () => {
  it('reproduces the pre-refactor 6 presets exactly', () => {
    expect(LEGACY_PRESETS).toEqual(FROZEN_MAIN_PRESETS);
  });
});

describe('CATEGORIES', () => {
  it('holds exactly the 11 matrix categories', () => {
    // 5 consumable + 5 flip + 1 untiered escape hatch.
    const expected = [
      'materia-current',
      'meals',
      'potions',
      'dark-matter',
      'glamour-prisms',
      'furniture',
      'glamour-gear',
      'collectables',
      'materials',
      'dyes',
      'all-marketable',
    ];
    expect(CATEGORIES.map((c) => c.id).sort()).toEqual([...expected].sort());
  });

  it('pairs consumable categories with exactly the Consumables tier', () => {
    for (const id of CONSUMABLE_IDS) {
      expect(cat(id).permittedTiers).toEqual(['consumables']);
    }
  });

  it('never offers the Consumables tier on a flip category', () => {
    for (const id of FLIP_IDS) {
      expect(cat(id).permittedTiers).not.toContain('consumables');
      expect(cat(id).permittedTiers.length).toBeGreaterThan(0);
    }
  });

  it('leaves the All-marketable escape hatch untiered', () => {
    expect(cat('all-marketable').permittedTiers).toEqual([]);
  });

  it('disables OOS on consumables and enables it on flip + All-marketable', () => {
    // OOS windows on consumables are too brief to act on (CONTEXT.md › OOS).
    for (const id of CONSUMABLE_IDS) expect(cat(id).oosAvailable).toBe(false);
    for (const id of [...FLIP_IDS, 'all-marketable']) expect(cat(id).oosAvailable).toBe(true);
  });
});

describe('TIERS', () => {
  it('populates every (tier, mode) cell except Consumables × OOS', () => {
    const present: string[] = [];
    for (const tierId of Object.keys(TIERS) as TierId[]) {
      for (const mode of ['live', 'oos'] as const) {
        if (TIERS[tierId][mode]) present.push(`${tierId}.${mode}`);
      }
    }
    expect(present.sort()).toEqual(
      [
        'consumables.live',
        'quick.live',
        'quick.oos',
        'medium.live',
        'medium.oos',
        'high.live',
        'high.oos',
      ].sort(),
    );
    expect(TIERS.consumables.oos).toBeUndefined();
  });

  it('matches the threshold templates from the parent plan', () => {
    expect(TIERS.consumables.live).toEqual({ tierId: 'consumables', mode: 'live', minVelocity: 20, maxLastSaleHours: 4, minProfitGil: 1000, minRoiPercent: 15 });
    expect(TIERS.quick.live).toEqual({ tierId: 'quick', mode: 'live', minVelocity: 5, maxLastSaleHours: 48, minProfitGil: 5000, minRoiPercent: 25 });
    expect(TIERS.quick.oos).toEqual({ tierId: 'quick', mode: 'oos', minVelocity: 3, maxLastSaleHours: 48, minProfitGil: 100, minRoiPercent: 99 });
    expect(TIERS.medium.live).toEqual({ tierId: 'medium', mode: 'live', minVelocity: 2, maxLastSaleHours: 168, minProfitGil: 75000, minRoiPercent: 20 });
    expect(TIERS.medium.oos).toEqual({ tierId: 'medium', mode: 'oos', minVelocity: 1, maxLastSaleHours: 168, minProfitGil: 5000, minRoiPercent: 75 });
    expect(TIERS.high.live).toEqual({ tierId: 'high', mode: 'live', minVelocity: 1, maxLastSaleHours: 336, minProfitGil: 300000, minRoiPercent: 15 });
    expect(TIERS.high.oos).toEqual({ tierId: 'high', mode: 'oos', minVelocity: 1, maxLastSaleHours: 336, minProfitGil: 50000, minRoiPercent: 50 });
  });
});

describe('matrix integrity', () => {
  it('every permitted tier resolves to a Live template', () => {
    for (const c of CATEGORIES) {
      for (const tierId of c.permittedTiers) {
        expect(TIERS[tierId].live, `${c.id} permits ${tierId} but ${tierId}.live is missing`).toBeDefined();
      }
    }
  });

  it('every OOS-available category has an OOS template for each permitted tier', () => {
    for (const c of CATEGORIES.filter((c) => c.oosAvailable)) {
      for (const tierId of c.permittedTiers) {
        expect(TIERS[tierId].oos, `${c.id} is OOS-available but ${tierId}.oos is missing`).toBeDefined();
      }
    }
  });
});
