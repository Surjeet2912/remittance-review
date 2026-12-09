<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { allocation } from './api'
import { formatCents, parseCents } from './money/cents'
import { useCharges } from './resources'
import type { Allocation, Change, Charge, Line } from './types'
const props = defineProps<{ line: Line; mode: 'Match' | 'Exclude' }>()
const emit = defineEmits<{ close: []; save: [Change, Allocation[]?] }>()
const dialog = ref<HTMLDialogElement>()
const search = ref(props.line.claimId)
const reason = ref(props.line.reason ?? '')
const picked = ref<Charge[]>([])
const { data, loading, error, query } = useCharges()
watch(search, query, { flush: 'sync' })
onMounted(() => { dialog.value?.showModal(); if (props.mode === 'Match') query(search.value) })
onBeforeUnmount(() => query(''))
const preview = computed(() => allocation(props.line, picked.value))
const money = (value: string) => formatCents(parseCents(value))

function toggle(charge: Charge) {
  if (picked.value.some(item => item.id === charge.id)) picked.value = picked.value.filter(item => item.id !== charge.id)
  else picked.value = [...picked.value, charge]
}
function trap(event: KeyboardEvent) {
  if (event.key !== 'Tab') return
  const controls = dialog.value?.querySelectorAll<HTMLElement>('input:not(:disabled), textarea, button:not(:disabled)')
  if (!controls?.length) return
  const first = controls[0]
  const last = controls[controls.length - 1]
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
  if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
}
function submit() {
  if (props.mode === 'Match' && picked.value.length) {
    emit('save', { chargeIds: picked.value.map(item => item.id) }, preview.value)
  } else if (props.mode === 'Exclude' && reason.value.trim()) {
    emit('save', { state: 'Excluded', reason: reason.value.trim() })
  }
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="dialog-title" @cancel.prevent="emit('close')" @keydown="trap">
    <form @submit.prevent="submit">
      <h2 id="dialog-title">{{ mode }} {{ line.id }}</h2>
      <p>{{ line.claimId }} · Paid {{ money(line.paid) }}</p>
      <template v-if="mode === 'Match'">
        <label for="search">Claim ID or procedure code</label>
        <input id="search" v-model="search" type="search" autofocus>
        <p v-if="loading" role="status">Searching…</p>
        <p v-else-if="error" role="alert">{{ error }} <button type="button" @click="query(search)">Retry</button></p>
        <p v-else-if="search.trim() && !data.length">No charges found.</p>
        <fieldset v-if="data.length">
          <legend>Charges</legend>
          <label v-for="charge in data" :key="charge.id" class="charge">
            <input type="checkbox" :disabled="charge.claimId !== line.claimId"
              :checked="picked.some(item => item.id === charge.id)" @change="toggle(charge)">
            {{ charge.id }} · {{ charge.claimId }} · {{ charge.code }} · {{ money(charge.amount) }}
            <small v-if="charge.claimId !== line.claimId">Different claim</small>
          </label>
        </fieldset>
        <section v-if="preview.length" aria-label="Allocation preview">
          <h3>Allocation preview</h3>
          <div v-for="item in preview" :key="item.chargeId" class="charge">
            {{ item.chargeId }} · <strong>{{ money(item.amount) }}</strong>
            <button type="button" :aria-label="'Remove ' + item.chargeId"
              @click="picked = picked.filter(charge => charge.id !== item.chargeId)">Remove</button>
          </div>
        </section>
      </template>
      <template v-else>
        <label for="reason">Exclusion reason (required)</label>
        <textarea id="reason" v-model="reason" maxlength="200" rows="3" autofocus required />
      </template>
      <footer class="actions">
        <button type="button" @click="emit('close')">Cancel</button>
        <button class="primary" :disabled="mode === 'Match' ? !picked.length : !reason.trim()">
          {{ mode === 'Match' ? 'Save match' : 'Exclude line' }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
