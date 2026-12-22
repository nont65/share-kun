<script setup lang="ts">
import { ledger, receiptMonths, type Receipt } from '~/data/payments'
import { currentMonth, money, thaiDate, thaiMonth } from '~/domain/billing'
import { historyFor, statusText } from '~/domain/history'

const { data, error, refresh } = await useAsyncData('history', () => ledger())
const query = useRoute().query
const month = ref(
  typeof query.month === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(query.month)
    ? query.month
    : currentMonth()
)
const service = ref(data.value?.services.find((s) => s.id === query.service)?.id ?? '')
const member = ref(data.value?.members.find((m) => m.id === query.member)?.id ?? '')
const payments = ref(false)
const selected = shallowRef<Receipt>()
const history = computed(() => {
  if (!data.value) return
  try {
    return historyFor(data.value, month.value, service.value, member.value)
  } catch {
    return
  }
})
const prices = computed(
  () => data.value?.bills.filter((b) => b.subscriptionId === service.value).reverse() ?? []
)
function receiptLabel(receipt: Receipt) {
  const first = receipt.allocations[0]!
  const bill = data.value!.bills.find((b) => b.items.some((i) => i.id === first.billingItemId))!
  const item = bill.items.find((i) => i.id === first.billingItemId)!
  return item.memberNameSnapshot + ' · ' + bill.subscriptionNameSnapshot
}
</script>
<template>
  <div class="subscription-page space-y-5 wrap-anywhere">
    <h1 class="text-2xl font-bold">ประวัติ</h1>
    <UAlert v-if="error || !data" color="error" title="อ่านประวัติไม่ได้ กรุณาโหลดหน้าใหม่" />
    <template v-else>
      <div class="segmented grid-cols-2">
        <UButton
          v-for="(label, n) in ['รายเดือน', 'รับเงิน']"
          :key="label"
          :aria-pressed="payments === !!n"
          variant="ghost"
          @click="payments = !!n"
          >{{ label }}</UButton
        >
      </div>
      <MonthInput v-model="month" :label="payments ? 'เดือนที่รับเงิน (พ.ศ.)' : 'เดือนของรอบบิล (พ.ศ.)'" />
      <div class="grid sm:grid-cols-2 gap-2">
        <USelect
          aria-label="กรองตามบริการ"
          :model-value="service || 'all'"
          :items="[
            { value: 'all', label: 'ทุกบริการ' },
            ...data.services.map((s) => ({ value: s.id, label: s.name + ' · ' + s.id.slice(0, 6) }))
          ]"
          @update:model-value="service = $event === 'all' ? '' : $event"
        />
        <USelect
          aria-label="กรองตามสมาชิก"
          :model-value="member || 'all'"
          :items="[
            { value: 'all', label: 'ทุกคน' },
            ...data.members.map((m) => ({ value: m.id, label: m.displayName + ' · ' + m.id.slice(0, 6) }))
          ]"
          @update:model-value="member = $event === 'all' ? '' : $event"
        />
      </div>
      <UAlert v-if="!history" color="warning" title="ยอดรวมสูงเกินขอบเขต ลองกรองตามบริการหรือสมาชิก" />
      <template v-else-if="payments">
        <UCard>
          <p>ยอดรับเงินจริงตามวันที่รับเงิน</p>
          <p class="text-2xl font-bold text-primary">{{ money(history.cash) }} บาท</p>
          <p class="text-sm text-muted">ไม่รวมรายการที่ยกเลิก</p>
        </UCard>
        <p v-if="!history.receipts.length">ไม่พบการรับเงินในเดือนนี้ตามตัวกรอง</p>
        <UCard v-for="r in history.receipts" :key="r.id">
          <div class="space-y-2">
            <h2 class="font-semibold">{{ receiptLabel(r) }}</h2>
            <p>{{ thaiDate(r.receivedDate) }} · {{ money(r.totalSatang) }} บาท</p>
            <p v-for="line in receiptMonths(data, r)" :key="line.month" class="text-sm text-muted">
              {{ thaiMonth(line.month) }} · {{ money(line.amount) }} บาท
            </p>
            <p v-if="r.note">หมายเหตุ {{ r.note }}</p>
            <template v-if="r.reversedAt">
              <UBadge variant="soft" color="warning">ยกเลิกแล้ว</UBadge>
              <p class="text-sm">
                {{ new Date(r.reversedAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) }}
                {{ r.reversalReason }}
              </p>
            </template>
            <UButton v-else variant="soft" @click="selected = r">ดูบันทึก</UButton>
          </div>
        </UCard>
        <PaymentDrawer
          v-if="selected"
          :data="data"
          :receipt="selected"
          :month="month"
          :member-id="selected.memberId"
          :service-id="selected.subscriptionId"
          :label="receiptLabel(selected)"
          @close="selected = undefined"
          @refresh="refresh()"
        />
      </template>
      <template v-else>
        <details v-if="prices.length" class="rounded-xl bg-default px-4 border border-default">
          <summary class="py-3 cursor-pointer">
            ราคาที่บันทึกล่าสุด {{ money(prices[0]!.feeSatang) }} บาท · {{ thaiMonth(prices[0]!.month) }}
          </summary>
          <div class="max-h-64 overflow-auto pb-3">
            <p v-for="price in prices" :key="price.id">
              {{ thaiMonth(price.month) }} · {{ money(price.feeSatang) }} บาท
              {{ price.correctedAt ? '(แก้ไขแล้ว)' : '' }}
            </p>
          </div>
        </details>
        <p v-if="history.arrears" class="font-semibold">ยอดค้างเดือนก่อน {{ money(history.arrears) }} บาท</p>
        <p v-if="!history.current.length">ไม่พบรอบบิลในเดือนนี้ตามตัวกรอง</p>
        <UCard v-for="bill in history.current" :key="bill.id">
          <div class="space-y-3">
            <h2 class="font-semibold">
              {{ bill.subscriptionNameSnapshot }} · {{ money(bill.feeSatang) }} บาท
            </h2>
            <p class="text-sm text-muted">
              ครบกำหนด {{ thaiDate(bill.dueDate) }} ·
              {{ bill.splitMode === 'equal' ? 'หารเท่ากัน' : 'กำหนดเอง' }}
            </p>
            <p v-if="bill.correctedAt" class="text-sm">
              แก้ไขรอบบิลเมื่อ
              {{ new Date(bill.correctedAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) }}
            </p>
            <div
              v-for="item in bill.items.filter((i) => !member || i.memberId === member)"
              :key="item.id"
              class="flex flex-wrap justify-between gap-2 border-t border-default pt-3"
            >
              <span
                >{{ item.memberNameSnapshot }}
                <small
                  v-if="
                    bill.items.some(
                      (i) => i.id !== item.id && i.memberNameSnapshot === item.memberNameSnapshot
                    )
                  "
                  >{{ item.memberId.slice(0, 6) }}</small
                >
                <span class="block text-sm" :class="item.activePaymentId ? 'text-primary' : 'text-muted'">{{
                  statusText(item, bill.dueDate)
                }}</span>
              </span>
              <span>{{ money(item.shareSatang) }} บาท</span>
            </div>
            <UButton
              variant="soft"
              :to="{
                path: '/subscriptions/' + bill.subscriptionId,
                query: { month, service, member, history: '1' }
              }"
              >ดูรายละเอียด</UButton
            >
          </div>
        </UCard>
      </template>
    </template>
  </div>
</template>
