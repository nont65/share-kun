import type { Item, Ledger, Snapshot } from '../data/payments'
import { money, thaiMonth, todayBangkok, total } from './billing'

export function statusText(item: Item, due: string) {
  if (item.isOwner) return 'ส่วนของฉัน'
  if (!item.shareSatang) return 'ไม่ต้องชำระ'
  if (item.activePaymentId) return 'ชำระแล้ว'
  return todayBangkok() > due ? 'เกินกำหนด' : 'ยังไม่ชำระ'
}

export function unpaid(bill: Snapshot, memberId = '') {
  return bill.items.filter(
    (i) => (!memberId || memberId === i.memberId) && !i.activePaymentId && !i.isOwner && i.shareSatang > 0
  )
}

export function historyFor(data: Ledger, month: string, serviceId = '', memberId = '') {
  const bills = data.bills.filter((b) => !serviceId || b.subscriptionId === serviceId)
  const current = bills.filter(
    (b) => b.month === month && (!memberId || b.items.some((i) => i.memberId === memberId))
  )
  const previous = bills.filter((b) => b.month < month).flatMap((b) => unpaid(b, memberId))
  const receipts = data.receipts
    .filter(
      (r) =>
        r.receivedDate.startsWith(month + '-') &&
        (!serviceId || r.subscriptionId === serviceId) &&
        (!memberId || r.memberId === memberId)
    )
    .sort((a, b) => b.receivedDate.localeCompare(a.receivedDate) || b.createdAt.localeCompare(a.createdAt))
  return {
    current,
    receipts,
    arrears: total(previous.map((i) => i.shareSatang)),
    cash: total(receipts.filter((r) => !r.reversedAt).map((r) => r.totalSatang))
  }
}

export function reminder(bill: Snapshot, bills: Snapshot[], memberId = '', includePrior = false) {
  const rows = unpaid(bill, memberId)
  const lines = ['แจ้งค่า ' + bill.subscriptionNameSnapshot + ' เดือน' + thaiMonth(bill.month)]
  for (const item of rows)
    lines.push(
      item.memberNameSnapshot +
        ' — ' +
        money(item.shareSatang) +
        ' บาท (' +
        statusText(item, bill.dueDate) +
        ')'
    )
  lines.push('ยอดค้างเดือนนี้ ' + money(total(rows.map((i) => i.shareSatang))) + ' บาท')
  if (includePrior) {
    const prior = bills.filter((b) => b.subscriptionId === bill.subscriptionId && b.month < bill.month)
    lines.push('', 'ยอดค้างเดือนก่อน')
    for (const b of prior)
      for (const item of unpaid(b, memberId)) {
        lines.push(
          thaiMonth(b.month) + ' · ' + item.memberNameSnapshot + ' — ' + money(item.shareSatang) + ' บาท'
        )
      }
    lines.push(
      'รวมยอดค้างเดือนก่อน ' +
        money(total(prior.flatMap((b) => unpaid(b, memberId)).map((i) => i.shareSatang))) +
        ' บาท'
    )
  }
  return lines.join('\n')
}
