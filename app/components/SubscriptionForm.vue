<script setup lang="ts">
import { correctPeriod, previewCorrection } from '~/data/corrections'
import { ledger, type Snapshot } from '~/data/payments'
import { earliest, plan, saveSubscription, type Catalog, type Draft } from '~/data/subscriptions'
import {
  BillingError,
  currentMonth,
  money,
  requireValid,
  satang,
  split,
  thaiMonth,
  thaiDate
} from '~/domain/billing'

const props = defineProps<{ data: Catalog; id?: string; correction?: Snapshot }>()
const emit = defineEmits<{ close: [id?: string]; refresh: [] }>()
const service = props.data.services.find((s) => s.id === props.id)
const minimum = service ? earliest(props.data, service) : ''
const month = defineModel<string>('effective', { default: () => currentMonth() })
const name = ref(service?.name ?? '')
const fee = ref('')
const day = ref('')
const custom = ref(false)
const people = ref<Draft[]>([])
const amounts = ref<Record<string, string>>({})
const pending = ref(false)
const error = ref('')
const newName = ref('')
const revisions = props.data.configs.filter((c) => c.subscriptionId === props.id)
const selectedRevision = computed(() => revisions.findLast((c) => c.effectiveMonth <= month.value))
const next = computed(() => revisions.find((c) => c.effectiveMonth > month.value))
const future = props.data.periods.filter((p) => p.subscriptionId === props.id && p.month > currentMonth())
const available = computed(() =>
  props.data.members.filter((m) => !m.archivedAt && !people.value.some((p) => p.memberId === m.id))
)

const review = shallowRef<ReturnType<typeof previewCorrection>>()
const change = computed(() => ({
  day: Number(day.value),
  feeSatang: preview.value.feeSatang ?? 0,
  people: people.value,
  customShares: preview.value.customShares
}))

function loadPlan() {
  if (props.correction) {
    const bill = props.correction
    fee.value = money(bill.feeSatang)
    day.value = String(Number(bill.dueDate.slice(-2)))
    custom.value = bill.splitMode === 'custom'
    people.value = bill.items.map((i) => ({
      memberId: i.memberId,
      isOwner: i.isOwner,
      displayName: i.memberNameSnapshot
    }))
    amounts.value = Object.fromEntries(bill.items.map((i) => [i.memberId, money(i.shareSatang)]))
    return
  }
  if (!service) return
  const { config, people: roster } = plan(props.data, service.id, month.value)
  if (!config) return
  fee.value = money(config.feeSatang)
  day.value = String(config.billingDay)
  custom.value = config.splitMode === 'custom'
  people.value = roster.map(({ memberId, isOwner }) => ({
    memberId,
    isOwner,
    displayName: props.data.members.find((m) => m.id === memberId)!.displayName
  }))
  amounts.value = Object.fromEntries(
    Object.entries(config.customShares ?? {}).map(([id, n]) => [id, money(n)])
  )
}
watch(selectedRevision, loadPlan, { immediate: true })

function add(memberId: string, displayName: string, isNew = false) {
  people.value.push({ memberId, displayName, isNew, isOwner: !people.value.length })
  newName.value = ''
}

function addNew() {
  add(crypto.randomUUID(), newName.value.trim(), true)
}

function choose(id: string) {
  const person = available.value.find((m) => m.id === id)
  if (person) add(person.id, person.displayName)
}

const owner = computed({
  get: () => people.value.find((p) => p.isOwner)?.memberId ?? '',
  set: (id: string) => {
    for (const person of people.value) person.isOwner = person.memberId === id
  }
})
const ownerOptions = computed(() =>
  people.value.map((p, index) => ({
    value: p.memberId,
    label: p.displayName,
    index,
    duplicate: people.value.some((other) => other !== p && other.displayName === p.displayName)
  }))
)

const customTotal = computed(() => {
  if (!custom.value) return
  try {
    const sum = people.value.reduce((total, p) => total + satang(amounts.value[p.memberId] || '0'), 0)
    if (Number.isSafeInteger(sum)) return money(sum)
  } catch {
    // The preview reports invalid amounts.
  }
})

const preview = computed(() => {
  try {
    const feeSatang = satang(fee.value)
    const customShares = custom.value
      ? Object.fromEntries(people.value.map((p) => [p.memberId, satang(amounts.value[p.memberId] ?? '')]))
      : undefined
    return { feeSatang, customShares, shares: split(feeSatang, people.value, customShares) }
  } catch (e) {
    return { message: e instanceof BillingError ? e.message : 'ตรวจสอบส่วนแบ่ง' }
  }
})

