import { z } from 'zod'
import { db, setting } from './database'
import { theme, type Theme } from './theme'
import { active, plannedBill, type Catalog } from './subscriptions'
import { BillingError, requireValid, split, total, todayBangkok, shift } from '../domain/billing'

const id = z.uuid()
const name = z.string().trim().min(1)
const timestamp = z.iso.datetime()
const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/)
const amount = z.int().nonnegative()
const meta = { id, createdAt: timestamp, updatedAt: timestamp }
const interval = { startMonth: month, endMonthExclusive: month.optional() }
const price = { feeSatang: z.int().positive(), splitMode: z.enum(['equal', 'custom']) }
const backup = z.strictObject({
  app: z.literal('share-kan'),
  formatVersion: z.literal(1),
  dbSchemaVersion: z.literal(1),
  exportedAt: timestamp,
  data: z.strictObject({
    subscriptions: z.array(z.strictObject({ ...meta, ...interval, name })),
    members: z.array(z.strictObject({ ...meta, displayName: name, archivedAt: timestamp.optional() })),
    subscriptionMembers: z.array(
      z.strictObject({ id, ...interval, subscriptionId: id, memberId: id, isOwner: z.boolean() })
    ),
    billingConfigs: z.array(
      z.strictObject({
        id,
        subscriptionId: id,
        ...price,
        effectiveMonth: month,
        billingDay: z.int().min(1).max(31),
        customShares: z.record(id, amount).optional()
      })
    ),
    billingPeriods: z.array(
      z.strictObject({
        id,
        subscriptionId: id,
        month,
        subscriptionNameSnapshot: name,
        ...price,
        dueDate: z.iso.date(),
        configId: id,
        createdAt: timestamp,
        correctedAt: timestamp.optional()
      })
    ),
    billingItems: z.array(
      z.strictObject({
        id,
        periodId: id,
        memberId: id,
        memberNameSnapshot: name,
        isOwner: z.boolean(),
        shareSatang: amount,
        activePaymentId: id.optional()
      })
    ),
    payments: z.array(
      z.strictObject({
        id,
        subscriptionId: id,
        memberId: id,
        receivedDate: z.iso.date(),
        totalSatang: z.int().positive(),
        allocations: z.array(z.strictObject({ billingItemId: id, amountSatang: z.int().positive() })).min(1),
        note: z.string().optional(),
        createdAt: timestamp,
        reversedAt: timestamp.optional(),
        reversalReason: z.string().optional()
      })
    ),
    settings: z.array(z.union([setting, z.strictObject({ key: z.literal('theme'), value: theme })]))
  })
})

export type Backup = z.infer<typeof backup>

function unique(keys: string[]) {
  requireValid(new Set(keys).size === keys.length, 'พบข้อมูลซ้ำในไฟล์สำรอง')
}

