import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { db } from '../app/data/database'
import { archive, saveSubscription } from '../app/data/subscriptions'
import { ledger, paymentOptions, recordPayment, reversePayment, summary } from '../app/data/payments'
import { correctPeriod, previewCorrection } from '../app/data/corrections'
import { todayBangkok } from '../app/domain/billing'

const jan = '2026-01'
const feb = '2026-02'
const mar = '2026-03'
const today = '2026-01-20'
const people = ['a', 'b'].map((memberId, i) => ({ memberId, displayName: 'คน' + i, isOwner: i === 0 }))
const draft = {
  name: 'กลุ่ม',
  month: jan,
  feeSatang: 10000,
  billingDay: 31,
  splitMode: 'equal' as const,
  people
}
const change = { day: 7, feeSatang: 12000, people }
let id: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-01-19T17:00:00Z'))
  await db.open()
  id = await saveSubscription({ ...draft, people: people.map((p) => ({ ...p, isNew: true })) })
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  for (const table of db.tables) await table.clear()
})

async function options() {
  return paymentOptions(await ledger(), id, 'b')
}

it('previews through month +12 inclusive, bills only selected months and separates cash and settlement', async () => {
  expect(todayBangkok()).toBe(today)
  await saveSubscription({ ...draft, month: mar, previous: await db.subscriptions.get(id), feeSatang: 16000 })
  const choices = await options()
  expect(choices).toHaveLength(13)
  expect(choices.at(-1)?.month).toBe('2027-01')
  expect(await db.billingPeriods.count()).toBe(1)
  await recordPayment(id, 'b', [choices[0]!, choices[2]!], today, ' ตัวอย่าง ')
  const data = await ledger()
  expect(data.bills.map((b) => b.month)).toEqual([jan, mar])
  expect(data.receipts[0]).toMatchObject({ totalSatang: 13000, note: 'ตัวอย่าง' })
  expect(summary(data, jan)).toMatchObject({
    fee: 10000,
    owner: 5000,
    expected: 5000,
    settled: 5000,
    cash: 13000,
    outstanding: 0,
    paid: 1,
    count: 1
  })
  expect(summary(data, mar, id)).toMatchObject({ settled: 8000, cash: 0, arrears: 0 })
  await expect(archive(data.services[0]!, mar)).rejects.toThrow()
  expect((await options()).map((o) => o.month)).not.toContain(mar)
})

it('blocks forged dates, partial amounts, duplicate months, ineligible roles and missing members', async () => {
  const first = (await options())[0]!
  for (const date of ['2026-01-21', '2025-02-29', 'invalid'])
    await expect(recordPayment(id, 'b', [first], date)).rejects.toThrow()
  for (const invalid of [
    [],
    [first, first],
    [{ ...first, amount: 1 }],
    [{ ...first, month: '2027-02' }],
    [{ ...first, month: '2025-12' }]
  ])
    await expect(recordPayment(id, 'b', invalid, today)).rejects.toThrow()
  for (const person of ['a', 'unknown'])
    await expect(recordPayment(id, person, [first], today)).rejects.toThrow()
  expect(await db.payments.count()).toBe(0)
})

it('keeps old obligations after removal and excludes owner and zero shares', async () => {
  await saveSubscription({
    ...draft,
    previous: await db.subscriptions.get(id),
    month: feb,
    splitMode: 'custom',
    customShares: { a: 10000, b: 0 }
  })
  await saveSubscription({
    ...draft,
    previous: await db.subscriptions.get(id),
    month: mar,
    people: [people[0]!]
  })
  expect(await options()).toHaveLength(1)
  expect(paymentOptions(await ledger(), id, 'a')).toHaveLength(0)
  expect(summary(await ledger(), feb)).toMatchObject({ arrears: 5000, expected: 0, count: 0 })
  await recordPayment(id, 'b', await options(), '2025-12-31')
  expect(summary(await ledger(), jan).settled).toBe(5000)
})

it('rejects stale later prices and rolls back earlier writes in the same receipt', async () => {
  const choices = await options()
  await saveSubscription({ ...draft, previous: await db.subscriptions.get(id), month: mar, feeSatang: 11000 })
  await expect(recordPayment(id, 'b', choices.slice(0, 3), today)).rejects.toThrow()
  expect(await db.billingPeriods.count()).toBe(1)
  expect(await db.payments.count()).toBe(0)
  expect(summary(await ledger(), jan).outstanding).toBe(5000)
})

