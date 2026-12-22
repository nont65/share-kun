<script setup lang="ts">
import { ledger, summary, type Snapshot } from '~/data/payments'
import { BillingError, currentMonth, money } from '~/domain/billing'

type QuickPayment = { serviceId: string; memberId: string; label: string }
const quick = ref<QuickPayment>()
let pending: QuickPayment | undefined
const { data, error, refresh } = await useAsyncData('dashboard', () => ledger())
const month = useState('dashboard-month', () => currentMonth())
const view = computed(() => {
  if (!data.value) return
  try {
    const result = summary(data.value, month.value)
    const cards = result.bills.map((b) => ({
      ...b,
      stats: summary(data.value!, month.value, b.subscriptionId),
      unpaid: b.items.filter((i) => !i.isOwner && !i.activePaymentId && i.shareSatang > 0)
    }))
    return { ...result, cards }
  } catch (error) {
    if (error instanceof BillingError) return
    throw error
  }
})
// Let the select release its focus trap before opening the drawer.
function onCloseAutoFocus(event: Event) {
  if (!pending) return
  event.preventDefault()
  quick.value = pending
  pending = undefined
}

function startPayment(id: string, card: Snapshot) {
  const item = card.items.find((i) => i.id === id)
  if (item)
    pending = {
      serviceId: card.subscriptionId,
      memberId: item.memberId,
      label: item.memberNameSnapshot + ' · ' + card.subscriptionNameSnapshot
    }
}
</script>
<template>
  <div class="subscription-page space-y-5">
    <UAlert v-if="error || !view" color="error" title="สรุปยอดไม่ได้ ตรวจสอบข้อมูลและยอดรวมแล้วลองใหม่" />
    <EmptyState
      v-else-if="!data?.services.length"
      title="หน้าหลัก"
      icon="i-lucide-wallet"
      message="ยังไม่มีรายการแชร์ค่าใช้จ่าย"
    >
      <UButton to="/subscriptions?add=1" icon="i-lucide-plus" class="mt-4 px-5">เพิ่มรายการ</UButton>
    </EmptyState>
    <template v-else>
      <div class="flex items-center justify-between">
        <h1 class="text-2xl font-bold">หน้าหลัก</h1>
        <UButton variant="ghost" @click="month = currentMonth()">เดือนนี้</UButton>
      </div>
      <MonthInput v-model="month" label="เดือนที่สรุป (พ.ศ.)" />
      <UCard class="wrap-anywhere tabular-nums" :ui="{ body: 'p-0 sm:p-0' }">
        <div class="bg-(--brand-blue) p-5 text-white sm:p-6 dark:bg-blue-950">
          <dl>
            <dt class="text-sm font-medium">ค้างชำระเดือนนี้</dt>
            <dd class="mt-1 text-3xl font-bold sm:text-4xl">฿{{ money(view.outstanding) }}</dd>
          </dl>
          <dl class="mt-4 grid grid-cols-2 gap-3 border-t border-white/25 pt-4">
            <div class="flex flex-col">
              <dt class="grow text-sm text-balance">รับชำระสำหรับเดือนนี้</dt>
              <dd class="mt-1 text-lg font-semibold">฿{{ money(view.settled) }}</dd>
            </div>
            <div class="flex flex-col text-right">
              <dt class="grow text-sm">ยอดเรียกเก็บ</dt>
              <dd class="mt-1 text-lg font-semibold">฿{{ money(view.expected) }}</dd>
            </div>
          </dl>
        </div>
        <dl class="space-y-2 px-5 py-4 text-sm sm:px-6">
          <div
            v-for="[label, value] in [
              ['ยอดค้างเดือนก่อน', view.arrears],
              ['ค่าบริการตามรอบ', view.fee],
              ['ส่วนของฉัน', view.owner]
            ] as const"
            :key="label"
            class="flex flex-wrap justify-between gap-x-3"
          >
            <dt class="text-muted">{{ label }}</dt>
            <dd class="font-semibold">฿{{ money(value) }}</dd>
          </div>
          <div class="flex flex-wrap justify-between gap-x-3 border-t border-default pt-3 mt-3">
            <dt class="text-muted">ยอดรับเงินจริงตามวันที่รับเงิน</dt>
            <dd class="font-semibold text-primary">฿{{ money(view.cash) }}</dd>
          </div>
        </dl>
      </UCard>
      <p v-if="!view.cards.length">ยังไม่มีรอบบิลที่สร้างในเดือนนี้</p>
      <UCard v-for="card in view.cards" :key="card.id">
        <h2 class="font-bold text-lg wrap-anywhere">{{ card.subscriptionNameSnapshot }}</h2>
        <p class="text-sm text-muted wrap-anywhere">
          {{ card.items.length }} คน · ฿{{ money(card.feeSatang) }} ต่อเดือน
        </p>
        <template v-if="card.stats.count">
          <p class="my-3 flex flex-wrap justify-between gap-x-2 text-sm tabular-nums wrap-anywhere">
            <span>ชำระแล้ว {{ card.stats.paid }}/{{ card.stats.count }} คน</span>
            <span>฿{{ money(card.stats.settled) }} / ฿{{ money(card.stats.expected) }}</span>
          </p>
          <UProgress :model-value="card.stats.paid" :max="card.stats.count" aria-label="จำนวนคนที่ชำระแล้ว" />
          <p class="mt-2 text-sm wrap-anywhere">ค้างชำระ ฿{{ money(card.stats.outstanding) }}</p>
        </template>
        <p v-else>ไม่มียอดที่ต้องเรียกเก็บ</p>
        <div v-if="card.unpaid.length" class="mt-3">
          <USelect
            aria-label="เลือกสมาชิกเพื่อรับเงิน"
            placeholder="รับเงินจากสมาชิก…"
            model-value=""
            :content="{ onCloseAutoFocus }"
            :items="
              card.unpaid.map((i) => ({
                value: i.id,
                label: i.memberNameSnapshot + ' · ' + i.memberId.slice(0, 6) + ' · ฿' + money(i.shareSatang)
              }))
            "
            @update:model-value="startPayment($event, card)"
          />
        </div>
        <UButton
          class="mt-3"
          block
          trailing-icon="i-lucide-arrow-right"
          variant="soft"
          :to="{ path: '/subscriptions/' + card.subscriptionId, query: { month } }"
          >ดูรายละเอียด</UButton
        >
      </UCard>
      <PaymentDrawer
        v-if="quick && data"
        v-bind="quick"
        :data="data"
        :month="month"
        @close="quick = undefined"
        @refresh="refresh()"
      />
    </template>
  </div>
</template>
