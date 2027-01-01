import { api } from './api'

type Cell = string | number | null | undefined

/** Quote when needed, and defuse cells that a spreadsheet would run as a formula. */
export function csvCell(v: Cell): string {
  if (v == null) return ''
  let s = String(v)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
export const toCsv = (header: string[], rows: Cell[][]) => [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')

export function saveFile(name: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: `${type};charset=utf-8` }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** The server checks the export permission and writes the audit entry before the file is made. */
export async function exportCsv(name: string, header: string[], rows: Cell[][]) {
  await api('/exports', { method: 'POST', body: { name, rows: rows.length } })
  saveFile(`${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`, toCsv(header, rows))
}
