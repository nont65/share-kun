<script setup lang="ts">
import {
  paymentOptions,
  recordPayment,
  reversePayment,
  receiptMonths,
  type Ledger,
  type Receipt
} from '~/data/payments'
import { BillingError, money, thaiDate, thaiMonth, todayBangkok, total } from '~/domain/billing'

const props = defineProps<{
  data: Ledger
  serviceId: string
  memberId: string
  month: string
  label: string
  receipt?: Receipt
}>()
const emit = defineEmits<{ close: []; refresh: [] }>()
const toast = useToast()
toast.clear()
const today = todayBangkok()
const date = ref(today)
const reversed = computed(
  () => props.receipt && props.data.receipts.find((r) => r.id === props.receipt?.id)?.reversedAt
)
const note = ref('')
const selected = ref([props.month])
const confirming = ref(false)
const pending = ref(false)
const error = ref('')
const trigger = document.activeElement
const months = ref<HTMLElement>()
function revealMonth() {
  months.value?.querySelector('[role="checkbox"][aria-checked="true"]')?.scrollIntoView({ block: 'nearest' })
}
const choices = computed(() => paymentOptions(props.data, props.serviceId, props.memberId))
const chosen = computed(() => choices.value.filter((c) => selected.value.includes(c.month)))
const amount = computed(() => {
  try {
    return total(chosen.value.map((c) => c.amount))
  } catch {
    return null
  }
})
const dirty = computed(
  () => note.value || date.value !== today || selected.value.length !== 1 || selected.value[0] !== props.month
)
function close() {
  if (pending.value || (dirty.value && !window.confirm('ปิดโดยไม่บันทึกการเปลี่ยนแปลงหรือไม่'))) return
  emit('close')
}
onBeforeRouteLeave(
  () => !pending.value && (!dirty.value || window.confirm('ออกโดยไม่บันทึกการเปลี่ยนแปลงหรือไม่'))
)
onUnmounted(() => {
  if (trigger instanceof HTMLElement) trigger.focus()
})

async function submit() {
  if (pending.value) return
  error.value = ''
  pending.value = true
  try {
    if (props.receipt) await reversePayment(props.receipt, note.value)
    else await recordPayment(props.serviceId, props.memberId, chosen.value, date.value, note.value)
    toast.add({ title: props.receipt ? 'ยกเลิกบันทึกรับเงินแล้ว' : 'บันทึกรับเงินแล้ว' })
    emit('close')
    emit('refresh')
  } catch (e) {
    if (e instanceof BillingError) {
      error.value = e.message
      selected.value = []
      confirming.value = false
      emit('refresh')
    } else error.value = 'บันทึกไม่ได้ ตรวจสอบพื้นที่ว่างแล้วลองอีกครั้ง'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <UDrawer
    :open="true"
    :dismissible="false"
    :handle="false"
    :title="receipt ? 'รายละเอียดการรับเงิน' : 'บันทึกรับเงิน'"
    :description="label"
    :ui="{ content: 'max-w-xl mx-auto wrap-anywhere', footer: 'pb-[max(1rem,env(safe-area-inset-bottom))]' }"
    @close:prevent="close"
    @after:enter="revealMonth"
  >
    <template #actions
      ><UButton
        icon="i-lucide-x"
        aria-label="ปิด"
        variant="ghost"
        class="size-11 justify-center"
        @click="close"
    /></template>
    <template #body>
      <div class="subscription-page space-y-3">
        <template v-if="receipt">
          <p>รับเมื่อ {{ thaiDate(receipt.receivedDate) }}</p>
          <p v-if="receipt.note">หมายเหตุ {{ receipt.note }}</p>
          <p
            v-for="line in receiptMonths(data, receipt)"
            :key="line.month"
            class="flex flex-wrap justify-between"
          >
            {{ thaiMonth(line.month) }} <span>{{ money(line.amount) }} บาท</span>
          </p>
          <p class="font-semibold">รวม {{ money(receipt.totalSatang) }} บาท</p>
          <template v-if="confirming">
            <UAlert
              color="warning"
              title="ทุกเดือนในบันทึกนี้จะกลับเป็นยอดค้าง การยกเลิกนี้ไม่มีการโอนเงินคืน"
            />
            <UInput v-model="note" placeholder="เหตุผล (ไม่บังคับ)" aria-label="เหตุผล" />
          </template>
        </template>
        <template v-else>
          <fieldset>
            <legend class="font-semibold">เลือกเดือนที่ชำระ</legend>
            <div class="max-h-[28dvh] overflow-y-auto" ref="months" data-vaul-no-drag>
              <UCheckboxGroup
                v-model="selected"
                aria-label="เดือนที่ชำระ"
                :items="choices.map((c) => ({ value: c.month, label: thaiMonth(c.month), amount: c.amount }))"
                :ui="{
                  fieldset: 'gap-y-0',
                  item: 'items-center border-b border-default',
                  label: 'flex min-h-12 items-center justify-between gap-2 cursor-pointer'
                }"
              >
                <template #label="{ item }">
                  <span>{{ item.label }}</span>
                  <span class="tabular-nums">{{ money(item.amount) }} บาท</span>
                </template>
              </UCheckboxGroup>
              <p v-if="!choices.length">ไม่มีเดือนที่รับเงินได้</p>
            </div>
          </fieldset>
          <p v-if="chosen.some((c) => !c.generated)" class="text-default text-sm">
            เมื่อยืนยัน ระบบจะสร้างและล็อกรอบที่เลือก การเปลี่ยนแผนจะเริ่มได้หลังรอบล่าสุดเท่านั้น
          </p>
          <UFormField label="วันที่รับเงิน" :help="date ? thaiDate(date) : ''">
            <UInput v-model="date" type="date" :max="today" required />
          </UFormField>
          <UInput v-model="note" aria-label="หมายเหตุ" placeholder="หมายเหตุ (ไม่บังคับ)" />
        </template>
      </div>
    </template>
    <template #footer>
      <p v-if="error" role="alert" class="text-error">{{ error }}</p>
      <template v-if="receipt">
        <UButton
          v-if="!confirming"
          :disabled="!!reversed"
          block
          color="error"
          variant="soft"
          class="min-h-11"
          @click="confirming = true"
          >ยกเลิกบันทึกรับเงิน</UButton
        >
        <UButton v-else block color="error" class="min-h-11" :loading="pending" @click="submit"
          >ยืนยันยกเลิกทุกเดือนในบันทึกนี้</UButton
        >
      </template>
      <template v-else>
        <p class="font-bold" aria-live="polite">
          ยอดรับชำระ {{ amount === null ? 'สูงเกินขอบเขต' : money(amount) + ' บาท' }}
        </p>
        <UButton
          block
          class="min-h-11"
          :loading="pending"
          :disabled="!amount || !date || date > today"
          @click="submit"
          >ยืนยันรับเงิน</UButton
        >
      </template>
    </template>
  </UDrawer>
</template>
