import type { Region } from '../data/worlds';
import type { Preset } from '../data/presets';
import { WorldPicker, Field } from './WorldPicker';

export type AppMode = 'arbitrage' | 'staples';

export interface Settings {
  mode: AppMode;
  region: Region;
  dataCenter: string;
  homeWorld: string;
  presetId: string;
  maxItems: number;
  minSalesPerDay: number;
  maxLastSaleHours: number;
  minProfitGil: number;
  minRoiPercent: number;
}

interface Props {
  value: Settings;
  onChange: (s: Settings) => void;
  presets: Preset[];
}

export function SettingsPanel({ value, onChange, presets }: Props) {
  const update = (patch: Partial<Settings>) => onChange({ ...value, ...patch });

  return (
    <section className="bg-panel border border-border rounded-lg p-5 space-y-4">
      <h2 className="text-accent text-lg font-semibold tracking-wide">Configuration</h2>

      <WorldPicker value={value} onChange={update} />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Field label="Item Preset">
          <select
            className="input"
            value={value.presetId}
            onChange={(e) => {
              const next = presets.find((p) => p.id === e.target.value);
              if (!next) return;
              // Apply the preset's tuned thresholds — defaults that work for
              // Materia will filter slow-movers (dyes/glamour) to zero rows.
              update({ presetId: next.id, ...next.thresholds });
            }}
          >
            {presets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </Field>
        <Field label="Max Items to Scan">
          <input type="number" className="input" min={20} max={10000}
            value={value.maxItems}
            onChange={(e) => update({ maxItems: Number(e.target.value) || 100 })} />
        </Field>
        <Field label="Min Sales / Day">
          <input type="number" className="input" min={0} step="0.5"
            value={value.minSalesPerDay}
            onChange={(e) => update({ minSalesPerDay: Number(e.target.value) })} />
        </Field>
        <Field label="Max Hours Since Last Sale">
          <input type="number" className="input" min={1} max={336}
            value={value.maxLastSaleHours}
            onChange={(e) => update({ maxLastSaleHours: Number(e.target.value) })} />
        </Field>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Field label="Min Net Profit (gil)">
          <input type="number" className="input" min={0} step="100"
            value={value.minProfitGil}
            onChange={(e) => update({ minProfitGil: Number(e.target.value) })} />
        </Field>
        <Field label="Min ROI (%)">
          <input type="number" className="input" min={0} step="1"
            value={value.minRoiPercent}
            onChange={(e) => update({ minRoiPercent: Number(e.target.value) })} />
        </Field>
      </div>

      <p className="text-muted text-xs">
        Profit/ROI are computed <em>after</em> the 5% market-board tax on sale price.
      </p>

      <p className="text-muted text-xs">
        {presets.find((p) => p.id === value.presetId)?.description}
      </p>
    </section>
  );
}
