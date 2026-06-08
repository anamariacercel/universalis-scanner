// Curated XIVAPI search definitions for "scannable" item categories.
// We use the search endpoint to fetch lists of itemIds for a category, then
// feed those IDs into the Universalis batch endpoints.
//
// XIVAPI v2 search docs: https://v2.xivapi.com/docs/guides/search/
//
// ItemSearchCategory IDs (verified empirically against XIVAPI v2 in 2026):
//   43 = Medicine (tinctures / potions / gemdraughts)
//   45 = Meals (food)
//   54 = Dyes
//   57 = Materia
//   59 = Catalysts (Dark Matter + Glamour Prisms both live here — split by name)
//
// LevelItem thresholds tuned for Dawntrail (7.x) endgame:
//   690 = current top tier (Materia XI+XII, Gemdraughts, Alpaca Pasta meals)
//   640 = previous tier (Grade 8 Tinctures, Endwalker meals)
// If a future expansion bumps i-levels, raise the thresholds rather than
// having the scanner pick up stale tiers.

// ─── Axes ────────────────────────────────────────────────────────────────

// Investment tier — trader archetype. See CONTEXT.md › Investment tier.
export type TierId = 'consumables' | 'quick' | 'medium' | 'high';

// Strategy mode. See CONTEXT.md › Mode.
export type Mode = 'live' | 'oos';

// A (tier, mode) threshold template. `minVelocity` is interpreted by the
// engine per mode: sales-per-day in live, sales-history-total in OOS (the
// engine swap lands in Step 4 — this is data only for now).
export interface TierTemplate {
  tierId: TierId;
  mode: Mode;
  minVelocity: number;
  maxLastSaleHours: number;
  minProfitGil: number;
  minRoiPercent: number;
}

// A scannable category — an XIVAPI search expression plus the investment tiers
// it sensibly pairs with. `permittedTiers: []` means untiered (the broad
// "All marketable" escape hatch). See CONTEXT.md › Category.
export interface Category {
  id: string;
  label: string;
  description: string;
  search: string;
  permittedTiers: TierId[];
  oosAvailable: boolean;
  // Optional higher scan ceiling for wide-coverage categories.
  maxItems?: number;
}

// ─── Tier templates, keyed by (tierId, mode) ──────────────────────────────
// Consumables × OOS is intentionally absent — OOS windows on consumables are
// too brief to act on through a non-realtime scan (see CONTEXT.md › OOS mode).
export const TIERS: Record<TierId, Partial<Record<Mode, TierTemplate>>> = {
  consumables: {
    live: { tierId: 'consumables', mode: 'live', minVelocity: 20, maxLastSaleHours: 4, minProfitGil: 1000, minRoiPercent: 15 },
    // No OOS cell: consumable out-of-stock windows close before a non-realtime
    // scan can surface them.
  },
  quick: {
    live: { tierId: 'quick', mode: 'live', minVelocity: 5, maxLastSaleHours: 48, minProfitGil: 5000, minRoiPercent: 25 },
    oos: { tierId: 'quick', mode: 'oos', minVelocity: 3, maxLastSaleHours: 48, minProfitGil: 100, minRoiPercent: 99 },
  },
  medium: {
    live: { tierId: 'medium', mode: 'live', minVelocity: 2, maxLastSaleHours: 168, minProfitGil: 75000, minRoiPercent: 20 },
    oos: { tierId: 'medium', mode: 'oos', minVelocity: 1, maxLastSaleHours: 168, minProfitGil: 5000, minRoiPercent: 75 },
  },
  high: {
    live: { tierId: 'high', mode: 'live', minVelocity: 1, maxLastSaleHours: 336, minProfitGil: 300000, minRoiPercent: 15 },
    oos: { tierId: 'high', mode: 'oos', minVelocity: 1, maxLastSaleHours: 336, minProfitGil: 50000, minRoiPercent: 50 },
  },
};

