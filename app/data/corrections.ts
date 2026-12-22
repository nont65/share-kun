import { db } from './database'
import { conflict, ledger, paymentStores, type Ledger, type Snapshot } from './payments'
import { dueDate, requireValid, split, type Participant } from '../domain/billing'

export function hasReceipts(data: Ledger, bill: Snapshot) {
  const ids = new Set(bill.items.map((i) => i.id))
  return data.receipts.some((r) => r.allocations.some((a) => ids.has(a.billingItemId)))
}

interface Correction {
  feeSatang: number
  day: number
  people: Participant[]
  customShares?: Record<string, number>
}

export function previewCorrection(data: Ledger, id: string, change: Correction) {
  const before = data.bills.find((p) => p.id === id)
  requireValid(before, conflict)
  requireValid(
    !hasReceipts(data, before) && !before.items.some((i) => i.activePaymentId),
    'รอบนี้เคยมีการรับเงินแล้ว จึงแก้ไขไม่ได้'
  )
  const { feeSatang, day, people, customShares } = change
  const date = dueDate(before.month, day)
  requireValid(Number(date.slice(-2)) === day, 'วันครบกำหนดต้องอยู่ในเดือนที่แก้ไข')
  const shares = split(feeSatang, people, customShares)
  const items = people.map(({ memberId, isOwner }, i) => {
    const member = data.members.find((m) => m.id === memberId)
    requireValid(member, 'ไม่พบสมาชิก กรุณาตรวจสอบใหม่')
    const old = before.items.find((item) => item.memberId === memberId)
    return {
      memberId,
      isOwner,
      memberNameSnapshot: old?.memberNameSnapshot ?? member.displayName,
      shareSatang: shares[i]!
    }
  })
  const splitMode: Snapshot['splitMode'] = customShares ? 'custom' : 'equal'
  return { before, after: { feeSatang, dueDate: date, splitMode, items } }
}

export function correctPeriod(change: Correction, preview: ReturnType<typeof previewCorrection>) {
  return db.transaction('rw', paymentStores, async () => {
    const checked = previewCorrection(await ledger(), preview.before.id, change)
    requireValid(JSON.stringify(checked) === JSON.stringify(preview), conflict)
    const { before, after } = checked
    const { items, ...fields } = after
    await db.billingPeriods.update(before.id, { ...fields, correctedAt: new Date().toISOString() })
    await db.billingItems.bulkDelete(before.items.map((i) => i.id))
    await db.billingItems.bulkAdd(items.map((i) => ({ ...i, id: crypto.randomUUID(), periodId: before.id })))
  })
}
