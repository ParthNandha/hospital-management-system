import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/** Validated categorical slots (light surface): blue, orange. Text always uses text inks, never series colours. */
export const SERIES = ['#257de0', '#f47230'];
const AXIS = { fontSize: 12, fill: '#64748b' };

function ChartTooltip({ active, payload, label: l, labelFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 10px', boxShadow: '0 4px 14px rgba(15,23,42,.08)', fontSize: 12 }}>
      <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: 4 }}>{labelFormatter ? labelFormatter(l) : l}</div>
      {payload.map((p) => (
        <div key={p.dataKey} style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#334155' }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: p.color }} />{p.name}: <strong>{p.value}</strong>
        </div>
      ))}
    </div>
  );
}

/**
 * Light, readable vertical bar chart. series: [{ key, name }]. One series → no legend (title names it).
 * layout="vertical" renders horizontal bars (for long category names).
 */
export function SimpleBarChart({ data, xKey, series, height = 260, xFormatter, horizontal = false }) {
  const multi = series.length > 1;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 8, right: 16, left: horizontal ? 8 : -12, bottom: 0 }} barGap={2} barCategoryGap="28%">
        <CartesianGrid stroke="#eef2f7" vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey={xKey} width={130} tick={AXIS} axisLine={false} tickLine={false} />
          </>
        ) : (
          <>
            <XAxis dataKey={xKey} tick={AXIS} tickFormatter={xFormatter} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
            <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
          </>
        )}
        <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip labelFormatter={xFormatter} />} />
        {multi && <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: '#334155' }} />}
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={SERIES[i]} maxBarSize={28} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} stroke="#fff" strokeWidth={1} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
