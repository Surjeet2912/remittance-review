import { readiness, summarize, valid } from './batch/readiness'
import { allocate } from './money/allocate'
import { decimalCents, parseCents } from './money/cents'
import { seed } from './seed'
import type { Batch, Charge, Change, Line, State } from './types'

type Details = Batch & { canPost: boolean; totals: Record<State, string> }
type Code = 'validation' | 'not_found' | 'batch_posted' | 'stale_version' | 'unavailable'
interface Problem { type: string; title: string; status: number; code: Code; errors?: Record<string, string[]>; current?: Line }
export class ApiError extends Error {
  constructor(public problem: Problem) { super(problem.title) }
}
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const fail = (status: number, code: Code, title: string, details: Partial<Problem> = {}) => Response.json(
  { type: 'urn:remittance:' + code, title, status, code, ...details },
  { status, headers: { 'Content-Type': 'application/problem+json' } },
)
const invalid = (field: string, message: string) => fail(422, 'validation', 'Validation failed', { errors: { [field]: [message] } })

export function createMock() {
  const { batches, lines, charges } = seed()
  let delay: number | 'random' = 120
  let failNext = false
  async function request(req: Request) {
    const failThis = failNext
    failNext = false
    await new Promise<void>((resolve, reject) => {
      req.signal.throwIfAborted()
      const abort = () => { clearTimeout(timer); reject(req.signal.reason) }
      const timer = setTimeout(() => {
        req.signal.removeEventListener('abort', abort)
        resolve()
      }, delay === 'random' ? 100 + Math.floor(Math.random() * 1401) : delay)
      req.signal.addEventListener('abort', abort, { once: true })
    })
    if (failThis) return fail(503, 'unavailable', 'The mock request failed')
    const url = new URL(req.url)
    const [, resource, id, action] = url.pathname.split('/')
    const missing = () => fail(404, 'not_found', 'Resource not found')
    if (req.method === 'GET' && resource === 'batches') {
      const batch = batches.find(item => item.id === id && item.labId === 'LAB-A')
      if (!batch) return missing()
      const rows = lines.filter(line => line.batchId === id).sort((a, b) =>
        compare(a.dateOfService, b.dateOfService) || compare(a.id, b.id))
      if (action === 'lines') return Response.json(rows)
      if (action) return missing()
      const { totals } = summarize(batch, rows)
      return Response.json({ ...batch, canPost: readiness(batch, rows).ready,
        totals: Object.fromEntries(Object.entries(totals).map(([state, cents]) => [state, decimalCents(cents)])) })
    }
    if (req.method === 'GET' && resource === 'charges') {
      const query = (url.searchParams.get('q') ?? '').trim().toLowerCase()
      if (!query) return invalid('q', 'Enter a claim ID or code')
      const limit = Number(url.searchParams.get('limit') ?? 20)
      return Response.json(charges.filter(charge => charge.labId === 'LAB-A' &&
        [charge.claimId, charge.code].some(value => value.toLowerCase().startsWith(query)))
        .sort((a, b) => compare(a.claimId, b.claimId) || compare(a.id, b.id))
        .slice(0, Number.isInteger(limit) && limit > 0 ? Math.min(limit, 50) : 20))
    }
    if (req.method !== 'PUT' || resource !== 'lines' || !['match', 'state'].includes(action)) return missing()
    let data: unknown
    try { data = await req.json() }
    catch { return fail(400, 'validation', 'Malformed JSON', { errors: { body: ['Provide valid JSON'] } }) }
    const body = data && typeof data === 'object' ? data as Record<string, unknown> : {}
    const line = lines.find(item => item.id === id)
    const batch = batches.find(item => item.id === line?.batchId && item.labId === 'LAB-A')
    if (!line || !batch) return missing()
    if (batch.status === 'Posted') return fail(409, 'batch_posted', 'Batch is posted')
    if (!Number.isInteger(body.version)) return invalid('version', 'An integer version is required')
    if (body.version !== line.version) return fail(409, 'stale_version', 'Line changed', { current: line })
    if (!valid(line) && (action === 'match' || body.state !== 'Excluded')) {
      return invalid('state', 'Invalid lines can only be excluded')
    }
    if (action === 'match') {
      const ids = body.chargeIds
      if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) {
        return invalid('chargeIds', 'Select distinct charges')
      }
      const selected = ids.map((id: unknown) => charges.find(charge =>
        charge.id === id && charge.labId === batch.labId && charge.claimId === line.claimId))
      if (!selected.every((charge): charge is Charge => !!charge)) {
        return invalid('chargeIds', 'All charges must belong to the line’s claim and lab')
      }
      line.state = 'Matched'
      line.allocations = allocation(line, selected)
      delete line.reason
    } else {
      const state = body.state
      if (state !== 'Unmatched' && state !== 'Suspense' && state !== 'Excluded') return invalid('state', 'Choose a supported state')
      const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
      if (state === 'Excluded' && (!reason || reason.length > 200)) return invalid('reason', 'Enter 1–200 characters')
      line.state = state
      line.allocations = []
      line.reason = reason || undefined
    }
    line.version++
    return Response.json(line)
  }
  return { request, delay(value: number | 'random') { delay = value }, failNext() { failNext = true } }
}

export function allocation(line: Line, charges: Charge[]) {
  return allocate(parseCents(line.paid), charges.map(charge => ({
    id: charge.id, amountCents: parseCents(charge.amount),
  }))).map(({ chargeId, amountCents }) => ({ chargeId, amount: decimalCents(amountCents) }))
}

export const mock = createMock()
export function createClient(transport: (request: Request) => Promise<Response>, base = 'https://remittance.invalid') {
  async function read<T>(path: string, options?: RequestInit) {
    const response = await transport(new Request(new URL(path, base), options))
    if (!response.ok) throw new ApiError(await response.json() as Problem)
    return await response.json() as T
  }
  return {
    batch: (id: string) => read<Details>('/batches/' + encodeURIComponent(id)),
    lines: (id: string) => read<Line[]>('/batches/' + encodeURIComponent(id) + '/lines'),
    charges: (q: string, signal?: AbortSignal) => read<Charge[]>('/charges?' + new URLSearchParams({ q }), { signal }),
    save: (line: Line, change: Change) => read<Line>(
      '/lines/' + encodeURIComponent(line.id) + ('chargeIds' in change ? '/match' : '/state'), {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...change, version: line.version }),
      }),
  }
}
export const api = createClient(mock.request)