async function save() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    const result = preview.value
    requireValid(result.shares, result.message ?? 'ตรวจสอบส่วนแบ่ง')
    requireValid(!newName.value.trim(), 'กดเพิ่มสมาชิกก่อนบันทึก')
    if (props.correction) {
      if (!review.value) {
        review.value = previewCorrection(await ledger(), props.correction.id, change.value)
        return
      }
      await correctPeriod(change.value, review.value)
      emit('close', props.correction.id)
      return
    }
    const id = await saveSubscription({
      previous: service,
      name: name.value,
      month: month.value,
      billingDay: Number(day.value),
      feeSatang: result.feeSatang,
      splitMode: custom.value ? 'custom' : 'equal',
      customShares: result.customShares,
      people: people.value
    })
    emit('close', id)
  } catch (e) {
    review.value = undefined
    if (props.correction && e instanceof BillingError) emit('refresh')
    error.value = e instanceof BillingError ? e.message : 'บันทึกไม่ได้ ตรวจสอบพื้นที่ว่างแล้วลองอีกครั้ง'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <form class="space-y-5" @submit.prevent="save">
    <h1 class="text-2xl font-bold">
      {{ correction ? 'แก้ไขรอบบิล' : service ? 'แก้ไขรายการ' : 'เพิ่มรายการ' }}
    </h1>
    <UCard>
      <div class="space-y-4">
        <p v-if="correction" class="wrap-anywhere">
          {{ correction.subscriptionNameSnapshot }} · {{ thaiMonth(correction.month) }}
        </p>
        <template v-else>
          <UFormField label="ชื่อบริการ"><UInput v-model="name" required /></UFormField>
          <MonthInput v-model="month" :label="service ? 'เดือนที่มีผล (พ.ศ.)' : 'เดือนเริ่มต้น (พ.ศ.)'" />
          <div v-if="service" class="space-y-2 text-sm text-muted">
            <p>เปลี่ยนได้ตั้งแต่ {{ thaiMonth(minimum) }} รอบที่สร้างแล้วจะคงเดิม ชื่อบริการเปลี่ยนทันที</p>
            <p v-if="future.length">
              รอบล่วงหน้าที่ล็อกไว้ {{ future.map((p) => thaiMonth(p.month)).join(' · ') }}
            </p>
            <p v-if="next">ตั้งแต่ {{ thaiMonth(next.effectiveMonth) }} จะใช้แผนถัดไปที่บันทึกไว้</p>
            <p v-if="revisions.length > 1">
              เมื่อข้ามช่วงแผน ระบบจะโหลดค่าของช่วงนั้นแทนค่าที่ยังไม่ได้บันทึก
            </p>
          </div>
          <p v-else class="text-sm text-muted">
            ระบบจะสร้างรอบบิลถึงเดือนปัจจุบัน หากเริ่มย้อนหลัง ต้องบันทึกการรับเงินเก่าเอง
          </p>
        </template>
        <UFormField label="ค่าบริการต่อเดือน (บาท)"
          ><UInput v-model="fee" inputmode="decimal" placeholder="0.00" required
        /></UFormField>
        <UFormField
          label="วันครบกำหนด (1–31)"
          :help="
            correction ? 'ระบุวันที่มีอยู่จริงในเดือนนี้' : 'เดือนที่มีวันน้อยกว่าจะใช้วันสุดท้ายของเดือน'
          "
        >
          <UInput v-model="day" inputmode="numeric" pattern="[0-9]{1,2}" required />
        </UFormField>
      </div>
    </UCard>
    <UCard>
      <div class="space-y-4">
        <h2 class="font-semibold">สมาชิกและส่วนแบ่ง · {{ people.length }} คน</h2>
        <USelect
          v-if="available.length"
          aria-label="เลือกสมาชิกเดิม"
          placeholder="เลือกสมาชิกเดิม"
          model-value=""
          :items="available.map((m) => ({ value: m.id, label: m.displayName + ' · ' + m.id.slice(0, 6) }))"
          @update:model-value="choose"
        />
        <div v-if="!correction" class="flex gap-2">
          <UInput
            v-model="newName"
            placeholder="ชื่อสมาชิกใหม่"
            aria-label="ชื่อสมาชิกใหม่"
            class="min-w-0 flex-1"
            @keydown.enter.prevent="newName.trim() && addNew()"
          />
          <UButton :disabled="!newName.trim()" @click="addNew()">เพิ่มสมาชิก</UButton>
        </div>
        <div class="segmented grid-cols-2">
          <UButton
            v-for="(label, i) in ['หารเท่ากัน', 'กำหนดเอง']"
            :key="label"
            variant="ghost"
            :aria-pressed="custom === !!i"
            @click="custom = !!i"
            >{{ label }}</UButton
          >
        </div>
        <p class="text-sm text-muted">
          เลือกเจ้าของ 1 คน{{ custom ? ' แล้วกรอกส่วนแบ่งทุกคนเป็นบาท' : ' เจ้าของรับเศษสตางค์จากการหาร' }}
        </p>
        <URadioGroup
          v-if="people.length"
          v-model="owner"
          :items="ownerOptions"
          aria-label="เจ้าของรายการ"
          size="lg"
          :ui="{
            item: 'relative border-b border-default pb-2',
            container: 'h-11',
            wrapper: 'min-w-0',
            label: 'flex min-h-11 items-center justify-between gap-2 pe-12 cursor-pointer'
          }"
        >
          <template #label="{ item }">
            <span class="wrap-anywhere"
              >{{ item.label }}
              <small v-if="item.duplicate" class="text-muted">{{ item.value.slice(0, 6) }}</small>
              <span v-if="item.value === owner" class="block text-sm text-primary">เจ้าของ · ส่วนของฉัน</span>
            </span>
            <span v-if="!custom && preview.shares" class="max-w-1/3 wrap-anywhere tabular-nums">
              {{ money(preview.shares[item.index]!) }}
            </span>
          </template>
          <template #description="{ item }">
            <UButton
              class="absolute end-0 top-0 size-11 justify-center"
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              :aria-label="'นำออก ' + item.label"
              @click="people.splice(item.index, 1)"
            />
            <UInput
              v-if="custom"
              v-model="amounts[item.value]"
              :aria-label="'ส่วนแบ่ง ' + item.label"
              inputmode="decimal"
              placeholder="ส่วนแบ่ง (บาท)"
              required
            />
          </template>
        </URadioGroup>
        <p v-if="customTotal && !preview.shares" class="wrap-anywhere">รวมส่วนแบ่ง {{ customTotal }} บาท</p>
        <p v-if="preview.shares" class="font-semibold text-primary wrap-anywhere">
          รวม {{ money(preview.feeSatang) }} บาท
        </p>
        <p v-else-if="fee" class="text-warning" role="status">{{ preview.message }}</p>
      </div>
    </UCard>
    <p v-if="error" role="alert" class="text-error">{{ error }}</p>
    <div class="flex justify-end gap-3">
      <UButton color="neutral" variant="ghost" :disabled="pending" @click="emit('close')">ยกเลิก</UButton>
      <UButton type="submit" :loading="pending">{{
        correction ? 'ตรวจสอบการแก้ไข' : 'บันทึกรายการ'
      }}</UButton>
    </div>
  </form>
  <UModal
    v-if="review"
    :open="true"
    :dismissible="!pending"
    :close="false"
    title="ยืนยันแก้ไขรอบบิล"
    :description="'เฉพาะ ' + thaiMonth(review.before.month) + ' แผนและรอบอื่นจะคงเดิม'"
    @update:open="review = undefined"
  >
    <template #body>
      <div
        v-for="(bill, index) in [review.before, review.after]"
        :key="index"
        class="mb-4 space-y-1 wrap-anywhere"
      >
        <h2 class="font-bold">{{ index ? 'หลังแก้ไข' : 'ก่อนแก้ไข' }} · {{ money(bill.feeSatang) }} บาท</h2>
        <p>
          ครบกำหนด {{ thaiDate(bill.dueDate) }} · {{ bill.splitMode === 'equal' ? 'หารเท่ากัน' : 'กำหนดเอง' }}
        </p>
        <p
          v-for="item in bill.items"
          :key="item.memberId"
          class="flex justify-between flex-wrap gap-1 text-sm"
        >
          <span
            >{{ item.memberNameSnapshot }} · {{ item.memberId.slice(0, 6) }}
            {{ item.isOwner ? '(เจ้าของ)' : '' }}</span
          >
          <span>{{ money(item.shareSatang) }} บาท</span>
        </p>
      </div>
    </template>
    <template #footer>
      <UButton class="min-h-11" variant="ghost" :disabled="pending" @click="review = undefined"
        >กลับไปแก้ไข</UButton
      >
      <UButton class="min-h-11" :loading="pending" @click="save">ยืนยันแก้ไข</UButton>
    </template>
  </UModal>
</template>
