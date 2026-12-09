<script setup lang="ts">
import { computed } from 'vue'
import { valid } from './batch/readiness'
import { formatCents, parseCents } from './money/cents'
import type { RowStatus } from './resources'
import type { Change, Line } from './types'
const props = defineProps<{ line: Line; status?: RowStatus; posted: boolean }>()
const emit = defineEmits<{ save: [Line, Change]; dialog: [Line, 'Match' | 'Exclude', HTMLElement]; resolve: [string, boolean] }>()
const invalid = computed(() => !valid(props.line))
const busy = computed(() => !!props.status?.saving || !!props.status?.conflict)
const money = (value: string) => formatCents(parseCents(value))
const summary = (line: Line) => [line.state, ...line.allocations.map(item => item.chargeId + ' ' + money(item.amount)), line.reason]
  .filter(Boolean).join(' · ')
function open(mode: 'Match' | 'Exclude', event: MouseEvent) {
  emit('dialog', props.line, mode, event.currentTarget as HTMLElement)
}
</script>

<template>
  <tr :id="line.id" tabindex="-1">
    <th scope="row">{{ line.id }}<small>{{ line.claimId }}</small></th>
    <td>{{ line.code }}<small v-if="line.originalCode">Original {{ line.originalCode }}</small></td>
    <td>{{ line.dateOfService }}</td>
    <td class="money">{{ money(line.billed) }}</td>
    <td class="money">{{ money(line.paid) }}</td>
    <td class="money">{{ money(line.adjustments) }}</td>
    <td><strong class="badge">{{ line.state }}</strong>
      <small v-if="invalid" class="error"><span aria-hidden="true">⚠</span> Invalid amounts. Exclusion only.</small>
      <small v-for="item in line.allocations" :key="item.chargeId">{{ item.chargeId }} · {{ money(item.amount) }}</small>
      <small v-if="line.reason">{{ line.reason }}</small>
    </td>
    <td class="remark">{{ line.remark || '—' }}</td>
    <td>
      <span v-if="posted">Read-only</span>
      <div v-else class="actions">
        <button :aria-disabled="busy || invalid" @click="!busy && !invalid && open('Match', $event)">Match…</button>
        <button :aria-disabled="busy || invalid" @click="!busy && !invalid && emit('save', line, { state: 'Suspense' })">Suspense</button>
        <button :aria-disabled="busy" @click="!busy && open('Exclude', $event)">Exclude</button>
        <button :aria-disabled="busy || invalid || line.state === 'Unmatched'" @click="!busy && !invalid && line.state !== 'Unmatched' && emit('save', line, {state:'Unmatched'})">Unmatch</button>
      </div>
      <small v-if="status?.saving">Saving…</small>
      <small v-for="error in status?.errors" :key="error" class="error">{{ error }}</small>
      <aside v-if="status?.conflict" class="conflict">
        <strong>Concurrent change</strong>
        <small>Yours · {{ summary(status.conflict.mine) }}</small>
        <small>Server v{{ status.conflict.current.version }} · {{ summary(status.conflict.current) }}</small>
        <div class="actions">
          <button :disabled="posted" @click="emit('resolve', line.id, true)">Keep mine</button>
          <button @click="emit('resolve', line.id, false)">Take theirs</button>
        </div>
      </aside>
    </td>
  </tr>
</template>