it('rejects simultaneous duplicate receipts, preserves original allocations on reversal and allows re-entry', async () => {
  const choices = (await options()).slice(0, 3)
  const results = await Promise.allSettled([
    recordPayment(id, 'b', choices, today),
    recordPayment(id, 'b', choices, today)
  ])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  const data = await ledger()
  const receipt = data.receipts[0]!
  expect(receipt.allocations).toHaveLength(3)
  expect(summary(data, jan).cash).toBe(15000)
  await reversePayment(receipt, 'ผิดรายการ')
  await expect(reversePayment(receipt)).rejects.toThrow()
  const reopened = await ledger()
  expect(reopened.receipts[0]).toMatchObject({
    ...receipt,
    reversalReason: 'ผิดรายการ',
    reversedAt: expect.any(String)
  })
  expect(reopened.bills.flatMap((b) => b.items).every((i) => !i.activePaymentId)).toBe(true)
  expect(summary(reopened, mar)).toMatchObject({ arrears: 10000, outstanding: 5000, cash: 0 })
  expect(summary(reopened, jan).cash).toBe(0)
  await recordPayment(id, 'b', (await options()).slice(0, 3), today)
  expect(await db.payments.count()).toBe(2)
  expect(summary(await ledger(), jan).cash).toBe(15000)
})

it('corrects one snapshot, retains provenance and rejects reuse of the old preview', async () => {
  const before = await ledger()
  const bill = before.bills[0]!
  const proposal = {
    ...change,
    people: people.map((p) => ({ ...p, isOwner: !p.isOwner })),
    customShares: { a: 10000, b: 2000 }
  }
  const review = previewCorrection(before, bill.id, proposal)
  const oldChoices = await options()
  await correctPeriod(proposal, review)
  const after = await ledger()
  expect(after.configs).toEqual(before.configs)
  expect(after.roster).toEqual(before.roster)
  expect(after.bills[0]).toMatchObject({
    id: bill.id,
    month: jan,
    configId: bill.configId,
    correctedAt: expect.any(String),
    dueDate: '2026-01-07'
  })
  expect(summary(after, jan)).toMatchObject({ expected: 10000, owner: 2000 })
  expect((await options())[0]).toMatchObject({ month: feb, amount: 5000 })
  await expect(correctPeriod(proposal, review)).rejects.toThrow()
  await expect(recordPayment(id, 'b', [oldChoices[0]!], today)).rejects.toThrow()
})

it('locks a stale correction permanently after any receipt including a reversal', async () => {
  const data = await ledger()
  const bill = data.bills[0]!
  const preview = previewCorrection(data, bill.id, change)
  await recordPayment(id, 'b', [(await options())[0]!], today)
  await expect(correctPeriod(change, preview)).rejects.toThrow()
  await reversePayment((await ledger()).receipts[0]!)
  await expect(correctPeriod(change, preview)).rejects.toThrow()
  const after = await ledger()
  expect(() => previewCorrection(after, bill.id, change)).toThrow()
  expect(after.bills[0]?.feeSatang).toBe(bill.feeSatang)
})

it('validates correction dates and members and rolls back a failed snapshot replacement', async () => {
  const data = await ledger()
  const bill = data.bills[0]!
  for (const invalid of [
    { day: 32 },
    { feeSatang: 0 },
    { people: [...people, people[1]!] },
    { people: [{ memberId: 'missing', isOwner: true }] },
    { customShares: { a: 100, b: 100 } }
  ])
    expect(() => previewCorrection(data, bill.id, { ...change, ...invalid })).toThrow()
  vi.spyOn(db.billingItems, 'bulkAdd').mockRejectedValueOnce(new Error('quota'))
  await expect(correctPeriod(change, previewCorrection(data, bill.id, change))).rejects.toThrow('quota')
  expect((await ledger()).bills).toEqual(data.bills)
})

it('serializes correction against payment and leaves exactly one successful command', async () => {
  const data = await ledger()
  const preview = previewCorrection(data, data.bills[0]!.id, change)
  const first = (await options())[0]!
  const results = await Promise.allSettled([
    correctPeriod(change, preview),
    recordPayment(id, 'b', [first], today)
  ])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  const updated = await ledger()
  expect(summary(updated, jan).fee).toBe(updated.receipts.length ? 10000 : 12000)
  expect(summary(updated, jan).settled).toBe(updated.receipts.length ? 5000 : 0)
})

it('excludes uncollectible shares and scopes settled amounts and arrears by service', async () => {
  const second = await saveSubscription({
    ...draft,
    people,
    splitMode: 'custom',
    customShares: { a: 10000, b: 0 }
  })
  await recordPayment(id, 'b', [(await options())[0]!], today)
  const data = await ledger()
  expect(summary(data, jan, second)).toMatchObject({
    cash: 0,
    count: 0,
    paid: 0,
    outstanding: 0,
    owner: 10000
  })
  expect(summary(data, jan)).toMatchObject({
    cash: 5000,
    fee: 20000,
    owner: 15000,
    expected: 5000,
    count: 1,
    paid: 1
  })
})

it('rolls back a reversal when saving its audit metadata fails', async () => {
  await recordPayment(id, 'b', (await options()).slice(0, 3), today)
  const data = await ledger()
  vi.spyOn(db.payments, 'update').mockRejectedValueOnce(new Error('quota'))
  await expect(reversePayment(data.receipts[0]!)).rejects.toThrow('quota')
  expect(await ledger()).toEqual(data)
})
