import Dexie, { type Table } from 'dexie'
import { z } from 'zod'

type Month = string // YYYY-MM in Asia/Bangkok
type BusinessDate = string // YYYY-MM-DD in Asia/Bangkok
type Timestamp = string // UTC ISO
type Satang = number // Safe integer THB subunits
type SplitMode = 'equal' | 'custom'
type Interval = { startMonth: Month, endMonthExclusive?: Month }
type Metadata = { createdAt: Timestamp, updatedAt: Timestamp }

export interface Records {
  subscriptions: Metadata & Interval & { id: string, name: string }
  members: Metadata & { id: string, displayName: string, archivedAt?: Timestamp }
  subscriptionMembers: Interval & {
    id: string
    subscriptionId: string
    memberId: string
    isOwner: boolean
  }
  billingConfigs: {
    id: string
    subscriptionId: string
    effectiveMonth: Month
    feeSatang: Satang
    billingDay: number
    splitMode: SplitMode
    customShares?: Record<string, Satang> // By member ID
  }
  billingPeriods: {
    id: string
    subscriptionId: string
    month: Month
    subscriptionNameSnapshot: string
    feeSatang: Satang
    dueDate: BusinessDate
    splitMode: SplitMode
    configId: string
    createdAt: Timestamp
    correctedAt?: Timestamp
  }
  billingItems: {
    id: string
    periodId: string
    memberId: string
    memberNameSnapshot: string
    isOwner: boolean
    shareSatang: Satang
    activePaymentId?: string
  }
  payments: {
    id: string
    subscriptionId: string
    memberId: string
    receivedDate: BusinessDate
    totalSatang: Satang
    allocations: { billingItemId: string, amountSatang: Satang }[]
    note?: string
    createdAt: Timestamp
    reversedAt?: Timestamp
    reversalReason?: string
  }
  settings: z.infer<typeof setting>
}

export const setting = z.strictObject({
  key: z.literal('lastBackupAt'),
  value: z.iso.datetime()
})

export function createDatabase() {
  const db = new Dexie('share-kan') as Dexie & {
    [K in keyof Records]: Table<Records[K], string>
  }
  db.version(1).stores({
    subscriptions: 'id',
    members: 'id',
    subscriptionMembers: 'id, subscriptionId, memberId',
    billingConfigs: 'id, &[subscriptionId+effectiveMonth]',
    billingPeriods: 'id, &[subscriptionId+month]',
    billingItems: 'id, &[periodId+memberId]',
    payments: 'id, subscriptionId, memberId, receivedDate',
    settings: 'key'
  } satisfies Record<keyof Records, string>)
  return db
}

export const db = createDatabase()

export async function readSetting(key: Records['settings']['key']) {
  const record = await db.settings.get(key)
  return record === undefined ? undefined : setting.parse(record).value
}

export function writeSetting(record: Records['settings']) {
  return db.settings.put(setting.parse(record))
}
