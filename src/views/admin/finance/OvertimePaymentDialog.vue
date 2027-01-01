<script setup>
import { computed, onMounted, ref } from 'vue'
import { recordOvertimePayment } from '@/services/financeService'
import { todayEAT } from '@/utils/date'
import { formatInstantDate, formatPrice } from '@/utils/format'

const props = defineProps({
  row: { type: Object, required: true },
  month: { type: String, required: true },
})
const emit = defineEmits(['cancel', 'saved'])
const dialog = ref(null)
const id = crypto.randomUUID()
const today = todayEAT()
const paidOn = ref(today)
const amount = ref(props.row.due)
const saving = ref(false)
const error = ref('')
const monthOptions = { month: 'long', year: 'numeric' }
const remaining = computed(() => props.row.due - Number(amount.value))
const valid = computed(() => amount.value > 0 && remaining.value >= 0 &&
  paidOn.value >= props.month && paidOn.value <= today)

onMounted(() => dialog.value.showModal())

async function save() {
  if (saving.value || !valid.value) return
  saving.value = true
  error.value = ''
  try {
    await recordOvertimePayment({
      id, salaryId: props.row.expense.id, paidOn: paidOn.value, amount: amount.value, due: props.row.due,
    })
    emit('saved')
  } catch (e) {
    error.value = e.message || 'Could not record payment. Refresh and check the payment history.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="payment-title" class="m-auto rounded-2xl w-[calc(100%-2rem)] max-w-sm backdrop:bg-black/50"
    @cancel.prevent="!saving && $emit('cancel')">
    <form class="p-5 text-sm text-gray-700" @submit.prevent="save" @input="error = ''">
      <h3 id="payment-title" class="text-lg font-bold text-gray-900">Mark overtime as paid</h3>
      <p class="mt-1 mb-4">{{ row.name }} · {{ formatInstantDate(month, monthOptions) }}</p>
      <p class="flex justify-between rounded-xl bg-amber-50 text-amber-800 p-3 mb-4">
        Overtime due <strong>{{ formatPrice(row.due) }} KES</strong>
      </p>
      <label for="ot-amount" class="font-medium">Amount paid (KES)</label>
      <input id="ot-amount" v-model.number="amount" required type="number" inputmode="decimal" autofocus
        min="0.01" :max="row.due" step="0.01" :disabled="saving"
        class="w-full rounded-xl border-gray-300 text-lg font-bold py-3 mt-1 mb-3" />
      <label for="ot-date" class="font-medium">Payment date</label>
      <input id="ot-date" v-model="paidOn" required type="date" :min="month" :max="today" :disabled="saving"
        class="w-full rounded-xl border-gray-300 py-3 mt-1 mb-3" />
      <p v-if="valid" class="flex justify-between font-semibold mb-3" aria-live="polite">
        Remaining due <span>{{ formatPrice(remaining) }} KES</span>
      </p>
      <p v-else class="mb-3 text-red-600" role="alert">
        {{ amount <= 0 || remaining < 0 ? 'Enter a positive amount up to the balance due.' : 'Choose a date from the month worked through today.' }}
      </p>
      <p class="text-gray-500 text-xs leading-relaxed">
        <template v-if="paidOn">This expense goes into {{ formatInstantDate(paidOn, monthOptions) }}.</template>
        Only record money already paid. This action doesn’t send money.
      </p>
      <p v-if="error" class="mt-3 text-red-600" role="alert">{{ error }}</p>
      <div class="flex gap-3 mt-5 font-semibold">
        <button type="button" :disabled="saving" class="flex-1 min-h-[48px] bg-gray-100 rounded-xl" @click="$emit('cancel')">Cancel</button>
        <button type="submit" :disabled="saving || !valid" class="flex-[2] min-h-[48px] bg-purple text-white rounded-xl disabled:opacity-50">
          {{ saving ? 'Saving…' : 'Record payment' }}
        </button>
      </div>
    </form>
  </dialog>
</template>
