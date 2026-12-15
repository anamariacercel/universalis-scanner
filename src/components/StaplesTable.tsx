import { useMemo, useState } from 'react';
import type { EligibleSource, SourceKind, StapleRow } from '../lib/staples';
import { expansionName } from '../data/expansions';

type SortKey = 'homeGilPerDay' | 'homePrice' | 'homeUnitsPerDay' | 'craftNet' | 'timeCV' | 'name';

const SORT_LABELS: Record<SortKey, string> = {
  homeGilPerDay: 'Market gil/day',
  homeUnitsPerDay: 'Sold/day',
  homePrice: 'Price',
  craftNet: 'Craft profit',
  timeCV: 'Most stable',
  name: 'Name',
};

const KIND_STYLE: Record<SourceKind, string> = {
  gather: 'border-good/40 text-good',
  craft: 'border-accent/50 text-accent',
  drop: 'border-bad/40 text-bad',
  venture: 'border-accent2/40 text-accent2',
  voyage: 'border-accent2/40 text-accent2',
  trade: 'border-border text-slate-200',
};

const sortValue = (r: StapleRow, k: SortKey): number | string => {
  switch (k) {
    case 'craftNet': return r.craft?.net ?? -Infinity;
    case 'timeCV': return -r.timeCV;   // descending sort = most stable first
    case 'name': return r.name;
    default: return r[k];
  }
};

interface Props {
  rows: StapleRow[];
  homeWorld: string;
  generatedAt: string | null;
}

