// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, ref } from 'vue'
import MonthlyOverview from '../MonthlyOverview.vue'
import * as finance from '@/services/financeService'

const month = '2026-10-01'
const confirm = vi.fn()
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm }) }))
vi.mock('@/composables/useAuth', () => ({
  useAuth: () => ({ user: ref({ id: 'admin' }), isAdmin: ref(true) }),
}))
vi.mock('@/utils/date', async (importOriginal) => ({
  ...await importOriginal(), todayEAT: () => '2027-01-15',
}))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { month } }), useRouter: () => ({}) }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/services/financeService', () => ({
  getMonthlyOvertime: vi.fn(), listMonthlyExpenses: vi.fn(), listAdditionalIncome: async () => [],
  getMonthlyVRRevenue: async () => 50000, getCumulativeFinanceThroughMonth: async () => null,
  getMonthStatus: vi.fn(), reopenMonth: vi.fn(), updateExpense: vi.fn(),
  recalculateSalaries: vi.fn(), closeMonth: vi.fn(), recordOvertimePayment: vi.fn(), deleteExpense: vi.fn(),
}))

let app
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
async function click(label) {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label)
  expect(button, label).toBeTruthy()
  button.click()
  await flush()
}

beforeEach(async () => {
  vi.clearAllMocks()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  let closed = true
  const salary = {
    id: 's1', type: 'salary', profile_id: 'a', profiles: { full_name: 'Amina', salary: 20000 },
    description: 'Amina - Salary (5h 0m OT = +2,000 KES)', amount: 22000,
  }
  finance.getMonthlyOvertime.mockResolvedValue({
    attendance: [{ employee_id: 'a', overtime_hours: '5.0000' }], hourlyRate: 400, payments: [],
  })
  confirm.mockResolvedValue(true)
  finance.getMonthStatus.mockImplementation(async () => ({ month, is_closed: closed }))
  finance.reopenMonth.mockImplementation(async () => { closed = false })
  finance.closeMonth.mockImplementation(async () => { closed = true })
  finance.listMonthlyExpenses.mockImplementation(async () => [
    { ...salary }, { type: 'recurring', id: 'rent', description: 'Rent', amount: 5000 },
  ])
  finance.updateExpense.mockImplementation(async (id, changes) => {
    Object.assign(salary, changes)
    return { ...salary }
  })
  finance.recalculateSalaries.mockImplementation(async () => {
    salary.amount = 23000
    return { updated: 1, added: 0 }
  })
  app = createApp(MonthlyOverview)
  app.mount(document.body.appendChild(document.createElement('div')))
  await flush()
  await click('Reopen Month')
})

afterEach(() => {
  app.unmount()
  document.body.replaceChildren()
})

