<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { mock } from './api'
import { readiness, summarize } from './batch/readiness'
import { formatCents, parseCents } from './money/cents'
import { useBatch, useLines } from './resources'
import { states, type Allocation, type Change, type Line, type State } from './types'
import LineRow from './LineRow.vue'
import ReviewDialog from './ReviewDialog.vue'

const id = /^\/batches\/([\w-]+)\/?$/.exec(location.pathname)?.[1] ?? 'B-104'
if (location.pathname === '/') history.replaceState(null, '', '/batches/B-104')
const { data: batch, error: batchError, load: loadBatch } = useBatch(id)
const { data: lines, error: linesError, load: loadLines, save, resolve, statuses, posted, announce } = useLines(id, loadBatch)
const loaded = ref(false)
const filter = ref<State | 'All'>('All')
const sort = ref('date')
const delay = ref('120')
const controlsMessage = ref('')
const modal = shallowRef<{ line: Line; mode: 'Match' | 'Exclude'; trigger: HTMLElement }>()
const summary = computed(() => batch.value && summarize(batch.value, lines.value))
const ready = computed(() => batch.value && readiness(batch.value, lines.value))
const readOnly = computed(() => posted.value || batch.value?.status === 'Posted')
const rows = computed(() => {
  const filtered = lines.value.filter(line => filter.value === 'All' || line.state === filter.value)
  if (sort.value === 'date') return filtered
  const direction = sort.value === 'paid-asc' ? 1 : -1
  return filtered.sort((a, b) => direction * (parseCents(a.paid) - parseCents(b.paid)))
})
const money = (value: string) => formatCents(parseCents(value))
async function load() {
  await Promise.all([loadBatch(), loadLines()])
  loaded.value = true
}
onMounted(load)
async function focusRow(id: string, trigger?: HTMLElement) {
  await nextTick()
  if (trigger?.isConnected) trigger.focus()
  else (document.getElementById(id) ?? document.getElementById('lines-title'))?.focus()
}
function close() {
  const before = modal.value
  modal.value = undefined
  if (before) void focusRow(before.line.id, before.trigger)
}
async function saveRow(line: Line, change: Change, allocations?: Allocation[]) {
  const pending = save(line, change, allocations)
  await nextTick()
  if (document.activeElement === document.body) await focusRow(line.id)
  await pending
  if (document.activeElement === document.body) await focusRow(line.id)
}
function submit(change: Change, allocations?: Allocation[]) {
  const line = modal.value?.line
  close()
  if (line) void saveRow(line, change, allocations)
}
async function resolveRow(id: string, mine: boolean) {
  const pending = resolve(id, mine)
  await focusRow(id)
  await pending
}
</script>

<template>
  <header><strong>Remittance Review</strong><nav aria-label="Sample batches">
    <a v-for="sample in ['B-104','B-105','B-500']" :key="sample" :href="'/batches/' + sample" :aria-current="id === sample ? 'page' : undefined">{{ sample }}</a>
  </nav></header>
  <main>
    <div class="toolbar"><div><small>{{ batch?.labId }}</small><h1>Batch {{ id }}</h1></div>
      <strong v-if="batch" class="badge">{{ readOnly ? 'Posted · Read-only' : 'Open' }}</strong>
    </div>
    <p v-if="!loaded" role="status">Loading batch…</p>
    <div v-if="batchError || linesError" role="alert" class="panel">
      <p>{{ batchError || linesError }}</p><button @click="load">Retry loading</button>
    </div>
    <template v-if="loaded && batch && summary && ready && !linesError">
      <section class="panel" aria-label="Batch totals">
        <dl><div><dt>Expected payment</dt><dd>{{ money(batch.expectedAmount) }}</dd></div>
          <div v-for="state in states" :key="state"><dt>{{ state }}</dt><dd>{{ formatCents(summary.totals[state]) }}</dd></div>
          <div><dt>Difference</dt><dd>{{ formatCents(summary.difference) }}</dd></div>
        </dl>
        <div class="readiness" :class="{ green: ready.ready && !readOnly }">
          <strong>{{ ready.ready && !readOnly ? 'Ready to post' : 'Not ready' }}</strong>
          <ul v-if="ready.reasons.length"><li v-for="reason in ready.reasons" :key="reason">{{ reason }}</li></ul>
        </div>
      </section>
      <section class="panel" aria-labelledby="lines-title">
        <div class="toolbar"><div><h2 id="lines-title" tabindex="-1">Remittance lines</h2><small>{{ rows.length }} of {{ lines.length }} lines</small></div>
          <div class="actions">
            <label>State <select v-model="filter"><option>All</option><option v-for="state in states" :key="state">{{ state }}</option></select></label>
            <label>Sort <select v-model="sort"><option value="date">Service date</option><option value="paid-asc">Paid, low to high</option><option value="paid-desc">Paid, high to low</option></select></label>
          </div>
        </div>
        <div class="table" tabindex="0" aria-label="Scrollable remittance table">
          <table><thead><tr><th v-for="column in ['Line / claim','Code','Service date','Billed','Paid','Adjustments','State','Insurer remark','Actions']" :key="column" scope="col">{{ column }}</th></tr></thead>
          <tbody>
            <LineRow v-for="line in rows" :key="line.id" :line="line" :status="statuses[line.id]" :posted="readOnly"
              @save="saveRow" @dialog="(line, mode, trigger) => modal = { line, mode, trigger }" @resolve="resolveRow" />
            <tr v-if="!rows.length"><td colspan="9">No lines in this state.</td></tr>
          </tbody></table>
        </div>
      </section>
    </template>
    <details class="panel"><summary>Mock controls</summary>
      <div class="actions"><label>Delay <select v-model="delay" @change="mock.delay(delay === 'random' ? delay : Number(delay))">
        <option value="120">120 ms</option><option value="1200">1,200 ms</option><option value="random">Random (100–1,500 ms)</option>
      </select></label><button @click="mock.failNext(); controlsMessage = 'Failure armed for the next request.'">Fail next request</button></div>
      <p v-if="controlsMessage" role="status">{{ controlsMessage }}</p>
    </details>
    <p class="sr-only" aria-live="polite">{{ announce }}</p>
    <ReviewDialog v-if="modal" :line="modal.line" :mode="modal.mode" @close="close" @save="submit" />
  </main>
</template>
