import { DATA_CENTERS, REGIONS, Region } from '../data/worlds';

export interface WorldSelection {
  region: Region;
  dataCenter: string;
  homeWorld: string;
}

// Region → data center → home world. Shared by the Arbitrage and Staples panels.
export function WorldPicker({ value, onChange }: { value: WorldSelection; onChange: (patch: Partial<WorldSelection>) => void }) {
  const dcsInRegion = DATA_CENTERS.filter((d) => d.region === value.region);
  const dc = DATA_CENTERS.find((d) => d.name === value.dataCenter);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <Field label="Region">
        <select
          className="input"
          value={value.region}
          onChange={(e) => {
            const region = e.target.value as Region;
            const firstDc = DATA_CENTERS.find((d) => d.region === region)!;
            onChange({ region, dataCenter: firstDc.name, homeWorld: firstDc.worlds[0] });
          }}
        >
          {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </Field>

      <Field label="Data Center">
        <select
          className="input"
          value={value.dataCenter}
          onChange={(e) => {
            const next = DATA_CENTERS.find((d) => d.name === e.target.value)!;
            onChange({ dataCenter: next.name, homeWorld: next.worlds[0] });
          }}
        >
          {dcsInRegion.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
        </select>
      </Field>

      <Field label="Home World">
        <select
          className="input"
          value={value.homeWorld}
          onChange={(e) => onChange({ homeWorld: e.target.value })}
        >
          {dc?.worlds.map((w) => <option key={w} value={w}>{w}</option>)}
        </select>
      </Field>
    </div>
  );
}

export function Field({ label, children, title }: { label: string; children: React.ReactNode; title?: string }) {
  return (
    <label className="block text-sm" title={title}>
      <span className="text-muted block mb-1">{label}</span>
      {children}
    </label>
  );
}
