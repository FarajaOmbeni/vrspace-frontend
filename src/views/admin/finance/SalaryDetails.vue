<script setup>
import { formatHours, formatPrice, formatInstantDate } from '@/utils/format'

defineProps({ row: { type: Object, required: true } })
</script>

<template>
  <dl class="breakdown">
    <template v-if="row.due != null">
      <div><dt>Base salary</dt><dd>{{ formatPrice(row.base) }} KES</dd></div>
      <div><dt>Overtime earned <span>{{ formatHours(row.hours) }}</span></dt><dd>{{ formatPrice(row.earned) }} KES</dd></div>
      <div class="subtotal"><dt>Total earned</dt><dd>{{ formatPrice(row.totalEarned) }} KES</dd></div>
      <div><dt>Overtime paid</dt><dd>{{ formatPrice(row.paid) }} KES</dd></div>
    </template>
    <div><dt>Total paid</dt><dd>{{ formatPrice(row.totalPaid) }} KES</dd></div>
    <div v-if="row.due != null" class="due"><dt>Overtime due</dt><dd>{{ formatPrice(row.due) }} KES</dd></div>
  </dl>
  <div v-if="row.payments?.length" class="history">
    <p v-if="row.includedPaid">With salary <strong>{{ formatPrice(row.includedPaid) }} KES</strong></p>
    <p v-for="payment in row.payments" :key="payment.id">
      OT paid {{ formatInstantDate(payment.paid_on) }} <strong>{{ formatPrice(payment.amount) }} KES</strong>
    </p>
  </div>
</template>

<style scoped>
.history { border-top: 1px solid #edeaf2; padding: 10px 20px; font-size: 12px; color: #505e74; }
.history p { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; }
.breakdown { flex: 1; padding: 12px 20px; font-size: 13px; }
.breakdown > div { display: flex; justify-content: space-between; gap: 6px; align-items: center; padding: 6px 0; }
dt { color: #505e74; font-weight: 500; }
dd { font-weight: 600; white-space: nowrap; }
dt span { color: #704c94; background: #f3eff8; border-radius: 6px; padding: 3px 6px; font-size: 12px; font-weight: 650; white-space: nowrap; }
.breakdown .subtotal { border-top: 1px dashed #dcdfe9; margin-top: 6px; padding-top: 12px; }
.subtotal dt { color: #171d2a; font-weight: 650; }
.breakdown .due { margin: 10px -20px -12px; padding: 15px 20px; background: var(--tint); color: var(--due); }
.due dt { color: inherit; font-weight: 650; }
.due dd { font-weight: 700; font-size: 17px; }
@container (min-width: 840px) {
  .expanded .breakdown { display: flex; flex-wrap: wrap; gap: 22px; padding: 16px 20px; }
  .expanded .breakdown > div { display: block; border: none; margin: 0; padding: 0; background: none; }
  .expanded dt { font-size: 12px; margin-bottom: 5px; }
  .expanded dd { font-size: 13px; }
  .expanded dt span { display: none; }
}
</style>
