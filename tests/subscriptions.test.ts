import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { db } from '../app/data/database'
import {
  archive,
  catalog,
  earliest,
  ensurePeriods,
  plan,
  renameMember,
  saveSubscription
} from '../app/data/subscriptions'
import { currentMonth, dueDate, money, satang, split, thaiMonth } from '../app/domain/billing'

const january = '2024-01'
const people = ['a', 'b'].map((memberId, i) => ({
  memberId,
  displayName: 'คน' + i,
  isOwner: i === 0,
  isNew: true
}))
const initial = {
  name: 'กลุ่ม',
  month: january,
  people,
  feeSatang: 29900,
  billingDay: 31,
  splitMode: 'equal' as const
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2024-01-20T00:00:00Z'))
  await db.open()
})
afterEach(async () => {
  vi.useRealTimers()
  for (const table of db.tables) await table.clear()
})

it('uses Bangkok month and Thai Buddhist year and clamps the due day', () => {
  expect(currentMonth(new Date('2024-01-31T17:00:00Z'))).toBe('2024-02')
  expect(thaiMonth(january)).toContain('2567')
  expect(dueDate('2024-02', 31)).toBe('2024-02-29')
  expect(dueDate('2025-02', 31)).toBe('2025-02-28')
  for (const day of [0, 32, 1.5]) expect(() => dueDate(january, day)).toThrow()
})

it('converts decimal strings without floating money operations', () => {
  expect(satang('1.2')).toBe(120)
  expect(money(satang('90071992547409.91'))).toBe('90071992547409.91')
  for (const value of ['', '-1', '1.234', '1e3', '90071992547409.92']) expect(() => satang(value)).toThrow()
})

it('assigns only the owner the remainder and validates custom shares and membership', () => {
  const six = Array.from({ length: 6 }, (_, i) => ({ memberId: String(i), isOwner: i === 1 }))
  expect(split(29900, six)).toEqual([4983, 4985, 4983, 4983, 4983, 4983])
  expect(split(30000, six)).toEqual(Array(6).fill(5000))
  expect(split(100, people, { a: 100, b: 0 })).toEqual([100, 0])
  for (const invalid of [{ a: 100 }, { a: 99, b: 0 }, { a: 101, b: -1 }, { a: 100, b: 0, c: 0 }])
    expect(() => split(100, people, invalid)).toThrow()
  for (const invalid of [[], [people[1]!], [people[0]!, people[0]!], [...people, people[1]!]])
    expect(() => split(100, invalid)).toThrow()
  expect(() => split(0, people)).toThrow()
})

it('generates missed months exactly once, including the start and excluding the archive month', async () => {
  const id = await saveSubscription({ ...initial, month: '2023-11' })
  const previous = await db.subscriptions.get(id)
  await expect(archive(previous!, january)).rejects.toThrow()
  await archive(previous!, '2024-03')
  vi.setSystemTime(new Date('2024-06-20'))
  await Promise.all([ensurePeriods(), ensurePeriods()])
  const data = await catalog()
  expect(data.periods.map((p) => p.month)).toEqual(['2023-11', '2023-12', january, '2024-02'])
  expect(await db.billingItems.count()).toBe(8)
  expect(await db.payments.count()).toBe(0)
})

it('preserves future revisions, snapshots and member references across changes', async () => {
  const id = await saveSubscription(initial)
  const before = await catalog()
  const previous = before.services[0]!
  const roster = people.map((p) => ({ ...p, isNew: false }))
  vi.setSystemTime(new Date('2024-01-21'))
  await saveSubscription({
    ...initial,
    previous,
    month: '2024-04',
    people: roster,
    splitMode: 'custom',
    customShares: { a: 29900, b: 0 }
  })
  await expect(saveSubscription({ ...initial, previous, month: '2024-02', people: roster })).rejects.toThrow()
  const updated = await db.subscriptions.get(id)
  await expect(saveSubscription({ ...initial, previous: updated, people: roster })).rejects.toThrow()
  await saveSubscription({
    ...initial,
    previous: updated,
    month: '2024-02',
    name: 'ใหม่',
    feeSatang: 10000,
    people: [{ ...roster[1]!, isOwner: true }]
  })
  await renameMember(before.members[1]!, 'ชื่อใหม่')
  expect(await db.billingPeriods.count()).toBe(1)
  vi.setSystemTime(new Date('2024-04-02'))
  await ensurePeriods()
  const data = await catalog()
  expect(data.periods[0]).toEqual(before.periods[0])
  expect(data.periods.map((p) => p.feeSatang)).toEqual([29900, 10000, 10000, 29900])
  expect(plan(data, id, '2024-03').people).toHaveLength(1)
  const items = await db.billingItems.toArray()
  expect(
    items.find((i) => i.periodId === before.periods[0]!.id && i.memberId === 'b')?.memberNameSnapshot
  ).toBe('คน1')
  expect(items.find((i) => i.periodId === data.periods[1]!.id)).toMatchObject({
    memberNameSnapshot: 'ชื่อใหม่',
    isOwner: true
  })
  expect(items.find((i) => i.periodId === data.periods[3]!.id && i.memberId === 'b')?.shareSatang).toBe(0)
})

it('protects generated future periods and fills the gap with the earlier plan', async () => {
  const id = await saveSubscription(initial)
  const data = await catalog()
  const previous = data.services[0]!
  await db.billingPeriods.add({ ...data.periods[0]!, id: 'later', month: '2024-03', dueDate: '2024-03-31' })
  expect(earliest(await catalog(), previous)).toBe('2024-04')
  await expect(archive(previous, '2024-03')).rejects.toThrow()
  await expect(saveSubscription({ ...initial, month: '2024-02', previous })).rejects.toThrow()
  await archive(previous, '2024-04')
  vi.setSystemTime(new Date('2024-05-01'))
  await ensurePeriods()
  expect((await catalog()).periods.map((p) => p.month)).toEqual([january, '2024-02', '2024-03'])
  expect(await db.subscriptions.get(id)).toMatchObject({ endMonthExclusive: '2024-04' })
})

it('rolls back new members and periods if a write fails', async () => {
  const failure = vi.spyOn(db.billingItems, 'bulkAdd').mockRejectedValueOnce(new Error('storage full'))
  try {
    await expect(saveSubscription(initial)).rejects.toThrow('storage full')
    for (const table of db.tables) expect(await table.count()).toBe(0)
  } finally {
    failure.mockRestore()
  }
})

it('reuses existing members without generating future bills', async () => {
  await saveSubscription(initial)
  await saveSubscription({
    ...initial,
    month: '2024-07',
    people: people.map((p) => ({ ...p, isNew: false }))
  })
  expect(await db.members.count()).toBe(2)
  expect(await db.billingPeriods.count()).toBe(1)
})

it('renames without redundant revisions and rejects concurrent stale changes', async () => {
  await saveSubscription(initial)
  const previous = (await catalog()).services[0]!
  const change = {
    ...initial,
    previous,
    name: 'ชื่อใหม่',
    month: '2024-02',
    people: people.map((p) => ({ ...p, isNew: false }))
  }
  const results = await Promise.allSettled([saveSubscription(change), saveSubscription(change)])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(await db.billingConfigs.count()).toBe(1)
  expect(await db.subscriptionMembers.count()).toBe(2)
  expect((await catalog()).periods[0]?.subscriptionNameSnapshot).toBe(initial.name)
})