function validateData(data: Backup['data']) {
  const {
    subscriptions: services,
    members,
    subscriptionMembers: roster,
    billingConfigs,
    billingPeriods: periods,
    billingItems: items,
    payments,
    settings
  } = data
  for (const rows of [services, members, roster, billingConfigs, periods, items, payments])
    unique(rows.map((r) => r.id))
  unique(settings.map((s) => s.key))
  unique(billingConfigs.map((c) => c.subscriptionId + c.effectiveMonth))
  unique(periods.map((p) => p.subscriptionId + p.month))
  unique(items.map((i) => i.periodId + i.memberId))
  const serviceById = new Map(services.map((s) => [s.id, s]))
  const memberIds = new Set(members.map((m) => m.id))
  const bills = new Map(periods.map((p) => [p.id, p]))
  const lines = new Map(items.map((i) => [i.id, i]))
  const configs = [...billingConfigs].sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth))
  const catalog: Catalog = { services, members, roster, configs, periods }
  for (const row of roster) {
    const service = serviceById.get(row.subscriptionId)
    requireValid(
      service &&
        row.startMonth >= service.startMonth &&
        memberIds.has(row.memberId) &&
        (!row.endMonthExclusive || row.endMonthExclusive > row.startMonth),
      'ช่วงสมาชิกหรือข้อมูลอ้างอิงไม่ถูกต้อง'
    )
  }
  for (const c of configs) {
    const service = serviceById.get(c.subscriptionId)
    requireValid(
      service && c.effectiveMonth >= service.startMonth && (c.splitMode === 'custom') === !!c.customShares,
      'การตั้งค่าบริการไม่ถูกต้อง'
    )
  }
  // Check every boundary, including scheduled changes beyond a later archive.
  for (const s of services) {
    requireValid(!s.endMonthExclusive || s.endMonthExclusive >= s.startMonth, 'เดือนสิ้นสุดไม่ถูกต้อง')
    const boundaries = new Set([s.startMonth])
    for (const c of configs) if (c.subscriptionId === s.id) boundaries.add(c.effectiveMonth)
    for (const r of roster)
      if (r.subscriptionId === s.id) {
        boundaries.add(r.startMonth)
        if (r.endMonthExclusive) boundaries.add(r.endMonthExclusive)
      }
    for (const m of boundaries) {
      const people = roster.filter((r) => r.subscriptionId === s.id && active(r, m))
      unique(people.map((r) => r.memberId))
      if (active(s, m)) plannedBill(catalog, s, m)
    }
    for (const c of configs)
      if (c.subscriptionId === s.id && !active(s, c.effectiveMonth))
        plannedBill(catalog, { ...s, endMonthExclusive: undefined }, c.effectiveMonth)
  }
  for (const item of items)
    requireValid(bills.has(item.periodId) && memberIds.has(item.memberId), 'ไม่พบรอบบิลหรือสมาชิก')
  for (const p of periods) {
    const service = serviceById.get(p.subscriptionId)
    requireValid(
      service && active(service, p.month) && p.dueDate.startsWith(p.month + '-'),
      'รอบบิลอยู่นอกช่วงบริการหรือวันครบกำหนดผิดเดือน'
    )
    const plan = plannedBill(catalog, service, p.month)
    requireValid(p.configId === plan.configId, 'ไม่พบแผนเดิมของรอบบิล')
    const rows = items.filter((i) => i.periodId === p.id)
    const shares = split(
      p.feeSatang,
      rows,
      p.splitMode === 'custom' ? Object.fromEntries(rows.map((i) => [i.memberId, i.shareSatang])) : undefined
    )
    requireValid(
      rows.every((i, n) => shares[n] === i.shareSatang),
      'ส่วนแบ่งรอบบิลไม่ถูกต้อง'
    )
    if (!p.correctedAt) {
      requireValid(
        p.feeSatang === plan.feeSatang &&
          p.splitMode === plan.splitMode &&
          p.dueDate === plan.dueDate &&
          rows.length === plan.items.length &&
          rows.every((i) =>
            plan.items.some(
              (r) => r.memberId === i.memberId && r.isOwner === i.isOwner && r.shareSatang === i.shareSatang
            )
          ),
        'ข้อมูลรอบบิลไม่ตรงกับแผน'
      )
    }
  }
  const links = new Map<string, string>()
  for (const r of payments) {
    unique(r.allocations.map((a) => a.billingItemId))
    const created = todayBangkok(new Date(r.createdAt))
    requireValid(
      r.receivedDate <= created && (!r.reversedAt || Date.parse(r.reversedAt) >= Date.parse(r.createdAt)),
      'วันที่รับเงินหรือยกเลิกไม่ถูกต้อง'
    )
    const latest = shift(created.slice(0, 7), 12)
    requireValid(
      (r.reversedAt || !r.reversalReason) &&
        r.totalSatang === total(r.allocations.map((a) => a.amountSatang)),
      'ยอดรับเงินไม่ถูกต้อง'
    )
    for (const a of r.allocations) {
      const item = lines.get(a.billingItemId)
      requireValid(
        item &&
          !item.isOwner &&
          item.memberId === r.memberId &&
          bills.get(item.periodId)?.subscriptionId === r.subscriptionId &&
          item.shareSatang === a.amountSatang &&
          bills.get(item.periodId)!.month <= latest,
        'การจัดสรรยอดรับเงินไม่ตรงกับส่วนแบ่ง'
      )
      if (!r.reversedAt) {
        requireValid(!links.has(item.id), 'พบการรับเงินซ้ำ')
        links.set(item.id, r.id)
      }
    }
  }
  for (const i of items) requireValid(i.activePaymentId === links.get(i.id), 'สถานะรับเงินไม่ตรงกับประวัติ')
}

function validate(input: unknown) {
  const parsed = backup.safeParse(input)
  requireValid(parsed.success, 'รูปแบบไฟล์หรือข้อมูลไม่ถูกต้อง กรุณาเลือกไฟล์สำรองของ Share กัน')
  validateData(parsed.data.data)
  return parsed.data
}

export function parseBackup(text: string) {
  let input
  try {
    input = JSON.parse(text)
  } catch {
    throw new BillingError('อ่านไฟล์ JSON ไม่ได้ กรุณาเลือกไฟล์ใหม่')
  }
  if (input?.app === 'share-kan')
    requireValid(input.formatVersion === 1 && input.dbSchemaVersion === 1, 'ไม่รองรับไฟล์สำรองเวอร์ชันนี้')
  return validate(input)
}

async function readAll() {
  return {
    subscriptions: await db.subscriptions.toArray(),
    members: await db.members.toArray(),
    subscriptionMembers: await db.subscriptionMembers.toArray(),
    billingConfigs: await db.billingConfigs.toArray(),
    billingPeriods: await db.billingPeriods.toArray(),
    billingItems: await db.billingItems.toArray(),
    payments: await db.payments.toArray(),
    settings: await db.settings.toArray()
  }
}

export async function exportBackup(preference: Theme) {
  const data = await db.transaction('r', db.tables, readAll)
  return validate({
    app: 'share-kan',
    formatVersion: 1,
    dbSchemaVersion: db.verno,
    exportedAt: new Date().toISOString(),
    data: { ...data, settings: [...data.settings, { key: 'theme', value: preference }] }
  })
}

export function restorePreview(text: string) {
  const file = parseBackup(text)
  return db.transaction('r', db.tables, async () => ({ file, previous: JSON.stringify(await readAll()) }))
}

export async function restoreBackup(preview: Awaited<ReturnType<typeof restorePreview>>) {
  const { data } = validate(preview.file)
  await db.transaction('rw', db.tables, async () => {
    requireValid(
      JSON.stringify(await readAll()) === preview.previous,
      'ข้อมูลในเครื่องเปลี่ยนไป โปรดเลือกไฟล์เพื่อตรวจสอบอีกครั้ง'
    )
    for (const table of db.tables) await table.clear()
    for (const [key, rows] of Object.entries(data)) {
      if (key !== 'settings') await db.table(key).bulkAdd(rows)
    }
    for (const row of data.settings) if (row.key !== 'theme') await db.settings.add(row)
  })
  return data.settings.find((s) => s.key === 'theme')?.value ?? 'system'
}
