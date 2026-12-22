<script setup lang="ts">
import { shift } from '~/domain/billing'

const month = defineModel<string>({ required: true })
defineProps<{ label: string }>()
const months = Array.from({ length: 12 }, (_, i) => {
  const value = String(i + 1).padStart(2, '0')
  const date = new Date(Date.UTC(2024, i, 1))
  return {
    value,
    label: date.toLocaleDateString('th-TH', { month: 'long', timeZone: 'UTC' }),
    short: date.toLocaleDateString('th-TH', { month: 'short', timeZone: 'UTC' })
  }
})
const selectedMonth = computed({
  get: () => month.value.slice(5),
  set: (value: string) => {
    month.value = month.value.slice(0, 5) + value
  }
})
const year = ref(String(Number(month.value.slice(0, 4)) + 543))
watch(month, (value) => {
  year.value = String(Number(value.slice(0, 4)) + 543)
})

function setYear() {
  const y = Number(year.value) - 543
  if (Number.isInteger(y) && y >= 1000 && y <= 9999) month.value = y + month.value.slice(4)
}
</script>

<template>
  <fieldset class="min-w-0">
    <legend class="mb-2 text-sm font-medium">{{ label }}</legend>
    <div class="@container grid grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)_44px] items-center gap-1.5">
      <UButton
        variant="soft"
        class="size-11 justify-center rounded-xl"
        icon="i-lucide-chevron-left"
        aria-label="เดือนก่อน"
        :disabled="month === '1000-01'"
        @click="month = shift(month, -1)"
      />
      <USelect
        v-model="selectedMonth"
        :items="months"
        :aria-label="label"
        class="justify-center ps-2 pe-6 text-base"
        :ui="{ value: 'w-full text-center', trailing: 'pe-1', content: 'min-w-40' }"
      >
        <template #default="{ item }">
          <span class="@min-[350px]:hidden">{{ item?.short }}</span>
          <span class="hidden @min-[350px]:inline">{{ item?.label }}</span>
        </template>
      </USelect>
      <UInput
        v-model="year"
        aria-label="ปี พ.ศ."
        type="number"
        inputmode="numeric"
        min="1543"
        max="10542"
        required
        :ui="{
          base: 'px-1 text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none'
        }"
        @change="setYear"
      />
      <UButton
        variant="soft"
        class="size-11 justify-center rounded-xl"
        icon="i-lucide-chevron-right"
        aria-label="เดือนถัดไป"
        :disabled="month === '9999-12'"
        @click="month = shift(month, 1)"
      />
    </div>
  </fieldset>
</template>
