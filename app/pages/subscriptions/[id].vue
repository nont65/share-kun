<script setup lang="ts">
import { ledger, billAt, summary, type Receipt } from '~/data/payments'
import { hasReceipts } from '~/data/corrections'
import { active, archive, earliest } from '~/data/subscriptions'
import { BillingError, currentMonth, money, shift, thaiMonth, todayBangkok } from '~/domain/billing'

const toast = useToast()
const id = String(useRoute().params.id)
const { data, error, refresh } = await useAsyncData('detail-' + id, () => ledger())
const route = useRoute()
const correcting = ref(false)
const payment = shallowRef<{ memberId: string; label: string; receipt?: Receipt }>()
const service = computed(() => data.value?.services.find((s) => s.id === id))
const today = currentMonth()
const month = ref(today)
if (service.value) {
  const { startMonth, endMonthExclusive } = service.value
  if (startMonth > today) month.value = startMonth
  if (endMonthExclusive && endMonthExclusive <= today && endMonthExclusive > startMonth)
    month.value = shift(endMonthExclusive, -1)
}
if (typeof route.query.month === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(route.query.month))
  month.value = route.query.month
const minimum = computed(() => (service.value ? earliest(data.value!, service.value) : ''))
const editing = ref(false)
const editMonth = ref('')
const confirming = ref(false)
const busy = ref(false)
const end = ref(minimum.value)
const message = ref('')
const scheduled = computed(() =>
  data.value?.configs.filter(
    (c) =>
      c.subscriptionId === id &&
      c.effectiveMonth > today &&
      service.value &&
      active(service.value, c.effectiveMonth)
  )
)
const period = computed(() => data.value && billAt(data.value, id, month.value))
const saved = computed(() => (period.value && 'id' in period.value ? period.value : undefined))
const stats = computed(() => {
  if (!data.value) return
  try {
    return summary(data.value, month.value, id)
  } catch (e) {
    if (!(e instanceof BillingError)) throw e
  }
})
const locked = computed(() => !!(data.value && saved.value && hasReceipts(data.value, saved.value)))
const selectedItems = computed(() =>
  period.value?.items.map((i) => ({
    ...i,
    receipt:
      'activePaymentId' in i && i.activePaymentId
        ? data.value?.receipts.find((r) => r.id === i.activePaymentId)
        : undefined
  }))
)
function openPayment(memberId: string, name: string, receipt?: Receipt) {
  payment.value = { memberId, label: name + ' · ' + period.value?.subscriptionNameSnapshot, receipt }
}
async function closeCorrection(changed?: string) {
  correcting.value = false
  if (changed) {
    await refresh()
    toast.add({ title: 'แก้ไขรอบบิลแล้ว' })
  }
}

function editPlan() {
  if (!service.value) return
  editMonth.value =
    month.value >= minimum.value && active(service.value, month.value) ? month.value : minimum.value
  editing.value = true
}

async function close(saved?: string) {
  if (saved) {
    await refresh()
    month.value = editMonth.value
    toast.add({ title: 'บันทึกรายการแล้ว' })
  }
  editing.value = false
}

