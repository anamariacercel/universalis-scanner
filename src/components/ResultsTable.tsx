import { useMemo, useState } from 'react';
import { ArbitrageRow } from '../lib/arbitrage';

type SortKey = 'tripProfit' | 'profitGil' | 'profitPct' | 'salesPerDay' | 'buyPrice' | 'sellPrice' | 'itemName';

const SORT_LABELS: Record<SortKey, string> = {
  salesPerDay: 'Velocity',
  tripProfit: 'Trip profit',
  profitGil: 'Per-unit profit',
  profitPct: 'ROI %',
  sellPrice: 'Sell price',
  buyPrice: 'Buy price',
  itemName: 'Name',
};

interface Props {
  rows: ArbitrageRow[];
}

export function ResultsTable({ rows }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('salesPerDay');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [minVelocity, setMinVelocity] = useState(0);
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = rows.filter((r) =>
      r.salesPerDay >= minVelocity && (q === '' || r.itemName.toLowerCase().includes(q)),
    );
    filtered.sort((a, b) => {
      const va = a[sortKey]; const vb = b[sortKey];
      if (typeof va === 'number' && typeof vb === 'number') return sortDir === 'desc' ? vb - va : va - vb;
      return sortDir === 'desc'
        ? String(vb).localeCompare(String(va))
        : String(va).localeCompare(String(vb));
    });
    return filtered;
  }, [rows, sortKey, sortDir, minVelocity, query]);

  function toggleSort(k: SortKey) {
    if (k === sortKey) setSortDir(sortDir === 'desc' ? 'asc' : 'desc');
    else { setSortKey(k); setSortDir('desc'); }
  }

  return (
    <section className="bg-panel border border-border rounded-lg overflow-hidden">
      <div className="md:hidden p-3 border-b border-border space-y-3">
        <h2 className="text-accent text-lg font-semibold">
          Opportunities <span className="text-muted text-sm">({visible.length})</span>
        </h2>
        <input
          className="w-full bg-panel2 border border-border rounded px-3 py-2 text-sm placeholder:text-muted"
          placeholder="Filter by name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex flex-wrap gap-2 text-sm items-center">
          <label className="text-muted flex items-center gap-2">
            Min sales/day
            <input
              type="number" step="0.5" min={0}
              className="bg-panel2 border border-border rounded px-2 py-1 w-16 text-slate-100"
              value={minVelocity}
              onChange={(e) => setMinVelocity(Number(e.target.value))}
            />
          </label>
          <label className="text-muted flex items-center gap-2 ml-auto">
            Sort
            <select
              className="bg-panel2 border border-border rounded px-2 py-1 text-slate-100"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
            >
              {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                <option key={k} value={k}>{SORT_LABELS[k]}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="bg-panel2 border border-border rounded px-2 py-1 text-slate-100"
            onClick={() => setSortDir(sortDir === 'desc' ? 'asc' : 'desc')}
            aria-label={sortDir === 'desc' ? 'Sort descending — tap to switch to ascending' : 'Sort ascending — tap to switch to descending'}
          >
            {sortDir === 'desc' ? '↓' : '↑'}
          </button>
        </div>
      </div>

      <div className="hidden md:flex flex-wrap gap-3 items-center px-4 py-3 border-b border-border">
        <h2 className="text-accent text-lg font-semibold mr-auto">
          Opportunities <span className="text-muted text-sm">({visible.length})</span>
        </h2>
        <input
          className="bg-panel2 border border-border rounded px-3 py-1.5 text-sm placeholder:text-muted"
          placeholder="Filter by name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="text-sm text-muted flex items-center gap-2">
          Min sales/day
          <input
            type="number" step="0.5" min={0}
            className="bg-panel2 border border-border rounded px-2 py-1 w-20 text-slate-100"
            value={minVelocity}
            onChange={(e) => setMinVelocity(Number(e.target.value))}
          />
        </label>
      </div>

      <div className="md:hidden">
        {visible.length === 0 && (
          <div className="text-center text-muted py-10 px-4 text-sm">
            No arbitrage opportunities matching the current filters. Run a scan or relax thresholds.
          </div>
        )}
        {visible.map((r) => <ResultCard key={r.itemId} row={r} />)}
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-panel2 text-muted">
            <tr>
              <Th onClick={() => toggleSort('itemName')} active={sortKey === 'itemName'} dir={sortDir}>Item</Th>
              <Th className="text-right">Buy At</Th>
              <Th className="text-right" onClick={() => toggleSort('buyPrice')} active={sortKey === 'buyPrice'} dir={sortDir}>Buy Price</Th>
              <Th className="text-right">Sell At</Th>
              <Th
                className="text-right"
                onClick={() => toggleSort('sellPrice')}
                active={sortKey === 'sellPrice'}
                dir={sortDir}
                title="Live cheapest listing on the home world, unless it exceeded 5× the historical median — in which case it's struck through and replaced with the reference price."
              >Sell Price</Th>
              <Th className="text-right" onClick={() => toggleSort('profitGil')} active={sortKey === 'profitGil'} dir={sortDir}>Profit/ea</Th>
              <Th className="text-right" onClick={() => toggleSort('profitPct')} active={sortKey === 'profitPct'} dir={sortDir}>%</Th>
              <Th
                className="text-right"
                onClick={() => toggleSort('tripProfit')}
                active={sortKey === 'tripProfit'}
                dir={sortDir}
                title="Total profit from grabbing the cheap tier: profit/ea × units available at the headline buy price."
              >Trip Profit</Th>
              <Th className="text-right" onClick={() => toggleSort('salesPerDay')} active={sortKey === 'salesPerDay'} dir={sortDir}>Velocity</Th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr><td colSpan={9} className="text-center text-muted py-10">
                No arbitrage opportunities matching the current filters. Run a scan or relax thresholds.
              </td></tr>
            )}
            {visible.map((r) => (
              <tr key={r.itemId} className="border-t border-border hover:bg-panel2/60">
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    {r.iconUrl && <img src={r.iconUrl} alt="" className="w-7 h-7 rounded bg-panel2" />}
                    <div>
                      <div className="text-slate-100">{r.itemName}{r.hq ? ' [HQ]' : ''}</div>
                      <div className="text-muted text-xs">#{r.itemId}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-2 text-right text-accent2">{r.buyWorld}</td>
                <td className="px-4 py-2 text-right">
                  <div>
                    {fmt(r.buyPrice)}{' '}
                    <span className="text-muted">×{r.tierSupply}</span>
                  </div>
                  <div
                    className="text-muted text-xs"
                    title={`Don't buy above ${fmt(r.buyCeiling)} gil — past that, ROI drops below your configured floor.`}
                  >
                    up to {fmt(r.buyCeiling)}
                    {r.ceilingSupply > r.tierSupply && ` (${r.ceilingSupply} total)`}
                  </div>
                </td>
                <td className="px-4 py-2 text-right text-accent">{r.homeWorld}</td>
                <td className="px-4 py-2 text-right">
                  {r.substituted ? (
                    <>
                      <div
                        className="text-accent font-semibold"
                        title={`Bait detected — live listing was >5× the historical median. Suggested listing price: ${fmt(r.referencePrice)} (median of ${r.referenceSampleSize} sale(s)${r.referencePooled ? ', HQ + NQ pooled' : r.hq ? ', HQ only' : ', NQ only'}).`}
                      >
                        {fmt(r.sellPrice)}
                      </div>
                      <div
                        className="text-muted text-xs line-through"
                        title="Bait listing — ignored in profit math."
                      >
                        {fmt(r.liveHomePrice)}
                      </div>
                    </>
                  ) : (
                    <div
                      title={`Live cheapest listing. Historical median: ${fmt(r.referencePrice)} (${r.referenceSampleSize} sale(s)${r.referencePooled ? ', HQ + NQ pooled' : r.hq ? ', HQ only' : ', NQ only'}).`}
                    >
                      {fmt(r.sellPrice)}
                    </div>
                  )}
                </td>
                <td className={`px-4 py-2 text-right font-semibold ${r.profitGil > 0 ? 'text-good' : 'text-bad'}`}>
                  {fmt(r.profitGil)}
                </td>
                <td className={`px-4 py-2 text-right ${r.profitPct > 0 ? 'text-good' : 'text-bad'}`}>
                  {r.profitPct.toFixed(0)}%
                </td>
                <td className={`px-4 py-2 text-right font-semibold ${r.tripProfit > 0 ? 'text-good' : 'text-bad'}`}>
                  {fmt(r.tripProfit)}
                </td>
                <td className="px-4 py-2 text-right">
                  {r.salesPerDay.toFixed(1)}/day
                  <div className="text-muted text-xs">last {r.lastSaleHoursAgo.toFixed(0)}h ago</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ResultCard({ row: r }: { row: ArbitrageRow }) {
  return (
    <article className="border-t border-border p-4 space-y-3">
      <div className="flex items-center gap-2">
        {r.iconUrl && <img src={r.iconUrl} alt="" className="w-8 h-8 rounded bg-panel2" />}
        <div className="min-w-0">
          <div className="text-slate-100 font-medium truncate">
            {r.itemName}{r.hq ? ' [HQ]' : ''}
          </div>
          <div className="text-muted text-xs">#{r.itemId}</div>
        </div>
      </div>

      <div className="flex gap-6">
        <div>
          <div className="text-muted text-xs">Trip profit</div>
          <div className={`text-lg font-semibold ${r.tripProfit > 0 ? 'text-good' : 'text-bad'}`}>
            {fmt(r.tripProfit)}
          </div>
        </div>
        <div>
          <div className="text-muted text-xs">Velocity</div>
          <div className="text-lg font-semibold text-slate-100">
            {r.salesPerDay.toFixed(1)}/day
          </div>
          <div className="text-muted text-xs">last {r.lastSaleHoursAgo.toFixed(0)}h ago</div>
        </div>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
        <dt className="text-muted">Buy at</dt>
        <dd className="text-accent2 text-right">{r.buyWorld}</dd>

        <dt className="text-muted">Buy price</dt>
        <dd className="text-right text-slate-100">
          {fmt(r.buyPrice)}{' '}
          <span className="text-muted">×{r.tierSupply}</span>
        </dd>

        <dt className="text-muted">Buy up to</dt>
        <dd className="text-right text-slate-100">
          {fmt(r.buyCeiling)}
          {r.ceilingSupply > r.tierSupply && (
            <> <span className="text-muted">({r.ceilingSupply} units total)</span></>
          )}
        </dd>

        <dt className="text-muted">Sell at</dt>
        <dd className="text-accent text-right">{r.homeWorld}</dd>

        <dt className="text-muted">Sell price</dt>
        <dd className="text-right">
          {r.substituted ? (
            <>
              <div className="text-accent font-semibold">{fmt(r.sellPrice)}</div>
              <div className="text-muted text-xs line-through">{fmt(r.liveHomePrice)}</div>
            </>
          ) : (
            <div className="text-slate-100">{fmt(r.sellPrice)}</div>
          )}
          <div className="text-muted text-xs">
            median {fmt(r.referencePrice)} ({r.referenceSampleSize} sale{r.referenceSampleSize === 1 ? '' : 's'}
            {r.referencePooled ? ', HQ+NQ pooled' : r.hq ? ', HQ only' : ', NQ only'})
          </div>
        </dd>

        <dt className="text-muted">Per-unit</dt>
        <dd className="text-right">
          <span className={`font-semibold ${r.profitGil > 0 ? 'text-good' : 'text-bad'}`}>
            {fmt(r.profitGil)}
          </span>{' '}
          <span className={`text-xs ${r.profitPct > 0 ? 'text-good' : 'text-bad'}`}>
            ({r.profitPct.toFixed(0)}%)
          </span>
        </dd>
      </dl>
    </article>
  );
}

function Th({
  children, onClick, active, dir, className = '', title,
}: {
  children: React.ReactNode; onClick?: () => void; active?: boolean; dir?: 'asc' | 'desc'; className?: string; title?: string;
}) {
  return (
    <th
      className={`px-4 py-2 font-medium text-left ${onClick ? 'cursor-pointer select-none hover:text-slate-100' : ''} ${className}`}
      onClick={onClick}
      title={title}
    >
      {children}{active && (dir === 'desc' ? ' ↓' : ' ↑')}
    </th>
  );
}

function fmt(n: number) {
  return n.toLocaleString();
}
