<script setup>
import SalaryDetails from './SalaryDetails.vue'
import { computed, ref } from 'vue'
import { formatHours, formatPrice } from '@/utils/format'

const props = defineProps({
  rows: { type: Array, required: true },
  hourlyRate: Number,
  editable: Boolean,
  canRecord: Boolean,
})
defineEmits(['edit', 'recalculate', 'record'])

const largeTeam = computed(() => props.rows.length >= 5)
const dueOnly = ref(false)
const outstanding = computed(() => props.rows.filter((row) => row.due > 0))
const visibleRows = computed(() => largeTeam.value && dueOnly.value ? outstanding.value : props.rows)
const incomplete = computed(() => props.rows.some((row) => row.due == null))
const totals = computed(() => {
  const result = { base: 0, hours: 0, earned: 0, paid: 0, totalPaid: 0, due: 0 }
  for (const row of props.rows) {
    for (const key of Object.keys(result)) result[key] += row[key] ?? 0
  }
  return result
})

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase()
}
</script>

<template>
  <section class="salaries mb-5" :class="{ large: largeTeam }" aria-label="Salaries">
    <div class="flex items-center justify-between px-1 mb-2">
      <h3 class="text-xs font-semibold text-gray-500 uppercase tracking-wider">
        Salaries <span class="text-purple-700 bg-purple-100 rounded-md px-1.5 py-0.5">{{ rows.length }}</span>
      </h3>
      <button v-if="editable" class="action py-2" @click="$emit('recalculate')">
        <svg viewBox="0 0 24 24"><path d="M20 4v6h-6M4 20v-6h6M20 10a8.5 8.5 0 0 0-15.5-3M4 14a8.5 8.5 0 0 0 15.5 3"/></svg>
        Recalculate salaries
      </button>
    </div>

    <template v-if="rows.length">
      <div v-if="hourlyRate" class="balance">
        <div>
          {{ incomplete ? 'Known overtime due' : 'Total overtime due' }}
          <span>{{ formatHours(totals.hours) }} overtime · {{ outstanding.length }} with a balance</span>
        </div>
        <strong>{{ formatPrice(totals.due) }} KES</strong>
      </div>

      <div v-if="largeTeam && hourlyRate" class="filters">
        <div class="flex rounded-xl bg-gray-100 p-1 gap-1">
          <button :aria-pressed="!dueOnly" @click="dueOnly = false">All employees {{ rows.length }}</button>
          <button :aria-pressed="dueOnly" @click="dueOnly = true">Overtime due {{ outstanding.length }}</button>
        </div>
        <span class="desktop">Amounts in KES</span>
      </div>
      <p v-if="incomplete" class="text-sm text-amber-800 bg-amber-50 p-3 rounded-xl mb-3">
        {{ hourlyRate ? 'Salary entries without a linked salary are excluded from overtime totals.' : 'Overtime is unavailable. Showing saved salary amounts only.' }}
      </p>

      <div class="entries">
        <div v-if="visibleRows.length" class="columns headings">
          <span>Employee<span class="mobile"> &amp; overtime</span></span>
          <span class="desktop">Base salary</span>
          <span class="desktop">OT hours</span>
          <span class="desktop">OT earned</span>
          <span class="desktop">OT paid</span>
          <span class="desktop">Total paid</span>
          <span v-if="hourlyRate"><span class="desktop">OT</span><span class="mobile">Overtime</span> due</span>
          <span v-else>Balance</span>
        </div>

        <article v-for="row in visibleRows" :key="row.expense.id" :class="{ settled: row.earned && !row.due, neutral: !row.earned }">
          <button
            v-if="!largeTeam && editable && !row.due && !row.separatePaid"
            class="columns mobile quick-edit"
            :aria-label="'Edit pay for ' + row.name"
            @click="$emit('edit', row)"
          >
            <span class="identity">
              <span>
                <strong>{{ row.name }}</strong>
                <svg viewBox="0 0 24 24"><path d="m15 5 4 4m-16 12 5-1L21 7a2.83 2.83 0 0 0-4-4L4 16z"/></svg>
                <small v-if="row.due != null">{{ formatHours(row.hours) }} · {{ formatPrice(row.earned) }} KES earned</small>
                <small v-else>{{ formatPrice(row.totalPaid) }} KES saved</small>
              </span>
            </span>
            <span class="status">{{ row.due > 0 ? formatPrice(row.due) + ' KES' : row.earned ? 'Paid' : '—' }}</span>
          </button>
          <details v-else>
            <summary class="columns">
              <span class="identity">
                <svg class="arrow" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
                <span class="avatar desktop">{{ initials(row.name) }}</span>
                <span class="min-w-0">
                  <strong>{{ row.name }}</strong>
                  <small v-if="row.due != null" class="mobile">{{ formatHours(row.hours) }} · {{ formatPrice(row.earned) }} KES earned</small>
                  <small v-else class="mobile">{{ formatPrice(row.totalPaid) }} KES saved</small>
                </span>
              </span>
              <span class="desktop">{{ formatPrice(row.base) }}</span>
              <span class="desktop hours">{{ row.hours == null ? '—' : formatHours(row.hours) }}</span>
              <span class="desktop">{{ formatPrice(row.earned) }}</span>
              <span class="desktop">{{ formatPrice(row.paid) }}</span>
              <span class="desktop">{{ formatPrice(row.totalPaid) }}</span>
              <span class="status">
                <template v-if="row.due > 0">{{ formatPrice(row.due) }}<span class="mobile"> KES</span></template>
                <template v-else>{{ row.earned ? 'Paid' : '—' }}</template>
              </span>
            </summary>
            <div class="expanded">
              <SalaryDetails :row="row" />
              <div v-if="editable || (canRecord && row.due > 0)" class="actions">
                <button v-if="canRecord && row.due > 0" class="record" @click="$emit('record', row)">Mark overtime as paid</button>
                <button v-if="editable" class="action" :aria-label="'Edit pay for ' + row.name" @click="$emit('edit', row)">Edit pay</button>
              </div>
            </div>
          </details>

          <div v-if="!largeTeam" class="card">
            <div class="person">
              <span class="avatar">{{ initials(row.name) }}</span>
              <strong>{{ row.name }}</strong>
              <button v-if="editable" class="action ml-auto" :aria-label="'Edit pay for ' + row.name" @click="$emit('edit', row)">
                <svg viewBox="0 0 24 24"><path d="m15 5 4 4m-16 12 5-1L21 7a2.83 2.83 0 0 0-4-4L4 16z"/></svg>
                Edit pay
              </button>
            </div>
            <SalaryDetails :row="row" />
            <div v-if="canRecord && row.due > 0" class="actions">
              <button class="record" @click="$emit('record', row)">Mark overtime as paid</button>
            </div>
          </div>
        </article>

        <p v-if="!visibleRows.length" class="p-5 text-center text-sm text-gray-500">No outstanding overtime to show.</p>
        <div v-if="largeTeam && !dueOnly && !incomplete" class="columns footer desktop">
          <span>Total</span><span>{{ formatPrice(totals.base) }}</span><span>{{ formatHours(totals.hours) }}</span>
          <span>{{ formatPrice(totals.earned) }}</span><span>{{ formatPrice(totals.paid) }}</span>
          <span>{{ formatPrice(totals.totalPaid) }}</span><span>{{ formatPrice(totals.due) }}</span>
        </div>
      </div>
      <p v-if="hourlyRate" class="note">
        Estimated from completed shifts at the current rate of {{ formatPrice(hourlyRate) }} KES/hour. Salary payments cover current base salary first. Total paid includes separate overtime payments, even in later months.
      </p>
    </template>
  </section>
