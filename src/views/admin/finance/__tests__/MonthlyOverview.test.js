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
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { month } }), useRouter: () => ({}) }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/services/financeService', () => ({
  listMonthlyExpenses: vi.fn(), listAdditionalIncome: async () => [],
  getMonthlyVRRevenue: async () => 50000, getCumulativeFinanceThroughMonth: async () => null,
  getMonthStatus: vi.fn(), reopenMonth: vi.fn(), updateExpense: vi.fn(),
  recalculateSalaries: vi.fn(), closeMonth: vi.fn(),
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
  let closed = true
  const salary = { id: 's1', type: 'salary', description: 'Amina - Salary (5h 0m OT = +2,000 KES)', amount: 22000 }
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
  it('keeps the paid amount through close confirmation, closing and reopening', async () => {
    await click('22,000 KES')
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
    expect(document.body.textContent).toContain('Amina - Salary (amount paid)')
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
