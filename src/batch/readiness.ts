import type { Batch, Line } from '../types'
import { formatCents, parseCents } from '../money/cents'

export function valid(line: Line) {
  return parseCents(line.billed) === parseCents(line.paid) + parseCents(line.adjustments)
}

export function summarize(batch: Batch, lines: Line[]) {
  const totals = { Matched: 0, Unmatched: 0, Suspense: 0, Excluded: 0 }
  let unmatched = 0
  for (const line of lines) {
    totals[line.state] += parseCents(line.paid)
    if (line.state === 'Unmatched') unmatched++
  }
  return { totals, unmatched, difference: parseCents(batch.expectedAmount) - totals.Matched - totals.Suspense - totals.Excluded }
}

export function readiness(batch: Batch, lines: Line[]): { ready: boolean; reasons: string[] } {
  const { difference, unmatched } = summarize(batch, lines)
  const reasons: string[] = []
  if (batch.status === 'Posted') reasons.push('Batch is posted')
  if (unmatched) reasons.push(`${unmatched} ${unmatched === 1 ? 'line' : 'lines'} unmatched`)
  if (difference) reasons.push(`Totals differ by ${formatCents(Math.abs(difference))}`)
  return { ready: reasons.length === 0, reasons }
}
