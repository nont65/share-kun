import { z } from 'zod'
import { db, type Records } from './database'
import { active, catalog, materialize, plannedBill, stores } from './subscriptions'
import { checkMonth, requireValid, shift, todayBangkok, total } from '../domain/billing'

export type Item = Records['billingItems']
export type Receipt = Records['payments']
export type Snapshot = Records['billingPeriods'] & { items: Item[] }
export const paymentStores = [...stores, db.payments]
export const conflict = 'ข้อมูลเปลี่ยนไป กรุณาตรวจสอบและยืนยันใหม่'

export function ledger() {
  return db.transaction('r', paymentStores, async () => {
    const data = await catalog()
    const byPeriod = new Map<string, Item[]>()
    for (const item of await db.billingItems.toArray()) {
      if (!byPeriod.has(item.periodId)) byPeriod.set(item.periodId, [])
      byPeriod.get(item.periodId)!.push(item)
    }
    return {
      ...data,
      bills: data.periods.map((p) => ({ ...p, items: byPeriod.get(p.id) ?? [] })),
      receipts: await db.payments.toArray()
    }
  })
}

export type Ledger = Awaited<ReturnType<typeof ledger>>

export function billAt(
  data: Ledger,
  id: string,
  month: string
): Snapshot | ReturnType<typeof plannedBill> | undefined {
  const service = data.services.find((s) => s.id === id)
  if (!service || !active(service, month)) return
  return (
    data.bills.find((p) => p.subscriptionId === id && p.month === month) ?? plannedBill(data, service, month)
  )
}

export function paymentOptions(data: Ledger, id: string, memberId: string, today = todayBangkok()) {
  const service = data.services.find((s) => s.id === id)
  requireValid(service, 'ไม่พบรายการ')
  const limit = shift(today.slice(0, 7), 12)
  const options = []
  const saved = new Map(data.bills.filter((b) => b.subscriptionId === id).map((b) => [b.month, b]))
  for (let month = service.startMonth; month <= limit && active(service, month); month = shift(month, 1)) {
    const bill = saved.get(month) ?? plannedBill(data, service, month)
    const item = bill.items.find((i) => i.memberId === memberId)
    if (!item || item.isOwner || item.shareSatang <= 0 || ('activePaymentId' in item && item.activePaymentId))
      continue
    options.push({
      month,
      amount: item.shareSatang,
      generated: saved.has(month),
      preview: JSON.stringify([memberId, bill])
    })
  }
  return options
}

type Option = ReturnType<typeof paymentOptions>[number]

export function recordPayment(
  subscriptionId: string,
  memberId: string,
  selected: Option[],
  receivedDate: string,
  note = ''
) {
  return db.transaction('rw', paymentStores, async () => {
    const data = await ledger()
    const today = todayBangkok()
    requireValid(
      z.iso.date().safeParse(receivedDate).success && receivedDate <= today,
      'วันที่รับเงินต้องถูกต้องและไม่เกินวันนี้'
    )
    requireValid(
      selected.length && new Set(selected.map((s) => s.month)).size === selected.length,
      'เลือกเดือนที่ต้องการรับเงินโดยไม่ซ้ำกัน'
    )
    const choices = paymentOptions(data, subscriptionId, memberId, today)
    const id = crypto.randomUUID()
    const allocations: Receipt['allocations'] = []
    for (const selection of selected) {
      const choice = choices.find((c) => c.month === selection.month)
      requireValid(
        choice && choice.preview === selection.preview && choice.amount === selection.amount,
        conflict
      )
      const bill = billAt(data, subscriptionId, choice.month)!
      let items: Item[]
      if ('id' in bill) items = bill.items
      else {
        const created = materialize(bill)
        await db.billingPeriods.add(created.period)
        await db.billingItems.bulkAdd(created.items)
        items = created.items
      }
      const item = items.find((i) => i.memberId === memberId)!
      requireValid(!item.activePaymentId && !item.isOwner && item.shareSatang === choice.amount, conflict)
      allocations.push({ billingItemId: item.id, amountSatang: choice.amount })
      await db.billingItems.update(item.id, { activePaymentId: id })
    }
    return db.payments.add({
      id,
      subscriptionId,
      memberId,
      receivedDate,
      allocations,
      totalSatang: total(allocations.map((a) => a.amountSatang)),
      note: note.trim() || undefined,
      createdAt: new Date().toISOString()
    })
  })
}

export function reversePayment(preview: Receipt, reason = '') {
  return db.transaction('rw', db.billingItems, db.payments, async () => {
    const receipt = await db.payments.get(preview.id)
    requireValid(
      receipt && !receipt.reversedAt && JSON.stringify(receipt) === JSON.stringify(preview),
      conflict
    )
    for (const allocation of receipt.allocations) {
      const item = await db.billingItems.get(allocation.billingItemId)
      requireValid(
        item && item.activePaymentId === receipt.id && item.shareSatang === allocation.amountSatang,
        conflict
      )
      await db.billingItems.update(item.id, { activePaymentId: undefined })
    }
    await db.payments.update(receipt.id, {
      reversedAt: new Date().toISOString(),
      reversalReason: reason.trim() || undefined
    })
  })
}

export function receiptMonths(data: Ledger, receipt: Receipt) {
  return receipt.allocations.map((a) => {
    const bill = data.bills.find((b) => b.items.some((i) => i.id === a.billingItemId))
    requireValid(bill, 'ไม่พบรอบบิลที่อ้างอิง')
    return { month: bill.month, amount: a.amountSatang }
  })
}

export function summary(data: Ledger, month: string, subscriptionId?: string) {
  checkMonth(month)
  const eligible = data.bills.filter((b) => !subscriptionId || b.subscriptionId === subscriptionId)
  const bills = eligible.filter((b) => b.month === month)
  const items = bills.flatMap((b) => b.items)
  const collectible = items.filter((i) => !i.isOwner && i.shareSatang > 0)
  const paid = collectible.filter((i) => i.activePaymentId)
  const expected = total(collectible.map((i) => i.shareSatang))
  const activeReceipts = new Map(data.receipts.filter((r) => !r.reversedAt).map((r) => [r.id, r]))
  const settled = total(
    paid.map((item) => {
      const receipt = activeReceipts.get(item.activePaymentId!)
      const allocation = receipt?.allocations.find((a) => a.billingItemId === item.id)
      requireValid(allocation && allocation.amountSatang === item.shareSatang, 'ยอดรับเงินไม่ตรงกับรอบบิล')
      return allocation.amountSatang
    })
  )
  const prior = eligible
    .filter((b) => b.month < month)
    .flatMap((b) => b.items)
    .filter((i) => !i.isOwner && !i.activePaymentId)
  const receipts = data.receipts.filter(
    (r) =>
      !r.reversedAt &&
      r.receivedDate.startsWith(month + '-') &&
      (!subscriptionId || r.subscriptionId === subscriptionId)
  )
  return {
    bills,
    fee: total(bills.map((b) => b.feeSatang)),
    expected,
    settled,
    outstanding: expected - settled,
    owner: total(items.filter((i) => i.isOwner).map((i) => i.shareSatang)),
    arrears: total(prior.map((i) => i.shareSatang)),
    cash: total(receipts.map((r) => r.totalSatang)),
    paid: paid.length,
    count: collectible.length
  }
}
