import 'fake-indexeddb/auto'
import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { db, readSetting, writeSetting } from '../app/data/database'
import { saveSubscription } from '../app/data/subscriptions'
import { ledger, paymentOptions, recordPayment, reversePayment } from '../app/data/payments'
import { correctPeriod, previewCorrection } from '../app/data/corrections'
import { exportBackup, parseBackup, restoreBackup, restorePreview, type Backup } from '../app/data/backup'
import { historyFor, reminder } from '../app/domain/history'

const jan = '2026-01'
const feb = '2026-02'
let service: string
let recipient: string
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-02-04T00:00:00Z'))
  await db.open()
  const people = ['ฉัน', 'ก', 'ข'].map((displayName, i) => ({
    memberId: crypto.randomUUID(),
    displayName,
    isOwner: i === 0,
    isNew: true
  }))
  recipient = people[1]!.memberId
  service = await saveSubscription({
    month: jan,
    name: 'กลุ่ม',
    feeSatang: 30000,
    splitMode: 'equal',
    billingDay: 1,
    people
  })
  const rows = await ledger()
  const change = {
    feeSatang: 22000,
    day: 12,
    people: people.slice(0, 2),
    customShares: { [people[0]!.memberId]: 10000, [recipient]: 12000 }
  }
  await correctPeriod(change, previewCorrection(rows, rows.bills[1]!.id, change))
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  for (const table of db.tables) await table.clear()
})

async function paid() {
  const first = paymentOptions(await ledger(), service, recipient).slice(0, 2)
  await recordPayment(service, recipient, first, '2026-02-03')
  await reversePayment((await ledger()).receipts[0]!, 'ตัวอย่าง')
  await recordPayment(
    service,
    recipient,
    paymentOptions(await ledger(), service, recipient).slice(0, 2),
    '2026-02-04'
  )
  return exportBackup('dark')
}

it('restores corrected bills, active and reversed payments, settings and theme across reopen', async () => {
  await writeSetting({ key: 'lastBackupAt', value: '2026-01-01T00:00:00Z' })
  const file = await paid()
  for (const table of db.tables) await table.clear()
  const review = await restorePreview(JSON.stringify(file))
  expect(await db.members.count()).toBe(0)
  expect(await restoreBackup(review)).toBe('dark')
  db.close()
  await db.open()
  expect((await exportBackup('dark')).data).toEqual(file.data)
  expect(await readSetting('lastBackupAt')).toBe('2026-01-01T00:00:00Z')
  const rows = await ledger()
  expect(historyFor(rows, feb, service, recipient)).toMatchObject({ cash: 22000, arrears: 0 })
  expect(historyFor(rows, feb).receipts).toHaveLength(2)
  expect(historyFor(rows, jan).cash).toBe(0)
  expect(
    historyFor(rows, feb, '', rows.bills[0]!.items.find((i) => i.isOwner)!.memberId).receipts
  ).toHaveLength(0)
  expect(historyFor(rows, feb).arrears).toBe(10000)
})

it('rejects malformed JSON, unsupported versions, broken references and inconsistent receipts without changes', async () => {
  const file = await paid()
  const mutations: ((f: Backup) => void)[] = [
    (f) => {
      f.data.members.push(f.data.members[0]!)
    },
    (f) => {
      f.data.billingItems[0]!.shareSatang = 0.01
    },
    (f) => {
      f.data.billingPeriods[0]!.dueDate = '2026-02-31'
    },
    (f) => {
      f.data.billingPeriods[0]!.configId = crypto.randomUUID()
    },
    (f) => {
      f.data.subscriptionMembers[0]!.memberId = crypto.randomUUID()
    },
    (f) => {
      f.data.subscriptionMembers.forEach((r) => (r.isOwner = true))
    },
    (f) => {
      f.data.billingConfigs[0]!.feeSatang = Number.MAX_SAFE_INTEGER + 1
    },
    (f) => {
      f.data.payments[0]!.totalSatang++
    },
    (f) => {
      f.data.payments[0]!.receivedDate = '2030-01-01'
    },
    (f) => {
      f.data.billingPeriods.find((p) => p.correctedAt)!.feeSatang++
    },
    (f) => {
      f.data.billingItems[0]!.memberId = crypto.randomUUID()
    },
    (f) => {
      f.data.payments.find((p) => p.reversedAt)!.allocations[0]!.billingItemId = crypto.randomUUID()
    },
    (f) => {
      f.data.billingItems.find((i) => i.activePaymentId)!.activePaymentId = undefined
    },
    (f) => {
      f.data.payments.find((r) => r.reversedAt)!.reversedAt = undefined
    },
    (f) => {
      f.data.settings.push({ key: 'theme', value: 'light' })
    }
  ]
  for (const mutate of mutations) {
    const copy = structuredClone(file)
    mutate(copy)
    expect(() => parseBackup(JSON.stringify(copy))).toThrow()
  }
  expect(() => parseBackup('{')).toThrow()
  expect(() => parseBackup(JSON.stringify({ ...file, formatVersion: 2 }))).toThrow('เวอร์ชัน')
  expect((await exportBackup('dark')).data).toEqual(file.data)
})

it('rolls back replace-all failures and detects changes after preview', async () => {
  const before = await paid()
  const replacement = structuredClone(before)
  replacement.data.members[0]!.displayName = 'ไม่ควรถูกเขียน'
  const review = await restorePreview(JSON.stringify(replacement))
  vi.spyOn(db.table('billingItems'), 'bulkAdd').mockRejectedValueOnce(new Error('quota'))
  await expect(restoreBackup(review)).rejects.toThrow('quota')
  expect((await exportBackup('dark')).data).toEqual(before.data)
  await reversePayment((await ledger()).receipts.find((r) => !r.reversedAt)!)
  await expect(restoreBackup(review)).rejects.toThrow('เปลี่ยนไป')
  expect(historyFor(await ledger(), feb).cash).toBe(0)
})

it('uses snapshot shares in reminders and only includes prior debts on request', async () => {
  const rows = await ledger()
  const bill = rows.bills[1]!
  expect(reminder(bill, rows.bills)).toContain('120.00 บาท')
  expect(reminder(bill, rows.bills)).not.toContain('ยอดค้างเดือนก่อน')
  expect(reminder(bill, rows.bills, recipient, true)).toContain('รวมยอดค้างเดือนก่อน 100.00 บาท')
  expect(reminder(bill, rows.bills, '', true)).toContain('รวมยอดค้างเดือนก่อน 200.00 บาท')
  await paid()
  const settled = await ledger()
  expect(reminder(settled.bills[1]!, settled.bills)).not.toContain('120.00')
})
