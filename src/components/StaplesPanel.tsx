import { useState } from 'react';
import { WorldPicker, Field, type WorldSelection } from './WorldPicker';
import {
  CRAFTERS, GATHERERS, LEVEL_LABELS, SOURCE_KIND_LABELS, THRESHOLD_PRESETS,
  type Expansion, type LevelKey, type Profile, type SourceKind, type StapleThresholds,
} from '../lib/staples';

interface Props {
  world: WorldSelection;
  onWorldChange: (patch: Partial<WorldSelection>) => void;
  profile: Profile;
  onProfileChange: (p: Profile) => void;
  thresholds: StapleThresholds;
  onThresholdsChange: (t: StapleThresholds) => void;
  expansions: Expansion[];
}

const MAX_LEVEL = 100;
const clampLevel = (n: number) => Math.max(0, Math.min(MAX_LEVEL, Math.round(n) || 0));

export function StaplesPanel({ world, onWorldChange, profile, onProfileChange, thresholds, onThresholdsChange, expansions }: Props) {
  const [bulkLevel, setBulkLevel] = useState(MAX_LEVEL);
  const setLevels = (patch: Partial<Profile['levels']>) => onProfileChange({ ...profile, levels: { ...profile.levels, ...patch } });
  const setAll = (keys: readonly LevelKey[], lvl: number) => setLevels(Object.fromEntries(keys.map((k) => [k, clampLevel(lvl)])));

  const toggleEx = (ex: number) => {
    const all = expansions.map((e) => e.ex);
    const current = profile.expansions.length ? profile.expansions : all;
    const next = current.includes(ex) ? current.filter((x) => x !== ex) : [...current, ex];
    // Everything selected is stored as "no filter", so new expansions show up automatically.
    onProfileChange({ ...profile, expansions: next.length === all.length ? [] : next.sort((a, b) => a - b) });
  };
  const exSelected = (ex: number) => profile.expansions.length === 0 || profile.expansions.includes(ex);

  const setT = (patch: Partial<StapleThresholds>) => onThresholdsChange({ ...thresholds, ...patch });
  const presetName = (Object.keys(THRESHOLD_PRESETS) as Array<keyof typeof THRESHOLD_PRESETS>)
    .find((k) => JSON.stringify(THRESHOLD_PRESETS[k]) === JSON.stringify(thresholds));

  return (
    <section className="bg-panel border border-border rounded-lg p-5 space-y-5">
      <h2 className="text-accent text-lg font-semibold tracking-wide">Your character</h2>

      <WorldPicker value={world} onChange={onWorldChange} />

      <div>
        <div className="text-muted text-sm mb-2">Expansions (when the item was added)</div>
        <div className="flex flex-wrap gap-2">
          {expansions.map((e) => (
            <button
              key={e.ex}
              type="button"
              aria-pressed={exSelected(e.ex)}
              onClick={() => toggleEx(e.ex)}
              className={`px-3 py-1.5 rounded border text-sm transition ${exSelected(e.ex)
                ? 'bg-accent/15 border-accent text-accent'
                : 'bg-panel2 border-border text-muted hover:text-slate-100'}`}
            >
              {e.name}
            </button>
          ))}
        </div>
      </div>

      <LevelGroup title="Crafters" keys={CRAFTERS} levels={profile.levels} onChange={setLevels} onSetAll={(lvl) => setAll(CRAFTERS, lvl)} bulkLevel={bulkLevel} />
      <LevelGroup title="Gatherers" keys={GATHERERS} levels={profile.levels} onChange={setLevels} onSetAll={(lvl) => setAll(GATHERERS, lvl)} bulkLevel={bulkLevel} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <LevelInput k="COMBAT" value={profile.levels.COMBAT} onChange={setLevels} title="Your highest combat job — gates mob drops." />
        <LevelInput k="RETAINER" value={profile.levels.RETAINER} onChange={setLevels} title="Your highest retainer level — gates targeted ventures." />
        <Field label="Set-all level">
          <input type="number" className="input" min={0} max={MAX_LEVEL} value={bulkLevel}
            onChange={(e) => setBulkLevel(clampLevel(Number(e.target.value)))} />
        </Field>
      </div>

      <div>
        <div className="text-muted text-sm mb-2">Ways you're willing to get items</div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {(Object.keys(SOURCE_KIND_LABELS) as SourceKind[]).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm text-slate-100">
              <input type="checkbox" className="accent-[#c8a45c]" checked={profile.kinds[k]}
                onChange={(e) => onProfileChange({ ...profile, kinds: { ...profile.kinds, [k]: e.target.checked } })} />
              {SOURCE_KIND_LABELS[k]}
            </label>
          ))}
        </div>
      </div>

      <details className="group">
        <summary className="cursor-pointer text-sm text-muted select-none">
          Stability filter: <span className="text-slate-100">{presetName ? (presetName === 'strict' ? 'Strict' : 'Loose') : 'Custom'}</span>
          <span className="ml-3 inline-flex gap-2" onClick={(e) => e.preventDefault()}>
            {(Object.keys(THRESHOLD_PRESETS) as Array<keyof typeof THRESHOLD_PRESETS>).map((k) => (
              <button key={k} type="button"
                className={`px-2 py-0.5 rounded border text-xs ${presetName === k ? 'border-accent text-accent' : 'border-border text-muted hover:text-slate-100'}`}
                onClick={() => onThresholdsChange(THRESHOLD_PRESETS[k])}>
                {k === 'strict' ? 'Strict' : 'Loose (older expansions)'}
              </button>
            ))}
          </span>
        </summary>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mt-3">
          <PctField label="Max price swing" title="How much the daily median price may vary over 30 days." value={thresholds.maxTimeCV} onChange={(v) => setT({ maxTimeCV: v })} />
          <PctField label="Max world gap" title="How much the median price may differ between worlds on the data center." value={thresholds.maxWorldCV} onChange={(v) => setT({ maxWorldCV: v })} />
          <PctField label="Max trend" title="How far the last 7 days' median may drift from the 23 days before." value={thresholds.maxTrendDrift} onChange={(v) => setT({ maxTrendDrift: v })} />
          <PctField label="Min days with sales" title="Share of the 30 days with at least one sale on the data center." value={thresholds.minActiveDayFrac} onChange={(v) => setT({ minActiveDayFrac: v })} />
          <Field label="Min sold / day (home)">
            <input type="number" className="input" min={0} step="0.1" value={thresholds.minHomeUnitsPerDay}
              onChange={(e) => setT({ minHomeUnitsPerDay: Math.max(0, Number(e.target.value)) })} />
          </Field>
          <Field label="Min price (gil)">
            <input type="number" className="input" min={0} step="50" value={thresholds.minPrice}
              onChange={(e) => setT({ minPrice: Math.max(0, Number(e.target.value)) })} />
          </Field>
        </div>
      </details>
    </section>
  );
}