async function confirmArchive() {
  if (!service.value || busy.value) return
  busy.value = true
  try {
    await archive(service.value, end.value)
    confirming.value = false
    await refresh()
  } catch (e) {
    message.value = e instanceof BillingError ? e.message : 'เก็บถาวรไม่ได้ กรุณาลองใหม่'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="subscription-page space-y-5">
    <NuxtLink
      v-if="!editing && !correcting && route.query.month && !route.query.history"
      to="/"
      class="inline-flex items-center gap-1 text-primary"
    >
      <UIcon name="i-lucide-arrow-left" /> หน้าหลัก
    </NuxtLink>
    <NuxtLink
      v-else-if="!editing && !correcting && route.query.history"
      :to="{
        path: '/history',
        query: { month: route.query.month, service: route.query.service, member: route.query.member }
      }"
      class="inline-flex items-center gap-1 text-primary"
    >
      <UIcon name="i-lucide-arrow-left" /> ประวัติ
    </NuxtLink>
    <NuxtLink
      v-else-if="!editing && !correcting"
      to="/subscriptions"
      class="inline-flex items-center gap-1 text-primary"
    >
      <UIcon name="i-lucide-arrow-left" /> รายการทั้งหมด
    </NuxtLink>
    <UAlert
      v-if="error || !service || !data"
      color="warning"
      title="ไม่พบรายการในเบราว์เซอร์นี้ ลองเปิดรายการทั้งหมดอีกครั้ง"
    />
    <SubscriptionForm
      v-else-if="correcting && saved"
      :data="data"
      :correction="saved"
      @close="closeCorrection"
      @refresh="refresh()"
    />
    <SubscriptionForm
      v-else-if="editing"
      :id="id"
      :data="data"
      v-model:effective="editMonth"
      @close="close"
    />
    <template v-else>
      <h1 class="text-2xl font-bold wrap-anywhere">{{ service.name }}</h1>
      <p class="text-sm text-muted">
        เริ่ม {{ thaiMonth(service.startMonth) }}
        <span v-if="service.endMonthExclusive">
          · สิ้นสุดตั้งแต่ {{ thaiMonth(service.endMonthExclusive) }}</span
        >
      </p>
      <MonthInput v-model="month" label="รอบบิล (พ.ศ.)" />
      <UAlert v-if="!stats" color="error" title="สรุปยอดไม่ได้ กรุณาตรวจสอบข้อมูลและยอดรวม" />
      <UCard v-if="period">
        <div class="space-y-3">
          <UBadge variant="soft">{{ saved ? 'สร้างรอบบิลแล้ว' : 'ตัวอย่าง · ยังไม่สร้างรอบบิล' }}</UBadge>
          <h2 class="wrap-anywhere font-semibold">
            {{ period.subscriptionNameSnapshot }} · {{ thaiMonth(month) }}
          </h2>
          <p class="wrap-anywhere text-2xl font-bold text-primary">{{ money(period.feeSatang) }} บาท</p>
          <p class="text-sm text-muted">
            ครบกำหนด {{ Number(period.dueDate.slice(-2)) }} {{ thaiMonth(month) }} ·
            {{ period.splitMode === 'equal' ? 'หารเท่ากัน' : 'กำหนดเอง' }}
          </p>
          <p v-if="saved?.correctedAt" class="text-sm">แก้ไขรอบบิลแล้ว</p>
          <div v-if="saved && stats" class="rounded-xl bg-elevated p-3 text-sm space-y-1 wrap-anywhere">
            <p>ส่วนของฉัน {{ money(stats.owner) }} บาท</p>
            <p>ยอดเรียกเก็บ {{ money(stats.expected) }} บาท</p>
            <p>รับชำระแล้ว {{ money(stats.settled) }} บาท</p>
            <p class="font-semibold">ค้างชำระเดือนนี้ {{ money(stats.outstanding) }} บาท</p>
          </div>
          <div
            v-for="item in selectedItems"
            :key="item.memberId"
            class="flex flex-wrap items-center justify-between gap-2 border-t border-default pt-3"
          >
            <div class="wrap-anywhere">
              {{ item.memberNameSnapshot }}
              <small
                v-if="
                  selectedItems?.some(
                    (other) =>
                      other.memberId !== item.memberId && other.memberNameSnapshot === item.memberNameSnapshot
                  )
                "
                class="text-muted"
                >{{ item.memberId.slice(0, 6) }}</small
              >
              <p v-if="item.isOwner" class="text-sm text-primary">ส่วนของฉัน</p>
              <p v-else-if="!item.shareSatang" class="text-sm text-muted">ไม่ต้องชำระ</p>
              <p v-else-if="item.receipt" class="text-primary text-sm">ชำระแล้ว</p>
              <p v-else-if="saved && todayBangkok() > period.dueDate" class="text-error text-sm">เกินกำหนด</p>
              <p v-else-if="saved" class="text-warning text-sm">ยังไม่ชำระ</p>
            </div>
            <span class="tabular-nums wrap-anywhere">{{ money(item.shareSatang) }} บาท</span>
            <UButton
              v-if="!item.isOwner && item.shareSatang && month <= shift(today, 12)"
              :variant="item.receipt ? 'ghost' : 'soft'"
              @click="openPayment(item.memberId, item.memberNameSnapshot, item.receipt)"
            >
              {{ item.receipt ? 'ดูบันทึก' : 'รับเงิน' }}
            </UButton>
          </div>
          <p v-if="month > shift(today, 12)" class="text-sm text-muted">
            รับเงินล่วงหน้าได้ถึง {{ thaiMonth(shift(today, 12)) }}
          </p>
        </div>
      </UCard>
      <p v-else>
        {{ month < service.startMonth ? 'ยังไม่ถึงเดือนเริ่มต้น' : 'รายการสิ้นสุดแล้วในเดือนนี้' }}
      </p>
      <p v-if="stats?.arrears" class="wrap-anywhere">ยอดค้างเดือนก่อน {{ money(stats.arrears) }} บาท</p>
      <div class="flex flex-wrap gap-2">
        <ReminderCopy
          v-if="saved && (stats?.outstanding || stats?.arrears)"
          :key="saved.id"
          :bill="saved"
          :bills="data.bills"
        />
        <UButton variant="ghost" :to="{ path: '/history', query: { service: id, month } }">ดูประวัติ</UButton>
      </div>
      <p v-if="locked" class="text-sm text-muted">
        แก้ไขรอบบิลไม่ได้เพราะมีประวัติรับเงิน แม้จะยกเลิกบันทึกแล้ว
      </p>
      <UButton v-else-if="saved" variant="outline" @click="correcting = true">แก้ไขรอบบิล</UButton>
      <PaymentDrawer
        v-if="payment"
        v-bind="payment"
        :data="data"
        :service-id="id"
        :month="month"
        @close="payment = undefined"
        @refresh="refresh()"
      />
      <div v-if="scheduled?.length" class="space-y-2">
        <h2 class="font-semibold">แผนล่วงหน้า</h2>
        <UButton
          v-for="c in scheduled"
          :key="c.id"
          variant="soft"
          class="mr-2 whitespace-normal wrap-anywhere"
          @click="month = c.effectiveMonth"
        >
          {{ thaiMonth(c.effectiveMonth) }} · {{ money(c.feeSatang) }} บาท
        </UButton>
      </div>
      <div v-if="!confirming" class="flex flex-wrap gap-2">
        <UButton v-if="!service.endMonthExclusive || minimum < service.endMonthExclusive" @click="editPlan"
          >แก้ไขรายการ</UButton
        >
        <UButton v-if="!service.endMonthExclusive" variant="ghost" color="neutral" @click="confirming = true"
          >เก็บถาวร</UButton
        >
      </div>
      <UCard v-else>
        <form class="space-y-4" @submit.prevent="confirmArchive">
          <MonthInput v-model="end" label="เดือนที่หยุดสร้างรอบบิล (พ.ศ.)" />
          <p>
            เลือกได้ตั้งแต่ {{ thaiMonth(minimum) }} รอบที่สร้างแล้วจะยังอยู่ และจะไม่มีรอบใหม่ตั้งแต่
            {{ thaiMonth(end) }} เป็นต้นไป
          </p>
          <p v-if="message" role="alert" class="text-error">{{ message }}</p>
          <UButton type="submit" color="error" :loading="busy">ยืนยันเก็บถาวร</UButton>
          <UButton variant="ghost" @click="confirming = false">ยกเลิก</UButton>
        </form>
      </UCard>
    </template>
  </div>
</template>
