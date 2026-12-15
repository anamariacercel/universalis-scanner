// Price-stability and sales-consistency stats for one item (one quality) over
// a window of sales history. Shared by the nightly market build
// (scripts/build-market.ts) and the unit tests. Pure — no I/O.

export interface Sale {
  timestamp: number;      // unix seconds
  pricePerUnit: number;
  quantity: number;
  worldName: string;
}

export interface MarketStats {
  price: number;            // median unit price across the DC (outliers trimmed)
  sales: number;            // sales in the window after trimming
  spanDays: number;         // days of history the window actually covers
  salesPerDay: number;
  unitsPerDay: number;
  activeDayFrac: number;    // share of days with at least one sale
  timeCV: number | null;    // coefficient of variation of daily median prices
  worldCV: number | null;   // coefficient of variation of per-world median prices
  trend: number | null;     // median of last 7 days / median of the rest
  // Aligned with the `worlds` argument: [units/day, median price | null].
  perWorld: Array<[number, number | null]>;
}

const DAY = 86400;
// A sale more than 3× above or below the window median is a typo, bait or a
// fire sale — it says nothing about the going rate.
const OUTLIER_FACTOR = 3;
const MIN_DAY_SALES = 2;       // a day needs ≥2 sales to contribute a daily median
const MIN_WORLD_SALES = 5;     // a world needs ≥5 sales to contribute a median
const TREND_DAYS = 7;

export function median(nums: number[]): number {
  if (nums.length === 0) return NaN;
  const s = [...nums].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function coefficientOfVariation(nums: number[]): number | null {
  if (nums.length < 2) return null;
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  if (mean === 0) return null;
  const variance = nums.reduce((a, x) => a + (x - mean) ** 2, 0) / nums.length;
  return Math.sqrt(variance) / mean;
}

const round = (n: number, dp: number) => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};

export function computeMarketStats(
  sales: Sale[],
  worlds: string[],
  nowSeconds: number,
  windowDays: number,
): MarketStats | null {
  const inWindow = sales.filter((s) => nowSeconds - s.timestamp <= windowDays * DAY);
  if (inWindow.length === 0) return null;

  const overall = median(inWindow.map((s) => s.pricePerUnit));
  const clean = inWindow.filter(
    (s) => s.pricePerUnit <= overall * OUTLIER_FACTOR && s.pricePerUnit >= overall / OUTLIER_FACTOR,
  );
  if (clean.length === 0) return null;

  const oldest = Math.min(...clean.map((s) => s.timestamp));
  const spanDays = Math.min(windowDays, Math.max(1, (nowSeconds - oldest) / DAY));
  const wholeDays = Math.max(1, Math.floor(spanDays));

  const byDay = new Map<number, Sale[]>();
  for (const s of clean) {
    const d = Math.floor((nowSeconds - s.timestamp) / DAY);
    if (d >= wholeDays) continue;
    const bucket = byDay.get(d);
    if (bucket) bucket.push(s); else byDay.set(d, [s]);
  }
  let activeDays = 0;
  const dailyMedians: number[] = [];
  for (let d = 0; d < wholeDays; d++) {
    const day = byDay.get(d);
    if (!day) continue;
    activeDays++;
    if (day.length >= MIN_DAY_SALES) dailyMedians.push(median(day.map((s) => s.pricePerUnit)));
  }

  const recent = clean.filter((s) => nowSeconds - s.timestamp <= TREND_DAYS * DAY).map((s) => s.pricePerUnit);
  const older = clean.filter((s) => nowSeconds - s.timestamp > TREND_DAYS * DAY).map((s) => s.pricePerUnit);
  const trend = recent.length >= 5 && older.length >= 5 ? median(recent) / median(older) : null;

  const perWorld: Array<[number, number | null]> = worlds.map((w) => {
    const ws = clean.filter((s) => s.worldName === w);
    const units = ws.reduce((a, s) => a + s.quantity, 0);
    return [
      round(units / spanDays, 1),
      ws.length >= MIN_WORLD_SALES ? Math.round(median(ws.map((s) => s.pricePerUnit))) : null,
    ];
  });
  const worldMedians = perWorld.map((p) => p[1]).filter((p): p is number => p != null);

  const timeCV = coefficientOfVariation(dailyMedians);
  const worldCV = coefficientOfVariation(worldMedians);
  return {
    price: Math.round(median(clean.map((s) => s.pricePerUnit))),
    sales: clean.length,
    spanDays: round(spanDays, 1),
    salesPerDay: round(clean.length / spanDays, 1),
    unitsPerDay: round(clean.reduce((a, s) => a + s.quantity, 0) / spanDays, 1),
    activeDayFrac: round(activeDays / wholeDays, 2),
    timeCV: timeCV == null ? null : round(timeCV, 3),
    worldCV: worldCV == null ? null : round(worldCV, 3),
    trend: trend == null ? null : round(trend, 2),
    perWorld,
  };
}
