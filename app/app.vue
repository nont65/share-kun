<script setup lang="ts">
import { ensurePeriods } from '~/data/subscriptions'
import { db } from '~/data/database'

const status = ref<'loading' | 'ready' | 'error'>('loading')
const base = useRuntimeConfig().app.baseURL

async function initialize() {
  status.value = 'loading'
  try {
    await db.open()
    await ensurePeriods()
    status.value = 'ready'
    void navigator.storage?.persist?.().catch(() => false)
  } catch {
    status.value = 'error'
  }
}

onMounted(initialize)
</script>

<template>
  <UApp :toaster="{ position: 'top-center', duration: 2400 }">
    <VitePwaManifest />
    <header class="border-b border-default bg-default pt-[env(safe-area-inset-top)]">
      <div class="mx-auto flex max-w-3xl items-center gap-3 px-5 py-4">
        <img :src="base + 'mark.svg'" alt="" width="38" height="38">
        <span class="text-xl font-bold">Share <span class="text-primary">กัน</span></span>
      </div>
    </header>
    <main class="mx-auto max-w-3xl px-5 pt-8 pb-[calc(7rem+env(safe-area-inset-bottom))]">
      <p v-if="status === 'loading'" role="status">กำลังเปิดข้อมูลในเครื่อง…</p>
      <UAlert
        v-else-if="status === 'error'"
        color="error" variant="soft" role="alert"
        title="เปิดข้อมูลหรือสร้างรอบบิลไม่ได้"
        description="ตรวจสอบสิทธิ์การเก็บข้อมูลเว็บไซต์และพื้นที่ว่างในเครื่อง แล้วลองอีกครั้ง หากยังพบปัญหาอย่าล้างข้อมูลเว็บไซต์"
      >
        <template #actions>
          <UButton color="error" class="min-h-11" @click="initialize">ลองอีกครั้ง</UButton>
        </template>
      </UAlert>
      <NuxtPage v-else />
    </main>
    <LayoutBottomNav />
  </UApp>
</template>
