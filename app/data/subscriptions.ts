import { db, type Records } from './database'
import {
  checkMonth,
  currentMonth,
  dueDate,
  requireValid,
  shift,
  split,
  type Participant
} from '../domain/billing'

type Service = Records['subscriptions']
type Config = Records['billingConfigs']
export type Person = Records['members']
export interface Draft extends Participant {
  displayName: string
  isNew?: boolean
}

export const stores = [
  db.subscriptions,
  db.members,
  db.subscriptionMembers,
  db.billingConfigs,
  db.billingPeriods,
  db.billingItems
]

export function catalog() {
  return db.transaction('r', stores, async () => ({
    services: await db.subscriptions.toArray(),
    members: await db.members.toArray(),
    configs: await db.billingConfigs.orderBy('[subscriptionId+effectiveMonth]').toArray(),
    roster: await db.subscriptionMembers.toArray(),
    periods: await db.billingPeriods.orderBy('[subscriptionId+month]').toArray()
  }))
}

export type Catalog = Awaited<ReturnType<typeof catalog>>

export function active(row: { startMonth: string; endMonthExclusive?: string }, month: string) {
  return row.startMonth <= month && (!row.endMonthExclusive || month < row.endMonthExclusive)
}

export function plan(data: Catalog, id: string, month: string) {
  const config = data.configs.findLast((c) => c.subscriptionId === id && c.effectiveMonth <= month)
  const people = data.roster.filter((r) => r.subscriptionId === id && active(r, month))
  return { config, people }
}

export function earliest(data: Catalog, service: Service) {
  const last = data.periods.findLast((p) => p.subscriptionId === service.id)
  return last ? shift(last.month, 1) : service.startMonth
}

function memberName(data: Catalog, id: string) {
  const person = data.members.find((m) => m.id === id)
  requireValid(person, 'ไม่พบสมาชิก กรุณาโหลดหน้าใหม่')
  return person.displayName
}

export function plannedBill(data: Catalog, service: Service, month: string) {
  requireValid(active(service, month), 'เดือนอยู่นอกช่วงของรายการ')
  const { config, people } = plan(data, service.id, month)
  requireValid(config, 'ไม่พบการตั้งค่ารอบบิล')
  const { feeSatang, splitMode, customShares, billingDay } = config
  requireValid(splitMode === 'equal' || (splitMode === 'custom' && customShares), 'ตรวจสอบวิธีแบ่งเงิน')
  const shares = split(feeSatang, people, splitMode === 'custom' ? customShares : undefined)
  return {
    subscriptionId: service.id,
    month,
    subscriptionNameSnapshot: service.name,
    feeSatang,
    splitMode,
    configId: config.id,
    dueDate: dueDate(month, billingDay),
    items: people.map(({ memberId, isOwner }, i) => ({
      memberId,
      isOwner,
      memberNameSnapshot: memberName(data, memberId),
      shareSatang: shares[i]!
    }))
  }
}

export function materialize({ items, ...bill }: ReturnType<typeof plannedBill>) {
  const period = { ...bill, id: crypto.randomUUID(), createdAt: new Date().toISOString() }
  return { period, items: items.map((item) => ({ ...item, id: crypto.randomUUID(), periodId: period.id })) }
}

async function generate(data: Catalog, service: Service, through: string) {
  const existing = new Set(data.periods.filter((p) => p.subscriptionId === service.id).map((p) => p.month))
  const periods: Records['billingPeriods'][] = []
  const items: Records['billingItems'][] = []
  checkMonth(service.startMonth)
  for (let month = service.startMonth; month <= through && active(service, month); month = shift(month, 1)) {
    if (existing.has(month)) continue
    const bill = materialize(plannedBill(data, service, month))
    periods.push(bill.period)
    items.push(...bill.items)
  }
  if (periods.length) {
    await db.billingPeriods.bulkAdd(periods)
    await db.billingItems.bulkAdd(items)
  }
}

export function ensurePeriods() {
  return db.transaction('rw', stores, async () => {
    const data = await catalog()
    const month = currentMonth()
    for (const service of data.services) await generate(data, service, month)
  })
}

// Keep revision tokens distinct even for two writes in one millisecond.
function updatedTime(previous?: { updatedAt: string }) {
  return new Date(Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0)).toISOString()
}

function verify(data: Catalog, previous: Service) {
  const service = data.services.find((s) => s.id === previous.id)
  requireValid(
    service && service.updatedAt === previous.updatedAt,
    'รายการเปลี่ยนไป กรุณาโหลดหน้าใหม่ก่อนบันทึก'
  )
  return service
}

interface Change extends Pick<Config, 'feeSatang' | 'billingDay' | 'splitMode' | 'customShares'> {
  previous?: Service
  name: string
  month: string
  people: Draft[]
}

