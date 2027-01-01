import clsx from 'clsx'
import { useState, type ReactNode } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { STAGE_COLOR, STAGE_LABEL, STAGES, type Snap, type Stage } from '../lib/risk'

const AXIS = { tick: { fill: 'var(--soft)' }, tickLine: false, axisLine: false } as const
type Row = Record<string, string | number | null>
export interface Series { key: string; label: string; color: string; dash?: boolean }
type Fmt = (v: number) => string

function Hover({ active, payload, label, series, format }: { active?: boolean; payload?: { dataKey?: unknown; value?: unknown }[]; label?: ReactNode; series: Series[]; format: Fmt }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold">{label}</p>
      {series.map((s) => { const v = payload.find((x) => x.dataKey === s.key)?.value; return v == null ? null : <p key={s.key} className="num flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: s.color }} /><span className="text-soft">{s.label}</span><span className="ml-auto pl-3 font-medium">{format(Number(v))}</span></p> })}
    </div>
  )
}
export const Legend = ({ items }: { items: { label: string; color: string }[] }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">{items.map((i) => <li key={i.label} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: i.color }} aria-hidden />{i.label}</li>)}</ul>
)
/** The same numbers as a table, for screen readers. */
const Hidden = ({ rows, x, series, format, title }: { rows: Row[]; x: string; series: Series[]; format: Fmt; title: string }) => (
  <table className="sr-only"><caption>{title}</caption><thead><tr><th>{x}</th>{series.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={String(r[x])}><th>{r[x]}</th>{series.map((s) => <td key={s.key}>{r[s.key] == null ? '' : format(Number(r[s.key]))}</td>)}</tr>)}</tbody></table>
)
interface ChartProps { title: string; rows: Row[]; x: string; series: Series[]; format?: Fmt; axisFormat?: Fmt; height?: number; onPick?: (row: Row, key: string) => void; domain?: [number | 'auto', number | 'auto'] }
const plain: Fmt = (v) => v.toLocaleString('en-IN')

export function Trend({ title, rows, x, series, format = plain, axisFormat, height = 210, onPick, area, domain }: ChartProps & { area?: boolean }) {
  const Chart = area ? AreaChart : LineChart
  return (
    <figure aria-label={title} className="relative overflow-hidden">
      {series.length > 1 && <div className="mb-2"><Legend items={series} /></div>}
      <ResponsiveContainer width="100%" height={height}>
        <Chart data={rows} margin={{ top: 6, right: 10, bottom: 0, left: 0 }} className={clsx(onPick && 'cursor-pointer')}
          onClick={(s) => { const i = Number(s?.activeTooltipIndex); if (onPick && Number.isInteger(i) && rows[i]) onPick(rows[i], series[0].key) }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" /><XAxis dataKey={x} {...AXIS} tickMargin={6} /><YAxis {...AXIS} width={46} tickFormatter={axisFormat ?? format} domain={domain} />
          <Tooltip content={(p) => <Hover {...(p as object)} series={series} format={format} />} cursor={{ stroke: 'var(--line-strong)' }} />
          {series.map((s) => area
            ? <Area key={s.key} type="monotone" dataKey={s.key} stackId="a" stroke={s.color} strokeWidth={1.5} fill={s.color} fillOpacity={0.55} isAnimationActive={false} />
            : <Line key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={s.dash ? '4 4' : undefined} dot={{ r: 3, fill: s.color, strokeWidth: 0 }} activeDot={{ r: 5 }} animationDuration={500} />)}
        </Chart>
      </ResponsiveContainer>
      <Hidden {...{ rows, x, series, format, title }} />
    </figure>
  )
}

export function Bars({ title, rows, x, series, format = plain, axisFormat, height = 210, onPick, stacked, colors, horizontal, labelWidth = 96 }: ChartProps & { stacked?: boolean; colors?: string[]; horizontal?: boolean; labelWidth?: number }) {
  return (
    <figure aria-label={title} className="relative overflow-hidden">
      {series.length > 1 && <div className="mb-2"><Legend items={series} /></div>}
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 6, right: 12, bottom: 0, left: 0 }} barCategoryGap={horizontal ? '28%' : '32%'}>
          <CartesianGrid vertical={!!horizontal} horizontal={!horizontal} stroke="var(--grid)" />
          {horizontal ? <><XAxis type="number" {...AXIS} tickFormatter={axisFormat ?? format} /><YAxis type="category" dataKey={x} {...AXIS} width={labelWidth} interval={0} /></>
            : <><XAxis dataKey={x} {...AXIS} tickMargin={6} interval={0} /><YAxis {...AXIS} width={46} tickFormatter={axisFormat ?? format} /></>}
          <Tooltip content={(p) => <Hover {...(p as object)} series={series} format={format} />} cursor={{ fill: 'var(--sunken)' }} />
          {series.map((s, k) => (
            <Bar key={s.key} dataKey={s.key} stackId={stacked ? 'a' : undefined} fill={s.color} maxBarSize={34} stroke="var(--surface)" strokeWidth={stacked ? 1 : 0} animationDuration={450}
              radius={!stacked || k === series.length - 1 ? (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]) : 0} className={clsx(onPick && 'cursor-pointer')} onClick={onPick ? (_, i) => onPick(rows[i], s.key) : undefined}>
              {colors && rows.map((_, i) => <Cell key={i} fill={colors[i]} />)}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
      <Hidden {...{ rows, x, series, format, title }} />
    </figure>
  )
}

/** One divided bar for a share of the whole. Each part is a button that lists its loans. */
export function ShareBar({ parts, onPick }: { parts: { id: string; label: ReactNode; text: string; value: number; color: string; note: string }[]; onPick: (id: string) => void }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1
  return (
    <div>
      <div className="flex h-7 gap-0.5 overflow-hidden rounded-md">
        {parts.filter((p) => p.value > 0).map((p) => <button key={p.id} type="button" aria-label={`${p.text}: ${p.note}`} title={`${p.text}: ${p.note}`} onClick={() => onPick(p.id)} className="h-full min-w-1 transition-opacity hover:opacity-80" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {parts.map((p) => <li key={p.id}><button type="button" onClick={() => onPick(p.id)} className="flex w-full items-center justify-between gap-3 border-b border-line py-1.5 text-left hover:bg-sunken">{p.label}<span className="num whitespace-nowrap text-right text-xs text-soft">{p.note}</span></button></li>)}
      </ul>
    </div>
  )
}

/** Where loans moved between two months. Below the diagonal improved, above it got worse. */
export function MigrationMatrix({ pairs, from, to, onPick }: { pairs: { a: Snap; b: Snap }[]; from: string; to: string; onPick: (title: string, rows: Snap[]) => void }) {
  const cells = new Map<string, Snap[]>()
  for (const { a, b } of pairs) { const k = `${a.stage}|${b.stage}`; cells.set(k, [...(cells.get(k) ?? []), b]) }
  return (
    <div className="thin-scroll relative overflow-x-auto">
      <table className="num w-full min-w-[440px] table-fixed border-separate border-spacing-0.5 text-center text-xs">
        <caption className="sr-only">Loans by stage in {from} and in {to}</caption>
        <thead><tr><th scope="col" className="w-[88px] text-left font-normal text-faint">{from} to {to}</th>{STAGES.map((s) => <th key={s} scope="col" className="pb-1 font-medium text-soft">{STAGE_LABEL[s].replace(' risk', '')}</th>)}</tr></thead>
        <tbody>
          {STAGES.map((r, i) => {
            const rowTotal = STAGES.reduce((n, c) => n + (cells.get(`${r}|${c}`)?.length ?? 0), 0)
            return (
              <tr key={r}><th scope="row" className="text-left font-medium text-soft">{STAGE_LABEL[r].replace(' risk', '')}</th>
                {STAGES.map((c, j) => {
                  const rows = cells.get(`${r}|${c}`) ?? []
                  const share = rowTotal ? rows.length / rowTotal : 0
                  const hue = i === j ? 'var(--line-strong)' : j > i ? 'var(--high)' : 'var(--teal)'
                  return <td key={c} className="p-0">{rows.length ? <button type="button" onClick={() => onPick(`${STAGE_LABEL[r]} in ${from}, ${STAGE_LABEL[c]} in ${to}`, rows)} title={`${Math.round(share * 100)}% of loans that were ${STAGE_LABEL[r]}`} className="h-9 w-full rounded font-semibold transition-transform hover:scale-[1.04]" style={{ background: `color-mix(in oklab, ${hue} ${Math.round(14 + share * 46)}%, var(--surface))` }}>{rows.length}</button> : <span className="block h-9 rounded bg-sunken leading-9 text-faint">0</span>}</td>
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="mt-2"><Legend items={[{ label: 'Got worse', color: 'var(--high)' }, { label: 'Improved', color: 'var(--teal)' }, { label: 'No change', color: 'var(--line-strong)' }]} /></div>
    </div>
  )
}

/** Share of performing loans flagged, for each pair of groups. */
export function Heatmap({ rows, rowKey, colKey, rowLabel, onPick }: { rows: Snap[]; rowKey: (s: Snap) => string; colKey: (s: Snap) => string; rowLabel: string; onPick: (title: string, rows: Snap[]) => void }) {
  const r = [...new Set(rows.map(rowKey))].sort(), c = [...new Set(rows.map(colKey))].sort()
  const [hover, setHover] = useState('')
  return (
    <div className="thin-scroll relative overflow-x-auto">
      <table className="num w-full min-w-[420px] border-separate border-spacing-0.5 text-center text-xs">
        <caption className="sr-only">Share of performing loans flagged, by {rowLabel}</caption>
        <thead><tr><th className="text-left font-normal text-faint" scope="col">{rowLabel}</th>{c.map((k) => <th key={k} scope="col" className="pb-1 font-medium text-soft">{k}</th>)}</tr></thead>
        <tbody>{r.map((a) => <tr key={a}><th scope="row" className="whitespace-nowrap pr-3 text-left font-medium text-soft">{a}</th>{c.map((b) => {
          const all = rows.filter((x) => rowKey(x) === a && colKey(x) === b && x.dpd === 0), hit = all.filter((x) => x.stage === 'emerging')
          const v = all.length ? hit.length / all.length : 0
          return <td key={b} className="p-0"><button type="button" disabled={!hit.length} onMouseEnter={() => setHover(`${a}, ${b}: ${hit.length} of ${all.length} performing loans flagged`)} onMouseLeave={() => setHover('')} onClick={() => onPick(`${a}, ${b}: emerging risk`, hit)} className="h-8 w-full rounded font-medium transition-transform enabled:hover:scale-[1.04]" style={{ background: `color-mix(in oklab, var(--high) ${Math.round(Math.min(v * 260, 75))}%, var(--sunken))` }}>{all.length ? `${Math.round(v * 100)}%` : '0%'}</button></td>
        })}</tr>)}</tbody>
      </table>
      <p className="mt-2 h-4 text-xs text-soft">{hover || 'Each cell: share of performing loans at emerging risk.'}</p>
    </div>
  )
}
export const stageSeries = (stages: Stage[]): Series[] => stages.map((s) => ({ key: s, label: STAGE_LABEL[s], color: STAGE_COLOR[s] }))