// ─── Categories ───────────────────────────────────────────────────────────
export const CATEGORIES: Category[] = [
  {
    id: 'materia-current',
    label: 'Materia — current tier (XI & XII)',
    description: 'Grades XI + XII (both ilvl 690). Highest velocity for current melds.',
    search: '+ItemSearchCategory=57 +LevelItem>=690',
    permittedTiers: ['consumables'],
    oosAvailable: false,
  },
  {
    id: 'meals',
    label: 'Raid Food (current tier)',
    description: 'Current-tier meals — peak demand during weekly raid lockouts.',
    search: '+ItemSearchCategory=45 +LevelItem>=690',
    permittedTiers: ['consumables'],
    oosAvailable: false,
  },
  {
    id: 'potions',
    label: 'Tinctures & Gemdraughts (current)',
    description: 'Current-tier Gemdraughts (DT) and HQ tinctures.',
    search: '+ItemSearchCategory=43 +LevelItem>=690',
    permittedTiers: ['consumables'],
    oosAvailable: false,
  },
  {
    id: 'dark-matter',
    label: 'Dark Matter',
    description: 'Crafting catalyst — steady repair-driven demand across all crafters.',
    // Dark Matter and Glamour Prisms share ItemSearchCategory 59 (Catalysts);
    // split by name. Verified via `npm run verify-categories`.
    search: '+ItemSearchCategory=59 +Name~"Dark Matter"',
    permittedTiers: ['consumables'],
    oosAvailable: false,
  },
  {
    id: 'glamour-prisms',
    label: 'Glamour Prisms',
    description: 'Glamour catalyst — continuous demand from fashion churn.',
    search: '+ItemSearchCategory=59 +Name~"Glamour Prism"',
    permittedTiers: ['consumables'],
    oosAvailable: false,
  },
  {
    id: 'furniture',
    label: 'Furniture',
    description: 'Housing furnishings — fixtures, tables, chairs, rugs and decor.',
    search: '+ItemSearchCategory=56',
    permittedTiers: ['quick', 'medium', 'high'],
    oosAvailable: true,
  },
  {
    id: 'glamour-gear',
    label: 'Glamour Gear',
    description: 'Fashion-flip gear — desirable looks, not stat pieces. Slow turnover.',
    // ItemSearchCategory 31–38 = wearable armor (Head, Body, Legs, Hands, Feet,
    // Waist + under-layers). Verified via `npm run verify-categories`.
    search: '+ItemSearchCategory>=31 +ItemSearchCategory<=38',
    permittedTiers: ['medium', 'high'],
    oosAvailable: true,
  },
  {
    id: 'collectables',
    label: 'Collectables (mounts/minions/rolls)',
    description: 'Mounts, minions and Triple Triad cards. Patient, high-spread flips.',
    search: '+ItemSearchCategory=75',
    permittedTiers: ['medium', 'high'],
    oosAvailable: true,
  },
  {
    id: 'materials',
    label: 'Materials & Trade Goods',
    description: 'Crafting mats and trade goods — bread-and-butter crafter supply flips.',
    // ItemSearchCategory 47–53 = Stone, Metal, Lumber, Cloth, Leather, Bone,
    // Reagents. Verified via `npm run verify-categories`.
    search: '+ItemSearchCategory>=47 +ItemSearchCategory<=53',
    permittedTiers: ['quick', 'medium'],
    oosAvailable: true,
  },
  {
    id: 'dyes',
    label: 'Dyes',
    description: 'Dyes — niche but reliable spreads on popular colours.',
    search: '+ItemSearchCategory=54',
    permittedTiers: ['medium'],
    oosAvailable: true,
  },
  {
    id: 'all-marketable',
    label: 'All marketable items (slow scan)',
    description:
      'Every item with a market-board category. Slow (~30s–2min) but finds opportunities outside the curated presets.',
    // ItemSearchCategory>=1 means "has a market-board category" = listable.
    search: '+ItemSearchCategory>=1',
    permittedTiers: [],
    oosAvailable: true,
    maxItems: 2000,
  },
];

// ─── Legacy shim ───────────────────────────────────────────────────────────
// Reproduces the 6-preset surface from `main` so the App keeps scanning
// identically while the matrix is wired up. Removed in Step 8.

export interface PresetThresholds {
  minSalesPerDay: number;
  maxLastSaleHours: number;
  minProfitGil: number;
  minRoiPercent: number;
  maxItems?: number;
}

export interface Preset {
  id: string;
  label: string;
  description: string;
  search: string;
  thresholds: PresetThresholds;
}

function category(id: string): Category {
  const c = CATEGORIES.find((x) => x.id === id);
  if (!c) throw new Error(`LEGACY_PRESETS: unknown category "${id}"`);
  return c;
}

function tier(tierId: TierId, mode: Mode): TierTemplate {
  const t = TIERS[tierId][mode];
  if (!t) throw new Error(`LEGACY_PRESETS: missing tier template (${tierId}, ${mode})`);
  return t;
}

// A consumable preset = its category's search/copy + the Consumables×Live
// thresholds. These three line up exactly with the new tier template.
function consumablePreset(categoryId: string): Preset {
  const c = category(categoryId);
  const t = tier('consumables', 'live');
  return {
    id: c.id,
    label: c.label,
    description: c.description,
    search: c.search,
    thresholds: {
      minSalesPerDay: t.minVelocity,
      maxLastSaleHours: t.maxLastSaleHours,
      minProfitGil: t.minProfitGil,
      minRoiPercent: t.minRoiPercent,
    },
  };
}

export const LEGACY_PRESETS: Preset[] = [
  consumablePreset('materia-current'),
  // materia-all / darkmatter: dropped in the matrix (Step 8), so they carry
  // their historical thresholds as literals rather than deriving from a
  // category that no longer exists.
  {
    id: 'materia-all',
    label: 'Materia — all grades',
    description: 'All Materia I–XII. Most lower grades are dead; use only for exploration.',
    search: '+ItemSearchCategory=57',
    thresholds: { minSalesPerDay: 3, maxLastSaleHours: 48, minProfitGil: 500, minRoiPercent: 15 },
  },
  consumablePreset('meals'),
  consumablePreset('potions'),
  {
    // Search/copy from the All-marketable category; thresholds are this
    // preset's own historical loose set (no tier template matches them).
    id: 'all-market',
    label: category('all-marketable').label,
    description: category('all-marketable').description,
    search: category('all-marketable').search,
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
