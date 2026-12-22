<script setup lang="ts">
import { themePreference, type Theme } from '~/data/theme'

const version = useRuntimeConfig().public.appVersion
const mode = useColorMode()
const options = [
  { value: 'system', label: 'ตามระบบ', icon: 'i-lucide-monitor' },
  { value: 'light', label: 'สว่าง', icon: 'i-lucide-sun' },
  { value: 'dark', label: 'มืด', icon: 'i-lucide-moon' }
] satisfies { value: Theme, label: string, icon: string }[]
</script>

<template>
  <h1 class="mb-5 text-2xl font-bold">ตั้งค่า</h1>
  <UCard class="rounded-3xl">
    <fieldset>
      <legend class="mb-4 text-lg font-semibold">ธีม</legend>
      <div class="segmented grid-cols-3">
        <UButton
          v-for="option in options" :key="option.value"
          :aria-pressed="themePreference(mode) === option.value"
          variant="ghost"
          :icon="option.icon" class="flex-col sm:flex-row"
          @click="mode.preference = option.value"
        >
          {{ option.label }}
        </UButton>
      </div>
    </fieldset>
    <USeparator class="my-6" />
    <h2 class="mb-2 text-lg font-semibold">ข้อมูลในเครื่อง</h2>
    <p class="leading-7 text-muted">
      ข้อมูลเก็บไว้เฉพาะในเบราว์เซอร์นี้สำหรับที่อยู่เว็บไซต์นี้ ไม่มีการซิงก์อัตโนมัติ
      การล้างข้อมูลเว็บไซต์อาจทำให้รายการหายได้
    </p>
  </UCard>
  <BackupPanel />
  <p v-if="!$pwa?.isPWAInstalled" class="mt-5 text-sm text-muted">หากเบราว์เซอร์รองรับ ให้เปิดเมนูหรือปุ่มแชร์ แล้วเลือก “ติดตั้งแอป” หรือ “เพิ่มไปยังหน้าจอโฮม”</p>
  <p class="mt-6 text-center text-sm text-muted">Share กัน รุ่น {{ version }}</p>
</template>