export function StaplesTable({ rows, homeWorld, generatedAt }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('homeGilPerDay');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => q === '' || r.name.toLowerCase().includes(q));
    list.sort((a, b) => {
      const va = sortValue(a, sortKey); const vb = sortValue(b, sortKey);
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
      return sortDir === 'desc' ? -cmp : cmp;
    });
    return list;
  }, [rows, sortKey, sortDir, query]);

  const toggleSort = (k: SortKey) => {
    if (k === sortKey) setSortDir(sortDir === 'desc' ? 'asc' : 'desc');
    else { setSortKey(k); setSortDir(k === 'name' ? 'asc' : 'desc'); }
  };

  const empty = (
    <div className="text-center text-muted py-10 px-4 text-sm">
      Nothing matches. Raise your levels, add expansions or ways to get items, or switch the stability filter to Loose.
    </div>
  );

  return (
    <section className="bg-panel border border-border rounded-lg overflow-hidden">
      <div className="flex flex-wrap gap-3 items-center px-4 py-3 border-b border-border">
        <h2 className="text-accent text-lg font-semibold mr-auto">
          Staples <span className="text-muted text-sm">({visible.length})</span>
          {generatedAt && <span className="text-muted text-xs font-normal ml-3">market data from {new Date(generatedAt).toLocaleString()}</span>}
        </h2>
        <input
          className="bg-panel2 border border-border rounded px-3 py-1.5 text-sm placeholder:text-muted w-full sm:w-auto"
          placeholder="Filter by name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="text-sm text-muted flex items-center gap-2 md:hidden">
          Sort
          <select className="bg-panel2 border border-border rounded px-2 py-1 text-slate-100" value={sortKey}
            onChange={(e) => { setSortKey(e.target.value as SortKey); setSortDir('desc'); }}>
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => <option key={k} value={k}>{SORT_LABELS[k]}</option>)}
          </select>
        </label>
      </div>

      <div className="md:hidden">
        {visible.length === 0 && empty}
        {visible.map((r) => <StapleCard key={`${r.id}-${r.hq}`} row={r} homeWorld={homeWorld} />)}
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-panel2 text-muted">
            <tr>
              <Th onClick={() => toggleSort('name')} active={sortKey === 'name'} dir={sortDir}>Item</Th>
              <Th className="text-right" onClick={() => toggleSort('homePrice')} active={sortKey === 'homePrice'} dir={sortDir}
                title={`30-day median sale price on ${homeWorld}.`}>Price</Th>
              <Th className="text-right" onClick={() => toggleSort('homeUnitsPerDay')} active={sortKey === 'homeUnitsPerDay'} dir={sortDir}
                title={`Units sold per day on ${homeWorld} (data center total below).`}>Sold/day</Th>
              <Th className="text-right" onClick={() => toggleSort('homeGilPerDay')} active={sortKey === 'homeGilPerDay'} dir={sortDir}
                title={`Price × units/day on ${homeWorld}: the most gil a day this market can absorb, before undercutting.`}>Market/day</Th>
              <Th className="text-right" onClick={() => toggleSort('timeCV')} active={sortKey === 'timeCV'} dir={sortDir}
                title="Price swing over 30 days · gap between worlds · trend of the last 7 days.">Stability</Th>
              <Th>How you can get it</Th>
              <Th className="text-right" onClick={() => toggleSort('craftNet')} active={sortKey === 'craftNet'} dir={sortDir}
                title="Crafting: profit per unit after 5% tax, buying every material at the data-center average. Exchanges: gil per unit of currency.">Profit</Th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && <tr><td colSpan={7}>{empty}</td></tr>}
            {visible.map((r) => (
              <tr key={`${r.id}-${r.hq}`} className="border-t border-border hover:bg-panel2/60 align-top">
                <td className="px-4 py-2">
                  <div className="text-slate-100">{r.name}{r.hq ? ' [HQ]' : ''}</div>
                  <div className="text-muted text-xs">{expansionName(r.ex)} · #{r.id}</div>
                </td>
                <td className="px-4 py-2 text-right whitespace-nowrap">
                  <PriceCell row={r} />
                </td>
                <td className="px-4 py-2 text-right whitespace-nowrap">
                  {fmtQty(r.homeUnitsPerDay)}
                  <div className="text-muted text-xs">DC {fmtQty(r.dcUnitsPerDay)}</div>
                </td>
                <td className="px-4 py-2 text-right font-semibold text-good whitespace-nowrap">{fmt(r.homeGilPerDay)}</td>
                <td className="px-4 py-2 text-right whitespace-nowrap"><Stability row={r} /></td>
                <td className="px-4 py-2"><Sources sources={r.sources} /></td>
                <td className="px-4 py-2 text-right whitespace-nowrap"><ProfitCell row={r} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function StapleCard({ row: r, homeWorld }: { row: StapleRow; homeWorld: string }) {
  return (
    <article className="border-t border-border p-4 space-y-3">
      <div>
        <div className="text-slate-100 font-medium">{r.name}{r.hq ? ' [HQ]' : ''}</div>
        <div className="text-muted text-xs">{expansionName(r.ex)} · #{r.id}</div>
      </div>
      <div className="flex gap-6">
        <div>
          <div className="text-muted text-xs">Market/day on {homeWorld}</div>
          <div className="text-lg font-semibold text-good">{fmt(r.homeGilPerDay)}</div>
        </div>
        <div>
          <div className="text-muted text-xs">Price</div>
          <div className="text-lg font-semibold text-slate-100"><PriceCell row={r} /></div>
        </div>
        <div>
          <div className="text-muted text-xs">Sold/day</div>
          <div className="text-lg font-semibold text-slate-100">{fmtQty(r.homeUnitsPerDay)}</div>
        </div>
      </div>
      <Sources sources={r.sources} />
      <div className="flex justify-between text-sm">
        <Stability row={r} inline />
        <ProfitCell row={r} />
      </div>
    </article>
  );
}

function PriceCell({ row: r }: { row: StapleRow }) {
  return (
    <>
      <span title={r.homePriceFromDc ? 'Too few sales on your world; data-center median shown.' : undefined}>
        {fmt(r.homePrice)}{r.homePriceFromDc && <span className="text-muted text-xs"> DC</span>}
      </span>
      {r.vendorPrice != null && (
        <div className="text-muted text-xs" title="An NPC sells this, so the market price can't rise above it.">NPC cap {fmt(r.vendorPrice)}</div>
      )}
    </>
  );
}

function Stability({ row: r, inline }: { row: StapleRow; inline?: boolean }) {
  const trendPct = Math.round((r.trend - 1) * 100);
  return (
    <div className={inline ? 'text-muted text-xs' : ''}>
      <span title="Price swing over 30 days (coefficient of variation of daily medians)">±{pct(r.timeCV)}</span>
      <span className="text-muted"> · </span>
      <span title="Price gap between worlds (coefficient of variation of world medians)">↔{pct(r.worldCV)}</span>
      {!inline && <div className="text-muted text-xs">
        <span title="Last 7 days vs the 23 before">{trendPct >= 0 ? '+' : ''}{trendPct}% trend</span> · sold {pct(r.activeDayFrac)} of days
      </div>}
    </div>
  );
}

function Sources({ sources }: { sources: EligibleSource[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {sources.map((s) => (
        <span key={s.label} className={`px-1.5 py-0.5 rounded border text-xs whitespace-nowrap ${KIND_STYLE[s.kind]}`}>{s.label}</span>
      ))}
    </div>
  );
}

function ProfitCell({ row: r }: { row: StapleRow }) {
  if (r.craft) {
    return (
      <div title={`Materials ≈ ${fmt(r.craft.matCost)} per unit at data-center average prices.${r.craft.missingPrices ? ` ${r.craft.missingPrices} ingredient(s) had no market price, so the real cost is higher.` : ''}`}>
        <span className={`font-semibold ${r.craft.net > 0 ? 'text-good' : 'text-bad'}`}>{fmt(r.craft.net)}</span>
        {r.craft.missingPrices > 0 && <span className="text-muted">*</span>}
        <div className="text-muted text-xs">per unit crafted</div>
      </div>
    );
  }
  if (r.trade) {
    return (
      <div>
        <span className="font-semibold text-slate-100">{fmt(Math.round(r.trade.gilPerCurrency * 10) / 10)}</span>
        <div className="text-muted text-xs">gil per {r.trade.currency}</div>
      </div>
    );
  }
  return <span className="text-muted text-xs">no material cost</span>;
}

function Th({ children, onClick, active, dir, className = '', title }: {
  children: React.ReactNode; onClick?: () => void; active?: boolean; dir?: 'asc' | 'desc'; className?: string; title?: string;
}) {
  return (
    <th className={`px-4 py-2 font-medium text-left ${onClick ? 'cursor-pointer select-none hover:text-slate-100' : ''} ${className}`} onClick={onClick} title={title}>
      {children}{active && (dir === 'desc' ? ' ↓' : ' ↑')}
    </th>
  );
}

const fmt = (n: number) => n.toLocaleString();
const fmtQty = (n: number) => (n >= 100 ? Math.round(n).toLocaleString() : n.toFixed(1));
const pct = (f: number) => `${Math.round(f * 100)}%`;
