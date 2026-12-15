import { describe, it, expect } from 'vitest';
import { computeMarketStats, coefficientOfVariation, median, type Sale } from './marketStats';

const NOW = 1_800_000_000;
const DAY = 86400;
const WORLDS = ['A', 'B', 'C'];

// `perDay` sales every day for `days` days, rotating through worlds.
function steady(days: number, perDay: number, price: (day: number, i: number) => number): Sale[] {
  const out: Sale[] = [];
  for (let d = 0; d < days; d++) {
    for (let i = 0; i < perDay; i++) {
      out.push({ timestamp: NOW - d * DAY - (i + 1) * 600, pricePerUnit: price(d, i), quantity: 2, worldName: WORLDS[i % 3] });
    }
  }
  return out;
}

describe('median / coefficientOfVariation', () => {
  it('handles odd, even and empty input', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
  it('is null for fewer than two values and 0 for a constant series', () => {
    expect(coefficientOfVariation([5])).toBeNull();
    expect(coefficientOfVariation([5, 5, 5])).toBe(0);
  });
});

describe('computeMarketStats', () => {
  it('reports a flat, daily-selling market as perfectly stable', () => {
    const s = computeMarketStats(steady(30, 6, () => 1000), WORLDS, NOW, 30)!;
    expect(s.price).toBe(1000);
    expect(s.timeCV).toBe(0);
    expect(s.worldCV).toBe(0);
    expect(s.trend).toBe(1);
    expect(s.activeDayFrac).toBe(1);
    expect(s.unitsPerDay).toBeCloseTo(12, 0);
    // Six sales a day rotate across three worlds: two each, two units per sale.
    expect(s.perWorld.map((p) => p[1])).toEqual([1000, 1000, 1000]);
    expect(s.perWorld[0][0]).toBeCloseTo(4, 0);
  });

  it('detects a price that drifts over time', () => {
    const s = computeMarketStats(steady(30, 6, (d) => 1000 + (30 - d) * 40), WORLDS, NOW, 30)!;
    expect(s.timeCV!).toBeGreaterThan(0.15);
    expect(s.trend!).toBeGreaterThan(1.2);
  });

  it('detects a world priced differently from the rest', () => {
    const s = computeMarketStats(steady(30, 6, (_d, i) => (i % 3 === 2 ? 2000 : 1000)), WORLDS, NOW, 30)!;
    expect(s.worldCV!).toBeGreaterThan(0.3);
  });

  it('trims bait and fire-sale outliers before computing the median', () => {
    const sales = steady(30, 6, () => 1000);
    sales.push({ timestamp: NOW - 100, pricePerUnit: 999_999, quantity: 1, worldName: 'A' });
    sales.push({ timestamp: NOW - 200, pricePerUnit: 1, quantity: 1, worldName: 'B' });
    const s = computeMarketStats(sales, WORLDS, NOW, 30)!;
    expect(s.price).toBe(1000);
    expect(s.timeCV).toBe(0);
  });

  it('counts days without sales against activeDayFrac', () => {
    const sales = steady(30, 3, () => 500).filter((s) => Math.floor((NOW - s.timestamp) / DAY) % 2 === 0);
    const s = computeMarketStats(sales, WORLDS, NOW, 30)!;
    expect(s.activeDayFrac).toBeCloseTo(0.5, 1);
  });

  it('ignores sales outside the window and returns null when nothing is left', () => {
    const old: Sale[] = [{ timestamp: NOW - 40 * DAY, pricePerUnit: 100, quantity: 1, worldName: 'A' }];
    expect(computeMarketStats(old, WORLDS, NOW, 30)).toBeNull();
  });
});
