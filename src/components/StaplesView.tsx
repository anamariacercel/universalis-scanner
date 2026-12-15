import { useEffect, useMemo, useState } from 'react';
import type { WorldSelection } from './WorldPicker';
import { StaplesPanel } from './StaplesPanel';
import { StaplesTable } from './StaplesTable';
import { EXPANSION_NAMES } from '../data/expansions';
import {
  findStaples, loadMarket, loadSources, THRESHOLD_PRESETS, CRAFTERS, GATHERERS, SOURCE_KIND_LABELS,
  type MarketData, type Profile, type SourceKind, type SourcesData, type StapleThresholds,
} from '../lib/staples';

const STAPLES_KEY = 'universalis-scanner.staples.v1';

interface StoredStaples {
  profile: Profile;
  thresholds: StapleThresholds;
}

const defaultStaples: StoredStaples = {
  profile: {
    expansions: [],
    levels: {
      ...Object.fromEntries([...CRAFTERS, ...GATHERERS].map((k) => [k, 100])),
      COMBAT: 100,
      RETAINER: 100,
    } as Profile['levels'],
    kinds: Object.fromEntries((Object.keys(SOURCE_KIND_LABELS) as SourceKind[]).map((k) => [k, true])) as Profile['kinds'],
  },
  thresholds: THRESHOLD_PRESETS.strict,
};

function loadStaples(): StoredStaples {
  try {
    const raw = localStorage.getItem(STAPLES_KEY);
    if (!raw) return defaultStaples;
    const s = JSON.parse(raw) as Partial<StoredStaples>;
    // Merge field by field so a newly added job or setting gets its default.
    return {
      profile: {
        expansions: s.profile?.expansions ?? [],
        levels: { ...defaultStaples.profile.levels, ...s.profile?.levels },
        kinds: { ...defaultStaples.profile.kinds, ...s.profile?.kinds },
      },
      thresholds: { ...defaultStaples.thresholds, ...s.thresholds },
    };
  } catch { return defaultStaples; }
}

// Staples mode: loads the precomputed files once (sources) and per data center
// (market), then filters in the browser — no Universalis requests.
export function StaplesView({ world, onWorldChange }: { world: WorldSelection; onWorldChange: (patch: Partial<WorldSelection>) => void }) {
  const [stored, setStored] = useState<StoredStaples>(loadStaples);
  const [sources, setSources] = useState<SourcesData | null>(null);
  const [market, setMarket] = useState<MarketData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    localStorage.setItem(STAPLES_KEY, JSON.stringify(stored));
  }, [stored]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMarket(null);
    Promise.all([sources ? Promise.resolve(sources) : loadSources(), loadMarket(world.dataCenter)])
      .then(([s, m]) => { if (!cancelled) { setSources(s); setMarket(m); } })
      .catch((e) => { if (!cancelled) setError(e?.message ?? String(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // `sources` is loaded once and reused; only the data center triggers a reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world.dataCenter]);

  const rows = useMemo(
    () => (sources && market ? findStaples(sources, market, world.homeWorld, stored.profile, stored.thresholds) : []),
    [sources, market, world.homeWorld, stored],
  );

  const expansions = sources?.expansions ?? EXPANSION_NAMES.map((name, ex) => ({ ex, name }));

  return (
    <>
      <StaplesPanel
        world={world}
        onWorldChange={onWorldChange}
        profile={stored.profile}
        onProfileChange={(profile) => setStored((s) => ({ ...s, profile }))}
        thresholds={stored.thresholds}
        onThresholdsChange={(thresholds) => setStored((s) => ({ ...s, thresholds }))}
        expansions={expansions}
      />

      {loading && <div className="text-muted text-sm">Loading market data for {world.dataCenter}…</div>}
      {error && <div className="bg-bad/10 border border-bad/40 text-bad rounded p-3 text-sm">{error}</div>}

      <StaplesTable rows={rows} homeWorld={world.homeWorld} generatedAt={market?.generatedAt ?? null} />

      <p className="text-muted text-xs">
        Built nightly from 30 days of {world.dataCenter} sales. "Market/day" is what the whole market on your world spends on
        an item each day — you'll capture a share of it, not all. Mob-drop data covers only the drops Teamcraft knows about.
      </p>
    </>
  );
}
