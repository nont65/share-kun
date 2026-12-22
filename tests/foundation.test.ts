import 'fake-indexeddb/auto'
import { afterAll, expect, it } from 'vitest'
import { db, readSetting, writeSetting } from '../app/data/database'
import { themePreference } from '../app/data/theme'

afterAll(() => db.close())

it('opens the eight version-one stores without seed records', async () => {
  await db.open()
  expect(db.verno).toBe(1)
  expect(db.tables.map(table => table.name).sort()).toEqual([
    'billingConfigs', 'billingItems', 'billingPeriods', 'members',
    'payments', 'settings', 'subscriptionMembers', 'subscriptions'
  ])
  expect(await db.subscriptions.count()).toBe(0)
})

it('validates settings on write and read across reopen', async () => {
  const key = 'lastBackupAt'
  const value = '2026-01-01T00:00:00Z'
  expect(await readSetting(key)).toBeUndefined()
  await writeSetting({ key, value })
  db.close()
  await db.open()
  expect(await readSetting(key)).toBe(value)
  expect(() => writeSetting({ key, value: 'oops' })).toThrow()
  await db.settings.put({ key, value: 'invalid' })
  await expect(readSetting(key)).rejects.toThrow()
})

it.each([
  ['billingConfigs', { subscriptionId: 'a', effectiveMonth: '2026-01' }],
  ['billingPeriods', { subscriptionId: 'a', month: '2026-01' }],
  ['billingItems', { periodId: 'b', memberId: 'c' }]
] as const)('rejects duplicate compound keys in %s', async (name, fields) => {
  const table = db.table(name)
  await table.add({ id: '1', ...fields })
  await expect(table.add({ id: '2', ...fields })).rejects.toMatchObject({ name: 'ConstraintError' })
})

it('reads the live color-mode preference even when system resolves to dark', () => {
  const mode = { preference: 'system', value: 'dark' }
  expect(themePreference(mode)).toBe('system')
  mode.preference = 'light'
  expect(themePreference(mode)).toBe('light')
  mode.preference = 'invalid'
  expect(themePreference(mode)).toBe('system')
})