describe('monthly salary amounts', () => {
  async function closeWithBalance() {
    await click('Edit pay')
    const input = document.querySelector('#edit-amount')
    input.value = '20500'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    await click('Save')
    await click('Close Month')
    await click('Confirm Close')
    vi.clearAllMocks()
    await click('Mark overtime as paid')
  }

  it('settles a closed month in two later payments and preserves the original expense', async () => {
    await closeWithBalance()
    const payments = []
    finance.recordOvertimePayment.mockImplementation(async ({ id, salaryId, amount, paidOn }) => {
      payments.push({ id, salary_expense_id: salaryId, amount, paid_on: paidOn })
      finance.getMonthlyOvertime.mockResolvedValue({
        hourlyRate: 400, attendance: [{ employee_id: 'a', overtime_hours: 5 }], payments,
      })
    })
    const amount = document.querySelector('#ot-amount')
    expect(amount.value).toBe('1500')
    expect(document.querySelector('#ot-date').value).toBe('2027-01-15')
    expect(document.querySelector('dialog').textContent).toContain('January 2027')
    amount.value = '500.25'
    amount.dispatchEvent(new Event('input'))
    await nextTick()
    expect(document.querySelector('dialog').textContent).toContain('999.75 KES')
    await click('Record payment')
    expect(finance.recordOvertimePayment).toHaveBeenCalledWith({
      id: expect.any(String), salaryId: 's1', amount: 500.25, paidOn: '2027-01-15', due: 1500,
    })
    expect(document.querySelector('.balance').textContent).toContain('999.75 KES')
    expect(document.querySelector('.card .history').textContent).toContain('15 Jan 2027')
    expect(document.querySelector('.card').textContent).toContain('21,000.25 KES')
    await click('Mark overtime as paid')
    await click('Record payment')
    expect(document.querySelector('.balance').textContent).toContain('0 KES')
    expect(document.querySelector('.record')).toBeNull()
    expect(document.body.textContent).toContain('25,500')
    expect(finance.reopenMonth).not.toHaveBeenCalled()
    expect(finance.updateExpense).not.toHaveBeenCalled()
    expect(finance.closeMonth).not.toHaveBeenCalled()
    await click('Reopen Month')
    await click('Edit pay')
    expect(document.querySelector('#edit-amount').value).toBe('20500')
    expect(document.querySelector('#edit-overtime').value).toBe('500')
    expect(document.querySelector('#edit-overtime').max).toBe('500.00')
  })

  it('blocks invalid payments and shows a closed payment month error without changing the balance', async () => {
    await closeWithBalance()
    const amount = document.querySelector('#ot-amount')
    for (const value of ['0', '1501', '20.125']) {
      amount.value = value
      amount.dispatchEvent(new Event('input'))
      await nextTick()
      await click('Record payment')
    }
    expect(finance.recordOvertimePayment).not.toHaveBeenCalled()
    amount.value = '250'
    amount.dispatchEvent(new Event('input'))
    const date = document.querySelector('#ot-date')
    date.value = '2026-10-15'
    date.dispatchEvent(new Event('input'))
    await nextTick()
    finance.recordOvertimePayment.mockRejectedValueOnce(new Error('The payment month is closed.'))
    await click('Record payment')
    expect(document.querySelector('dialog').textContent).toContain('The payment month is closed.')
    expect(document.querySelector('.balance').textContent).toContain('1,500 KES')
    expect(finance.reopenMonth).not.toHaveBeenCalled()
  })

  it('removes a mistaken same-month payment and restores the balance only after confirmation', async () => {
    const payment = {
      id: 'ot1', salary_expense_id: 's1', type: 'overtime', amount: 500,
      description: 'Amina - Overtime for October 2026', paid_on: '2026-10-30',
    }
    const payments = [payment]
    finance.listMonthlyExpenses.mockImplementation(async () => [
      { id: 's1', profile_id: 'a', type: 'salary', profiles: { full_name: 'Amina', salary: 20000 }, amount: 20000 },
      ...payments,
    ])
    finance.getMonthlyOvertime.mockImplementation(async () => ({
      hourlyRate: 400, attendance: [{ employee_id: 'a', overtime_hours: 5 }], payments: [...payments],
    }))
    finance.deleteExpense.mockImplementationOnce(async () => { payments.pop() })
    await click('Close Month')
    await click('Cancel')
    expect(document.querySelector('.balance').textContent).toContain('1,500 KES')
    expect(document.body.textContent).toContain('Paid 30 Oct 2026')
    confirm.mockResolvedValueOnce(false)
    await click('Remove')
    expect(finance.deleteExpense).not.toHaveBeenCalled()
    await click('Remove')
    expect(finance.deleteExpense).toHaveBeenCalledWith('ot1')
    expect(document.querySelector('.balance').textContent).toContain('2,000 KES')
    expect(document.body.textContent).not.toContain('Paid 30 Oct 2026')
    await click('Close Month')
    await click('Confirm Close')
    expect(finance.closeMonth).toHaveBeenCalledWith(month, 'admin', 50000, 20000)
  })

  it('keeps the paid amount through close confirmation, closing and reopening', async () => {
    await click('Edit pay')
    const input = document.querySelector('#edit-amount')
    input.value = '20500'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    await click('Save')
    expect(finance.updateExpense).toHaveBeenCalledWith('s1', {
      amount: 20500, description: 'Amina - Salary (amount paid)',
    })

    await click('Close Month')
    expect(finance.recalculateSalaries).not.toHaveBeenCalled()
    await click('Confirm Close')
    expect(finance.closeMonth).toHaveBeenCalledWith(month, 'admin', 50000, 25500)
    await click('Reopen Month')
    expect(document.body.textContent).toContain('20,500 KES')
    expect(document.querySelector('.balance').textContent).toContain('1,500 KES')
    expect(document.querySelector('.card').textContent).toContain('5h 0m')
    expect(document.querySelector('.card').textContent).toContain('2,000 KES')
  })

  it('updates the total from overtime paid without changing the recorded hours', async () => {
    document.querySelector('.quick-edit').click()
    await nextTick()
    const overtime = document.querySelector('#edit-overtime')
    overtime.value = '1250'
    overtime.dispatchEvent(new Event('input'))
    await nextTick()
    expect(Number(document.querySelector('#edit-amount').value)).toBe(21250)
    expect(document.querySelector('form').textContent).toContain('750 KES')
    await click('Save')
    expect(finance.updateExpense).toHaveBeenCalledWith('s1', expect.objectContaining({ amount: 21250 }))
    expect(document.querySelector('.balance').textContent).toContain('750 KES')
    expect(document.querySelector('.card').textContent).toContain('5h 0m')
  })

  it('rejects an overtime payment above the amount earned without raising the total', async () => {
    await click('Edit pay')
    const overtime = document.querySelector('#edit-overtime')
    overtime.value = '2500'
    overtime.dispatchEvent(new Event('input'))
    await nextTick()
    expect(overtime.value).toBe('2500')
    expect(overtime.validity.rangeOverflow).toBe(true)
    expect(Number(document.querySelector('#edit-amount').value)).toBe(22000)
    await click('Save')
    expect(finance.updateExpense).not.toHaveBeenCalled()
  })

  it('uses the compact list for five salary rows and preserves totals when filtering', async () => {
    const employees = Array.from({ length: 5 }, (_, i) => ({
      type: 'salary', id: 'salary' + i, profile_id: String(i), amount: i === 1 ? 20800 : 20000,
      profiles: { full_name: 'Staff ' + i, salary: 20000 },
    }))
    finance.listMonthlyExpenses.mockResolvedValue(employees)
    finance.getMonthlyOvertime.mockResolvedValue({
      hourlyRate: 400,
      attendance: [
        { employee_id: '0', overtime_hours: '3.2500' }, { employee_id: '1', overtime_hours: '2.0000' },
      ],
    })
    await click('Close Month')
    await click('Confirm Close')
    expect(document.querySelector('.card')).toBeNull()
    expect(document.querySelectorAll('details')).toHaveLength(5)
    expect(document.querySelector('.settled .status').textContent).toBe('Paid')
    expect(document.querySelector('.neutral .status').textContent).toBe('—')
    expect(document.querySelector('.salaries').textContent).not.toContain('Edit pay')
    await click('Overtime due 1')
    expect(document.querySelectorAll('details')).toHaveLength(1)
    expect(document.querySelector('summary').textContent).toContain('Staff 0')
    document.querySelector('summary').click()
    expect(document.querySelector('details').open).toBe(true)
    expect(document.querySelector('.balance').textContent).toContain('1,300 KES')
    await click('All employees 5')
    expect(document.querySelectorAll('details')).toHaveLength(5)
    await click('Reopen Month')
    expect(document.querySelector('.salaries').textContent).toContain('Edit pay')
    finance.listMonthlyExpenses.mockResolvedValue(employees.slice(0, 4))
    await click('Close Month')
    expect(document.querySelectorAll('.card')).toHaveLength(4)
  })

  it('shows balances without offering separate payments before migration 020', async () => {
    finance.getMonthlyOvertime.mockResolvedValue({
      attendance: [{ employee_id: 'a', overtime_hours: 6 }], hourlyRate: 400, payments: null,
    })
    await click('Close Month')
    await click('Cancel')
    expect(document.querySelector('.balance').textContent).toContain('400 KES')
    expect(document.querySelector('.record')).toBeNull()
    await click('Edit pay')
    expect(document.querySelector('#edit-amount').value).toBe('22000')
  })

  it('keeps saved amounts visible when attendance cannot be loaded', async () => {
    finance.getMonthlyOvertime.mockRejectedValue(new Error('Offline'))
    await click('Close Month')
    expect(document.querySelector('.salaries').textContent).toContain('Overtime is unavailable')
    expect(document.querySelector('.balance')).toBeNull()
    expect(document.querySelector('.card').textContent).toContain('22,000 KES')
  })

  it('leaves salaries alone when cancelling close or declining a recalculation', async () => {
    await click('Close Month')
    await click('Cancel')
    confirm.mockResolvedValueOnce(false)
    await click('Recalculate salaries')
    expect(finance.recalculateSalaries).not.toHaveBeenCalled()
    expect(finance.closeMonth).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('22,000 KES')
  })

  it('can still use the latest overtime when explicitly requested', async () => {
    await click('Recalculate salaries')
    expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringMatching(/replace/i) }))
    expect(finance.recalculateSalaries).toHaveBeenCalledWith(month)
    await click('Close Month')
    await click('Confirm Close')
    expect(finance.closeMonth).toHaveBeenCalledWith(month, 'admin', 50000, 28000)
  })

  it('does not offer to close on stale totals when reloading expenses fails', async () => {
    finance.listMonthlyExpenses.mockRejectedValueOnce(new Error('Offline'))
    await click('Close Month')
    expect(document.body.textContent).not.toContain('Confirm Close')
    expect(finance.closeMonth).not.toHaveBeenCalled()
  })
})