export function saveSubscription(change: Change) {
  return db.transaction('rw', stores, async () => {
    const data = await catalog()
    const { previous, month, people, feeSatang, billingDay, splitMode, customShares } = change
    const name = change.name.trim()
    requireValid(name, 'ระบุชื่อบริการ')
    dueDate(month, billingDay)
    requireValid(splitMode === 'equal' || (splitMode === 'custom' && customShares), 'ระบุส่วนแบ่งให้ครบ')
    split(feeSatang, people, splitMode === 'custom' ? customShares : undefined)
    const now = updatedTime(previous)
    const service: Service = previous
      ? verify(data, previous)
      : {
          id: crypto.randomUUID(),
          name,
          startMonth: month,
          createdAt: now,
          updatedAt: now
        }
    requireValid(
      active(service, month) && month >= earliest(data, service),
      'เลือกเดือนที่ยังไม่สร้างรอบบิลและอยู่ก่อนเดือนสิ้นสุด'
    )
    const subscriptionId = service.id
    const revisions = data.configs.filter((c) => c.subscriptionId === subscriptionId)
    const next = revisions.find((c) => c.effectiveMonth > month)?.effectiveMonth
    const current = revisions.find((c) => c.effectiveMonth === month)
    for (const p of people) {
      requireValid(p.displayName.trim(), 'ระบุชื่อสมาชิก')
      if (p.isNew) {
        await db.members.add({
          id: p.memberId,
          displayName: p.displayName.trim(),
          createdAt: now,
          updatedAt: now
        })
      } else {
        requireValid(!data.members.find((m) => m.id === p.memberId)?.archivedAt, 'สมาชิกนี้ถูกเก็บถาวรแล้ว')
        requireValid(memberName(data, p.memberId) === p.displayName, 'ชื่อสมาชิกเปลี่ยนไป กรุณาโหลดหน้าใหม่')
      }
    }
    await db.subscriptions.put({ ...service, name, updatedAt: now })
    const prior = plan(data, subscriptionId, month)
    const sameRoster =
      prior.people.length === people.length &&
      people.every((p) => prior.people.some((r) => r.memberId === p.memberId && r.isOwner === p.isOwner))
    const samePlan =
      sameRoster &&
      prior.config?.billingDay === billingDay &&
      prior.config.feeSatang === feeSatang &&
      prior.config.splitMode === splitMode &&
      people.every((p) => prior.config?.customShares?.[p.memberId] === customShares?.[p.memberId])
    if (samePlan) return subscriptionId

    await db.billingConfigs.put({
      id: current?.id ?? crypto.randomUUID(),
      subscriptionId,
      effectiveMonth: month,
      feeSatang,
      billingDay,
      splitMode,
      customShares: splitMode === 'custom' ? customShares : undefined
    })

    if (!sameRoster) {
      // Replace only this revision's interval. Preserve both sides of spanning memberships.
      for (const row of data.roster.filter((r) => r.subscriptionId === subscriptionId && active(r, month))) {
        if (next && active(row, next)) {
          await db.subscriptionMembers.add({ ...row, id: crypto.randomUUID(), startMonth: next })
        }
        if (row.startMonth < month) await db.subscriptionMembers.update(row.id, { endMonthExclusive: month })
        else await db.subscriptionMembers.delete(row.id)
      }
      await db.subscriptionMembers.bulkAdd(
        people.map(({ memberId, isOwner }) => ({
          id: crypto.randomUUID(),
          subscriptionId,
          memberId,
          isOwner,
          startMonth: month,
          endMonthExclusive: next
        }))
      )
    }
    const saved = await catalog()
    await generate(saved, saved.services.find((s) => s.id === subscriptionId)!, currentMonth())
    return subscriptionId
  })
}

export function archive(previous: Service, month: string) {
  return db.transaction('rw', stores, async () => {
    checkMonth(month)
    const data = await catalog()
    const service = verify(data, previous)
    requireValid(
      !service.endMonthExclusive && month >= earliest(data, service),
      'ไม่สามารถยกเลิกรอบบิลที่สร้างแล้วได้'
    )
    await db.subscriptions.update(service.id, { endMonthExclusive: month, updatedAt: updatedTime(service) })
  })
}

export function renameMember(person: Person, name: string) {
  return db.transaction('rw', db.members, async () => {
    requireValid(name.trim(), 'ระบุชื่อสมาชิก')
    requireValid(
      (await db.members.get(person.id))?.updatedAt === person.updatedAt,
      'ข้อมูลเปลี่ยนไป กรุณาโหลดหน้าใหม่'
    )
    await db.members.update(person.id, { displayName: name.trim(), updatedAt: updatedTime(person) })
  })
}