function LevelGroup({ title, keys, levels, onChange, onSetAll, bulkLevel }: {
  title: string; keys: readonly LevelKey[]; levels: Profile['levels'];
  onChange: (patch: Partial<Profile['levels']>) => void; onSetAll: (lvl: number) => void; bulkLevel: number;
}) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-2">
        <span className="text-muted text-sm">{title}</span>
        <button type="button" className="text-xs text-accent2 hover:underline" onClick={() => onSetAll(bulkLevel)}>Set all to {bulkLevel}</button>
        <button type="button" className="text-xs text-accent2 hover:underline" onClick={() => onSetAll(0)}>Clear</button>
      </div>
      <div className={`grid grid-cols-2 sm:grid-cols-4 ${keys.length > 4 ? 'md:grid-cols-8' : 'md:grid-cols-4'} gap-3`}>
        {keys.map((k) => <LevelInput key={k} k={k} value={levels[k]} onChange={onChange} />)}
      </div>
    </div>
  );
}

function LevelInput({ k, value, onChange, title }: { k: LevelKey; value: number; onChange: (patch: Partial<Profile['levels']>) => void; title?: string }) {
  return (
    <Field label={LEVEL_LABELS[k]} title={title}>
      <input type="number" className="input" min={0} max={MAX_LEVEL} value={value}
        onChange={(e) => onChange({ [k]: clampLevel(Number(e.target.value)) })} />
    </Field>
  );
}

// Thresholds are stored as fractions (0.2) and edited as percentages (20).
function PctField({ label, title, value, onChange }: { label: string; title: string; value: number; onChange: (v: number) => void }) {
  return (
    <Field label={`${label} (%)`} title={title}>
      <input type="number" className="input" min={0} max={100} step="1" value={Math.round(value * 100)}
        onChange={(e) => onChange(Math.max(0, Math.min(100, Number(e.target.value))) / 100)} />
    </Field>
  );
}