</template>

<style scoped>
.salaries {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  color: #111827;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  --due: #a4480b;
  --tint: #fff5e8;
}
.settled { --due: #187456; --tint: #effaf4; }
.neutral { --due: #586376; --tint: #f4f6f9; }
svg { width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 1.85; stroke-linecap: round; stroke-linejoin: round; flex: none; }
.action, .identity, .person, .balance, .filters { display: flex; align-items: center; gap: 8px; }
.action { color: #704c94; font-weight: 600; white-space: nowrap; }
.action:hover { text-decoration: underline; }
.balance { order: 1; justify-content: space-between; background: #000133; color: white; margin-top: 14px; padding: 15px 18px; border-radius: 14px; font-weight: 600; }
.large .balance { order: 0; margin: 0 0 12px; }
.balance span { font-size: 12px; margin-left: 12px; border-left: 1px solid #ffffff60; padding-left: 12px; color: #ded6f4; font-weight: 500; }
.balance strong { font-size: 18px; white-space: nowrap; }
.filters { justify-content: space-between; margin-bottom: 12px; font-size: 12px; color: #586376; }
.filters button { padding: 8px 12px; font-weight: 600; border-radius: 9px; }
.filters button[aria-pressed=true] { background: white; color: #604080; box-shadow: 0 1px 4px #1e143916; }
.entries, .card { background: white; border-radius: 16px; border: 1px solid #e4e7ee; box-shadow: 0 2px 10px #14104008; overflow: hidden; }
.columns { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: center; gap: 6px; padding: 14px; text-align: right; }
.columns > :first-child { text-align: left; }
.headings, .footer { font-weight: 600; color: #536074; font-size: 12px; }
.footer { background: #f5f3fa; color: #171938; font-size: 13px; }
article, .footer { border-top: 1px solid #ebedf2; }
summary { cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary:hover, details[open], .expanded { background: #faf9fd; }
summary:focus-visible { outline-offset: -3px; }
.identity strong, .person strong { overflow-wrap: anywhere; font-size: 14px; font-weight: 650; }
.identity small { display: block; font-size: 11.5px; margin-top: 4px; color: #586376; }
.quick-edit { width: 100%; }
.quick-edit svg { display: inline; width: 14px; margin-left: 6px; color: #704c94; }
.arrow { color: #68738a; width: 14px; }
details[open] .arrow { transform: rotate(90deg); }
.avatar { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: #efe9fa; color: #714193; flex: none; font-weight: 650; }
article:nth-of-type(even) .avatar { background: #e5effa; color: #325f92; }
.person { padding: 15px 0; margin: 0 20px; border-bottom: 1px solid #e6e8ef; gap: 10px; }
.person strong { font-size: 16px; }
.hours { color: #704c94; font-weight: 600; }
.status { justify-self: end; padding: 5px 8px; font-weight: 700; color: var(--due); background: var(--tint); border-radius: 7px; white-space: nowrap; }
.actions { display: flex; align-items: center; gap: 16px; padding: 12px 20px; flex-wrap: wrap; }
.record { flex: 1; font-weight: 600; color: #63358b; border: 1px solid #d9c7eb; background: #faf7ff; padding: 11px 12px; border-radius: 10px; }
.record:hover { background: #f1e8ff; }
.note { order: 2; margin: 12px 3px 0; font-size: 12px; line-height: 1.6; color: #586376; }
.card { display: none; }
@container (width < 840px) {
  .desktop, .balance span { display: none; }
  .filters > div { width: 100%; }
  .filters button { flex: 1; padding-inline: 3px; }
  .balance { padding-inline: 14px; }
  .balance strong { font-size: 16px; }
  .action { font-size: 12px; }
}
@container (min-width: 840px) {
  .mobile, .identity .mobile { display: none; }
  .salaries:not(.large) .entries { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; background: transparent; border: 0; box-shadow: none; overflow: visible; }
  .salaries:not(.large) :is(.headings, details) { display: none; }
  .salaries:not(.large) article { border: none; }
  .card { display: block; }
  .columns { grid-template-columns: minmax(0,2.3fr) repeat(6, minmax(0,1fr)); padding: 12px 16px; }
  .columns > span:not(:first-child) { overflow-wrap: anywhere; }
  .identity .avatar { width: 30px; height: 30px; font-size: 11px; }
  .identity strong { font-size: 13px; }
  .expanded { display: flex; align-items: center; flex-wrap: wrap; }
  .expanded .history { order: 1; flex-basis: 100%; }
  .actions { padding: 12px 16px; }
}
</style>
