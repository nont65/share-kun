export class BillingError extends Error {}

export function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw new BillingError(message)
}

export function satang(input: string) {
  const parts = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim())
  requireValid(parts, 'กรอกจำนวนเงินตั้งแต่ 0 บาท ทศนิยมไม่เกิน 2 ตำแหน่ง')
  const amount = Number(parts[1] + (parts[2] ?? '').padEnd(2, '0'))
  requireValid(Number.isSafeInteger(amount), 'จำนวนเงินสูงเกินไป')
  return amount
}

export function money(amount: number) {
  return Math.floor(amount / 100) + '.' + String(amount % 100).padStart(2, '0')
}

export interface Participant {
  memberId: string
  isOwner: boolean
}

export function split(fee: number, people: Participant[], custom?: Record<string, number>) {
  requireValid(Number.isSafeInteger(fee) && fee > 0, 'ค่าบริการต้องมากกว่า 0 บาท')
  requireValid(people.filter((p) => p.isOwner).length === 1, 'เลือกเจ้าของรายการ 1 คน')
  requireValid(new Set(people.map((p) => p.memberId)).size === people.length, 'มีสมาชิกซ้ำในรายการ')
  const base = Math.floor(fee / people.length)
  const shares = people.map(({ memberId, isOwner }) => {
    if (!custom) return base + (isOwner ? fee % people.length : 0)
    const amount = custom[memberId]
    requireValid(amount !== undefined && Number.isSafeInteger(amount) && amount >= 0, 'ระบุส่วนแบ่งของทุกคน')
    return amount
  })
  requireValid(
    !custom || (Object.keys(custom).length === people.length && shares.reduce((a, b) => a + b, 0) === fee),
    'ผลรวมส่วนแบ่งต้องเท่ากับค่าบริการ'
  )
  return shares
}

export function currentMonth(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit'
  }).format(now)
}

export function checkMonth(month: string) {
  requireValid(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month), 'ระบุเดือนและปีให้ถูกต้อง')
}

export function shift(month: string, step: number) {
  checkMonth(month)
  const date = new Date(month + '-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + step)
  const result = date.toISOString().slice(0, 7)
  checkMonth(result)
  return result
}

export function dueDate(month: string, day: number) {
  checkMonth(month)
  requireValid(Number.isInteger(day) && day >= 1 && day <= 31, 'วันครบกำหนดต้องเป็นจำนวนเต็ม 1–31')
  const last = new Date(month + '-01T00:00:00Z')
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  return month + '-' + String(Math.min(last.getUTCDate(), day)).padStart(2, '0')
}

export function thaiMonth(month: string) {
  return new Date(month + '-01T00:00:00Z').toLocaleDateString('th-TH', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Bangkok'
  })
}

export function todayBangkok(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })
}

export function thaiDate(date: string) {
  return Number(date.slice(-2)) + ' ' + thaiMonth(date.slice(0, 7))
}

export function total(amounts: number[]) {
  const result = amounts.reduce((sum, amount) => sum + amount, 0)
  requireValid(Number.isSafeInteger(result), 'ยอดรวมสูงเกินขอบเขตที่รองรับ')
  return result
}
