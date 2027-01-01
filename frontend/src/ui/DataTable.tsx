import clsx from 'clsx'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, Search } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useSession } from '../lib/api'
import { exportCsv } from '../lib/csv'
import { useUi } from '../lib/store'
import { Button, Empty, IconButton, Input, Select } from './kit'

export interface Column<T> {
  id: string; header: string
  cell: (row: T, index: number) => ReactNode
  /** Value used for sorting and CSV. Without it the column is display only. */
  value?: (row: T) => string | number | null
  right?: boolean; hidden?: boolean; className?: string
}
interface Props<T> {
  id: string; columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string | number; onRow?: (r: T) => void
  sort?: { id: string; desc: boolean }; searchText?: (r: T) => string; searchLabel?: string; filters?: ReactNode; exportName?: string; pageSize?: number; empty?: ReactNode
  rowClass?: (r: T) => string | undefined
}

export function DataTable<T>({ id, columns, rows, rowKey, onRow, sort: initial, searchText, searchLabel = 'Search', filters, exportName, pageSize = 15, empty, rowClass }: Props<T>) {
  const { data: session } = useSession()
  const [sort, setSort] = useState(initial ?? null)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(pageSize)
  const hidden = useUi((s) => s.hiddenColumns[id]) ?? columns.filter((c) => c.hidden).map((c) => c.id)
  const setHidden = useUi((s) => s.setHidden)
  const visible = columns.filter((c) => !hidden.includes(c.id))

  const sorted = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const found = searchText && words.length ? rows.filter((r) => { const t = searchText(r).toLowerCase(); return words.every((w) => t.includes(w)) }) : rows
    const by = sort && columns.find((c) => c.id === sort.id)?.value
    if (!by) return found
    return [...found].sort((a, b) => {
      const x = by(a), y = by(b)
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1 // blanks always last
      const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en-IN', { numeric: true })
      return sort!.desc ? -d : d
    })
  }, [rows, query, sort, columns, searchText])

  const pages = Math.max(1, Math.ceil(sorted.length / size))
  useEffect(() => { setPage(0) }, [query, sort, size, rows.length])
  const safePage = Math.min(page, pages - 1)
  const shown = sorted.slice(safePage * size, (safePage + 1) * size)
  const canExport = !!exportName && session?.user.can.includes('export')

  return (
    <div className="min-w-0">
      {(searchText || filters || exportName) && (
        <div className="no-print flex flex-wrap items-center gap-2 px-4 py-2.5">
          {searchText && <div className="relative w-full sm:w-56"><Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden /><Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={searchLabel} aria-label={searchLabel} className="pl-8" /></div>}
          {filters}
          <div className="ml-auto flex items-center gap-1">
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild><Button size="sm" variant="ghost"><Columns3 className="size-3.5" />Columns</Button></DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content align="end" className="anim-pop z-50 min-w-48 rounded-lg border border-line bg-surface p-1 shadow-xl">
                  {columns.map((c) => (
                    <DropdownMenu.CheckboxItem key={c.id} checked={!hidden.includes(c.id)} disabled={visible.length === 1 && !hidden.includes(c.id)} onSelect={(e) => e.preventDefault()}
                      onCheckedChange={(on) => setHidden(id, on ? hidden.filter((h) => h !== c.id) : [...hidden, c.id])}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-sunken">
                      <span className={clsx('grid size-3.5 place-items-center rounded-[3px] border', hidden.includes(c.id) ? 'border-line-strong' : 'border-teal bg-teal text-white')}>{!hidden.includes(c.id) && <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden><path d="m2 5 2 2 4-4.5" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>}</span>{c.header}
                    </DropdownMenu.CheckboxItem>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            {canExport && <Button size="sm" variant="ghost" onClick={() => {
              const cols = visible.filter((c) => c.value)
              exportCsv(exportName!, cols.map((c) => c.header), sorted.map((r) => cols.map((c) => c.value!(r)))).then(() => toast.success(`${sorted.length} rows exported`), (e: Error) => toast.error(e.message))
            }}><Download className="size-3.5" />Export CSV</Button>}
          </div>
        </div>
      )}
      <div className="thin-scroll relative overflow-x-auto" tabIndex={0} role="region" aria-label={`${exportName ?? 'Data'} table`}>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-y border-line bg-sunken text-xs text-soft">
              {visible.map((c) => {
                const on = sort?.id === c.id
                return (
                  <th key={c.id} scope="col" aria-sort={on ? (sort!.desc ? 'descending' : 'ascending') : undefined} className={clsx('whitespace-nowrap px-3 py-1.5 font-medium first:pl-4 last:pr-4', c.right && 'text-right')}>
                    {c.value ? <button type="button" onClick={() => setSort(on ? { id: c.id, desc: !sort!.desc } : { id: c.id, desc: !!c.right })} className={clsx('inline-flex items-center gap-1 hover:text-ink', on && 'text-ink')}>{c.header}{on && (sort!.desc ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />)}</button> : c.header}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={rowKey(r)} onClick={onRow ? (e) => { if (!(e.target as HTMLElement).closest('button,a,input,select,label')) onRow(r) } : undefined}
                className={clsx('border-b border-line last:border-0', onRow && 'cursor-pointer transition-colors hover:bg-sunken', rowClass?.(r))}>
                {visible.map((c) => <td key={c.id} className={clsx('px-3 py-2 align-middle first:pl-4 last:pr-4', c.right && 'text-right', c.className)}>{c.cell(r, safePage * size + i)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && (empty ?? <Empty title="Nothing matches" hint="Change the search or filters to see more." />)}
      </div>
      {sorted.length > 10 && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2 text-xs text-soft">
          <span className="num">{safePage * size + 1} to {Math.min((safePage + 1) * size, sorted.length)} of {sorted.length.toLocaleString('en-IN')}</span>
          <div className="flex items-center gap-1">
            <label className="mr-2 flex items-center gap-1.5">Rows<Select className="w-16" value={size} onChange={(e) => setSize(Number(e.target.value))}>{[10, 15, 25, 50, 100].map((n) => <option key={n}>{n}</option>)}</Select></label>
            <IconButton label="Previous page" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}><ChevronLeft className="size-4" /></IconButton>
            <span className="num">Page {safePage + 1} of {pages}</span>
            <IconButton label="Next page" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}><ChevronRight className="size-4" /></IconButton>
          </div>
        </div>
      )}
    </div>
  )
}
