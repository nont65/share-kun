<script setup lang="ts">
import { exportBackup, restoreBackup, restorePreview } from '~/data/backup'
import { db, readSetting, writeSetting } from '~/data/database'
import { themePreference } from '~/data/theme'
import { BillingError, todayBangkok } from '~/domain/billing'

const mode = useColorMode()
const last = ref<string>()
const message = ref('')
const failed = ref(false)
const busy = ref(false)
const preview = shallowRef<Awaited<ReturnType<typeof restorePreview>>>()
const filename = ref('')
const due = ref(false)
const format = (value: string) =>
  new Date(value).toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'medium',
    timeStyle: 'short'
  })
onMounted(async () => {
  try {
    last.value = await readSetting('lastBackupAt')
    const reference = last.value ?? (await db.subscriptions.toArray()).map((s) => s.createdAt).sort()[0]
    due.value = !!reference && Date.now() - Date.parse(reference) >= 30 * 86400000
  } catch {
    failed.value = true
    message.value = 'อ่านวันที่สำรองล่าสุดไม่ได้'
  }
})

async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  failed.value = false
  message.value = ''
  try {
    await task()
  } catch (e) {
    preview.value = undefined
    failed.value = true
    message.value =
      e instanceof BillingError ? e.message : 'ดำเนินการไม่ได้ ตรวจสอบไฟล์และพื้นที่ว่างแล้วลองอีกครั้ง'
  } finally {
    busy.value = false
  }
}
function download() {
  return run(async () => {
    const file = await exportBackup(themePreference(mode))
    file.data.settings = file.data.settings.filter((s) => s.key !== 'lastBackupAt')
    file.data.settings.push({ key: 'lastBackupAt', value: file.exportedAt })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }))
    link.download = 'share-kan-backup-' + todayBangkok() + '-' + Date.now() + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    await writeSetting({ key: 'lastBackupAt', value: file.exportedAt })
    last.value = file.exportedAt
    due.value = false
    message.value = 'สร้างไฟล์แล้ว กรุณาตรวจสอบว่าเก็บไฟล์ไว้เรียบร้อย'
  })
}
function selectFile(file: File | null | undefined) {
  if (!file) return
  return run(async () => {
    filename.value = file.name
    preview.value = await restorePreview(await file.text())
  })
}
function restore() {
  return run(async () => {
    if (!preview.value) return
    const preference = await restoreBackup(preview.value)
    preview.value = undefined
    mode.preference = preference
    await nextTick()
    window.location.reload()
  })
}
</script>
<template>
  <UCard class="mt-5 rounded-3xl">
    <div class="space-y-4 wrap-anywhere">
      <h2 class="font-semibold text-lg">สำรองและกู้คืนข้อมูล</h2>
      <p class="text-sm text-muted">
        {{ last ? 'สร้างไฟล์ล่าสุด ' + format(last) : 'ยังไม่มีบันทึกการสร้างไฟล์สำรอง' }}
      </p>
      <UAlert
        v-if="due"
        color="warning"
        variant="soft"
        title="ผ่านไปอย่างน้อย 30 วันแล้ว ควรสำรองข้อมูลอีกครั้ง"
      />
      <p>ไฟล์ JSON มีชื่อสมาชิกและข้อมูลการรับเงิน ไม่ได้เข้ารหัส โปรดเก็บไว้ในที่ส่วนตัว</p>
      <div class="flex flex-wrap gap-3">
        <UButton class="min-h-11" icon="i-lucide-download" :disabled="busy" @click="download"
          >สำรองข้อมูล JSON</UButton
        >
        <UFileUpload
          v-slot="{ open }"
          accept=".json,application/json"
          aria-label="เลือกไฟล์สำรอง"
          :disabled="busy"
          :preview="false"
          reset
          @update:model-value="selectFile"
        >
          <UButton class="min-h-11" variant="outline" :disabled="busy" @click="open()">กู้คืนจากไฟล์</UButton>
        </UFileUpload>
      </div>
      <p class="text-sm text-muted">ก่อนกู้คืน ควรสำรองข้อมูลปัจจุบันและปิดแท็บอื่นที่เปิดแอปอยู่</p>
      <p v-if="message" :role="failed ? 'alert' : 'status'" :class="failed ? 'text-error' : 'text-primary'">
        {{ message }}
      </p>
    </div>
    <UModal
      v-if="preview"
      :open="true"
      title="ตรวจสอบไฟล์สำรอง"
      description="การกู้คืนจะแทนที่ข้อมูลทั้งหมดในเบราว์เซอร์นี้ รวมถึงการตั้งค่า"
      :close="false"
      :dismissible="!busy"
      @update:open="preview = undefined"
    >
      <template #body>
        <div class="space-y-3 wrap-anywhere">
          <p>{{ filename }}</p>
          <p>สร้างเมื่อ {{ format(preview.file.exportedAt) }}</p>
          <p>
            {{ preview.file.data.subscriptions.length }} รายการ · {{ preview.file.data.members.length }} คน
          </p>
          <p>
            {{ preview.file.data.billingPeriods.length }} รอบบิล ·
            {{ preview.file.data.payments.length }} บันทึกรับเงิน (รวมที่ยกเลิก)
          </p>
          <UAlert
            color="warning"
            title="ข้อมูลปัจจุบันจะถูกแทนที่และย้อนกลับไม่ได้"
            description="หากยังไม่ได้สำรองข้อมูลล่าสุด ให้ยกเลิกและสำรองก่อน"
          />
        </div>
      </template>
      <template #footer>
        <UButton
          class="min-h-11"
          color="neutral"
          variant="ghost"
          :disabled="busy"
          @click="preview = undefined"
          >ยกเลิก</UButton
        >
        <UButton class="min-h-11" color="error" :loading="busy" @click="restore">ยืนยันแทนที่ทั้งหมด</UButton>
      </template>
    </UModal>
  </UCard>
</template>
