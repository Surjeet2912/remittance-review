import { ref, shallowRef } from 'vue'
import { api, ApiError } from './api'
import type { Allocation, Change, Charge, Line } from './types'

function resource<T>(initial: T) {
  return { data: shallowRef<T>(initial), loading: ref(false), error: ref('') }
}
const message = (error: unknown) => error instanceof Error ? error.message : 'Request failed'

function loadable<T>(initial: T, request: () => Promise<T>) {
  const state = resource(initial)
  async function load() {
    if (state.loading.value) return
    state.loading.value = true
    state.error.value = ''
    try { state.data.value = await request() }
    catch (error) { state.error.value = message(error) }
    finally { state.loading.value = false }
  }
  return { ...state, load }
}

export const useBatch = (id: string) => loadable<Awaited<ReturnType<typeof api.batch>> | null>(null, () => api.batch(id))

export function useCharges(search = api.charges) {
  const state = resource<Charge[]>([])
  let timer: ReturnType<typeof setTimeout>
  let controller: AbortController | undefined
  let generation = 0
  function query(input: string) {
    const current = ++generation
    clearTimeout(timer)
    controller?.abort()
    state.data.value = []
    state.error.value = ''
    const q = input.trim()
    state.loading.value = !!q
    if (!q) return
    const signal = (controller = new AbortController()).signal
    timer = setTimeout(async () => {
      try {
        const data = await search(q, signal)
        if (current === generation) state.data.value = data
      } catch (error) {
        if (current === generation) state.error.value = message(error)
      } finally {
        if (current === generation) state.loading.value = false
      }
    }, 300)
  }
  return { ...state, query }
}

interface Conflict { mine: Line; current: Line; change: Change }
export interface RowStatus { saving?: boolean; conflict?: Conflict; errors?: string[] }

export function useLines(id: string, reloadBatch: () => Promise<void>, client = api) {
  const state = loadable<Line[]>([], () => client.lines(id))
  const statuses = shallowRef<Record<string, RowStatus>>({})
  const posted = ref(false)
  const announce = ref('')
  const replace = (line: Line) => {
    state.data.value = state.data.value.map(item => item.id === line.id ? line : item)
  }
  const setStatus = (id: string, status: RowStatus) => {
    statuses.value = { ...statuses.value, [id]: status }
  }
  async function save(before: Line, change: Change, allocations: Allocation[] = []) {
    if (posted.value || statuses.value[before.id]?.saving) return
    announce.value = ''
    setStatus(before.id, { saving: true })
    const mine: Line = { ...before, allocations, state: 'chargeIds' in change ? 'Matched' : change.state,
      reason: 'reason' in change ? change.reason : undefined }
    replace(mine)
    try {
      replace(await client.save(before, change))
      setStatus(before.id, {})
      announce.value = before.id + ' saved.'
    } catch (error) {
      replace(before)
      const problem = error instanceof ApiError ? error.problem : undefined
      if (problem?.code === 'stale_version' && problem.current) {
        setStatus(before.id, { conflict: { mine, current: problem.current, change } })
        announce.value = before.id + ' was changed by another reviewer.'
      } else if (problem?.code === 'batch_posted') {
        posted.value = true
        setStatus(before.id, {})
        announce.value = 'The batch is posted and read-only.'
        await Promise.all([reloadBatch(), state.load()])
      } else {
        const errors = problem?.errors ? Object.entries(problem.errors).flatMap(([field, entries]) =>
          entries.map(entry => field + ': ' + entry)) : [message(error)]
        setStatus(before.id, { errors })
        announce.value = before.id + ': ' + errors.join(' ')
      }
    }
  }
  async function resolve(id: string, mine: boolean) {
    const conflict = statuses.value[id]?.conflict
    if (!conflict) return
    replace(conflict.current)
    setStatus(id, {})
    if (mine) await save(conflict.current, conflict.change, conflict.mine.allocations)
    else announce.value = id + ' uses the server version.'
  }
  return { ...state, save, resolve, statuses, posted, announce }
}
