import clsx from 'clsx'
import { Check, FileSpreadsheet } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import type { ImportResult } from '../lib/types'

export const PIPELINE = ['Loan file', 'Data validation', 'Feature processing', 'Risk prediction', 'Explainability', 'Exposure ranking', 'Action queue']

/**
 * Replays the stages the server really ran. The server is faster than the eye,
 * so each step is held on screen briefly while its true time is printed.
 */
export function Pipeline({ result, filename, rows, onDone, pace = 420, big }: { result: ImportResult | null; filename: string; rows: number; onDone?: () => void; pace?: number; big?: boolean }) {
  const [at, setAt] = useState(result ? 1 : 0)
  useEffect(() => {
    if (!result) { setAt(0); return }
    setAt(1)
    const timer = setInterval(() => setAt((v) => { if (v >= PIPELINE.length) { clearInterval(timer); return v } return v + 1 }), pace)
    return () => clearInterval(timer)
  }, [result, pace])
  useEffect(() => { if (at >= PIPELINE.length) onDone?.() }, [at]) // eslint-disable-line
  return (
    <ol className="grid grid-cols-1 gap-x-2 gap-y-3 sm:grid-cols-4 xl:grid-cols-7" aria-label="Processing steps">
      {PIPELINE.map((name, i) => {
        const done = i < at, now = i === at, stage = i ? result?.stages[i - 1] : null
        return (
          <li key={name} className="min-w-0">
            <div className="relative h-1.5 overflow-hidden rounded-full bg-line"><motion.div className="absolute inset-0 origin-left rounded-full bg-teal" initial={false} animate={{ scaleX: done ? 1 : now ? 0.5 : 0 }} transition={{ duration: 0.35 }} /></div>
            <div className={clsx('mt-2 flex items-center gap-1.5 font-semibold transition-colors', big && 'text-[15px]', done ? 'text-ink' : 'text-faint')}>{i === 0 ? <FileSpreadsheet className="size-3.5 shrink-0" aria-hidden /> : done && <Check className="size-3.5 shrink-0 text-teal-ink" aria-label="Done" />}{name}</div>
            <p className={clsx('num mt-0.5 text-soft transition-opacity [overflow-wrap:anywhere]', big ? 'text-[13px]' : 'text-xs', !done && 'opacity-0')}>{i === 0 ? `${filename}, ${rows} rows` : stage?.detail}{stage && <span className="block text-faint">{stage.ms < 1 ? 'under 1' : Math.round(stage.ms)} ms</span>}</p>
          </li>
        )
      })}
    </ol>
  )
}
