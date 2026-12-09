import { afterEach, expect, it, vi } from 'vitest'
import { allocation, createClient, createMock } from './api'
import { readiness, summarize } from './batch/readiness'
import { allocate } from './money/allocate'
import { formatCents, parseCents } from './money/cents'
import { useCharges, useLines } from './resources'
import { seed } from './seed'
import type { Charge } from './types'

afterEach(() => vi.useRealTimers())

it('parses and formats exact signed integer cents', () => {
  expect(parseCents('-200.00')).toBe(-20000)
  expect(formatCents(-20000)).toBe('−$200.00')
  expect(formatCents(123450)).toBe('$1,234.50')
  for (const invalid of ['120.5', '1e2', '1.00\n', '90071992547409.92']) {
    expect(() => parseCents(invalid)).toThrow()
  }
})

it.each([
  { paid: 20000, weights: [25000, 25000], shares: [10000, 10000] },
  { paid: 10001, weights: [6000, 4000], shares: [6001, 4000] },
  { paid: 10000, weights: [3333, 3333, 3333], shares: [3334, 3333, 3333] },
  { paid: -10001, weights: [6000, 4000], shares: [-6001, -4000] },
])('allocates $paid cents exactly', ({ paid, weights, shares }) => {
  const calculated = allocate(paid, weights.map((amountCents, index) => ({ id: 'CH-' + (index + 1), amountCents })))
  expect(calculated.map(item => item.amountCents)).toEqual(shares)
  expect(calculated.reduce((total, share) => total + share.amountCents, 0)).toBe(paid)
})

it('includes reversals in readiness and rejects posted batches', () => {
  const { batches, lines } = seed()
  const rows = lines.filter(line => line.batchId === batches[0].id)
  expect(summarize(batches[0], rows)).toEqual({
    totals: { Matched: 23000, Unmatched: 27500, Suspense: 0, Excluded: 0 }, difference: 27500, unmatched: 3,
  })
  expect(readiness(batches[0], rows)).toEqual({ ready: false, reasons: ['3 lines unmatched', 'Totals differ by $275.00'] })
  expect(readiness(batches[1], lines.filter(line => line.batchId === 'B-105'))).toEqual({
    ready: false, reasons: ['Batch is posted'],
  })
})

it.each(['result', 'error'])('ignores a stale search %s', async outcome => {
  vi.useFakeTimers()
  const aborted = vi.fn()
  const charge = seed().charges[0]
  const search = useCharges((q, signal) => new Promise<Charge[]>((resolve, reject) => {
    if (q === 'old') {
      signal?.addEventListener('abort', aborted)
      setTimeout(() => outcome === 'error' ? reject(new Error('stale')) : resolve([]), 800)
    } else setTimeout(() => resolve([charge]), 10)
  }))
  search.query('old')
  await vi.advanceTimersByTimeAsync(300)
  search.query('new')
  expect(aborted).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(311)
  expect(search.data.value).toEqual([charge])
  await vi.advanceTimersByTimeAsync(600)
  expect(search.data.value).toEqual([charge])
  expect(search.error.value).toBe('')
})

it('uses the preview allocation, rolls back a stale write, then retries using the current version', async () => {
  const mock = createMock()
  mock.delay(0)
  const client = createClient(mock.request)
  const save = vi.spyOn(client, 'save')
  const rows = useLines('B-104', async () => {}, client)
  await rows.load()
  const line = rows.data.value.find(line => line.id === 'L-6')!
  const charges = await client.charges('C-504')
  const server = await client.save(line, { chargeIds: charges.map(charge => charge.id) })
  expect(server.allocations).toEqual(allocation(line, charges))
  const pending = rows.save(line, { state: 'Suspense' })
  expect(rows.data.value.find(item => item.id === line.id)?.state).toBe('Suspense')
  await pending
  expect(rows.data.value.find(item => item.id === line.id)).toEqual(line)
  expect(rows.statuses.value[line.id].conflict?.current.version).toBe(2)
  await rows.resolve(line.id, true)
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ version: 2 }), { state: 'Suspense' })
  expect(rows.data.value.find(item => item.id === line.id)).toMatchObject({ version: 3, state: 'Suspense' })
})

it('rolls back field validation and reloads after a posted response', async () => {
  const mock = createMock()
  mock.delay(0)
  const client = createClient(mock.request)
  const rows = useLines('B-104', async () => {}, client)
  await rows.load()
  const invalid = rows.data.value.find(line => line.id === 'L-9')!
  await rows.save(invalid, { state: 'Excluded' })
  expect(rows.statuses.value[invalid.id].errors?.[0]).toMatch(/^reason:/)
  expect(rows.data.value.find(line => line.id === invalid.id)).toEqual(invalid)
  const reload = vi.fn(async () => {})
  const posted = useLines('B-105', reload, client)
  await posted.load()
  await posted.save(posted.data.value[0], { state: 'Suspense' })
  expect(reload).toHaveBeenCalledOnce()
  expect(posted.posted.value).toBe(true)
  expect(posted.data.value[0].state).toBe('Matched')
})
