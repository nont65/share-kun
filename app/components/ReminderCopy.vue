<script setup lang="ts">
import type { Snapshot } from '~/data/payments'
import { reminder, unpaid } from '~/domain/history'
const props = defineProps<{ bill: Snapshot; bills: Snapshot[] }>()
const open = ref(false)
const member = ref('')
const includePrior = ref(false)
const text = ref('')
const feedback = ref('')
const field = useTemplateRef('field')
const choices = computed(() => {
  const bills = includePrior.value
    ? props.bills.filter((b) => b.subscriptionId === props.bill.subscriptionId && b.month <= props.bill.month)
    : [props.bill]
  return [...new Map(bills.flatMap((b) => unpaid(b)).map((i) => [i.memberId, i])).values()]
})
watch([open, member, includePrior], () => {
  if (!open.value) return
  if (!choices.value.some((i) => i.memberId === member.value)) member.value = ''
  feedback.value = ''
  try {
    text.value = reminder(props.bill, props.bills, member.value, includePrior.value)
  } catch {
    text.value = ''
    feedback.value = 'ยอดรวมสูงเกินขอบเขต กรุณาเลือกสมาชิกแยกคน'
  }
})
async function copy() {
  try {
    await navigator.clipboard.writeText(text.value)
    feedback.value = 'คัดลอกแล้ว'
  } catch {
    field.value?.textareaRef?.focus()
    field.value?.textareaRef?.select()
    feedback.value = 'คัดลอกอัตโนมัติไม่ได้ กรุณาคัดลอกข้อความที่เลือกไว้'
  }
}
</script>
<template>
  <UModal
    v-model:open="open"
    title="ข้อความแจ้งยอด"
    description="แก้ไขข้อความก่อนคัดลอกได้ ไม่มีการส่งอัตโนมัติ"
    :close="false"
  >
    <UButton class="min-h-11" variant="soft" icon="i-lucide-copy">คัดลอกข้อความแจ้งยอด</UButton>
    <template #body>
      <USelect
        aria-label="ผู้รับข้อความ"
        :model-value="member || 'all'"
        :items="[
          { value: 'all', label: 'ทั้งกลุ่ม' },
          ...choices.map((i) => ({
            value: i.memberId,
            label: i.memberNameSnapshot + ' · ' + i.memberId.slice(0, 6)
          }))
        ]"
        @update:model-value="member = $event === 'all' ? '' : $event"
      />
      <UCheckbox
        v-model="includePrior"
        label="รวมยอดค้างเดือนก่อน"
        size="lg"
        :ui="{ root: 'items-center', label: 'flex min-h-12 items-center cursor-pointer' }"
      />
      <UTextarea
        ref="field"
        v-model="text"
        :rows="7"
        aria-label="ข้อความแจ้งยอด"
        @update:model-value="feedback = ''"
      />
      <p role="status">{{ feedback }}</p>
    </template>
    <template #footer
      ><UButton variant="ghost" class="min-h-11" @click="open = false">ปิด</UButton
      ><UButton class="min-h-11" :disabled="!text.trim()" @click="copy">คัดลอกข้อความ</UButton></template
    >
  </UModal>
</template>
