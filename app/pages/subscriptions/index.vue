<script setup lang="ts">
import { ledger } from '~/data/payments'
import { plan, renameMember, type Person } from '~/data/subscriptions'
import { BillingError, currentMonth, money, thaiMonth } from '~/domain/billing'

const { data, error, refresh } = await useAsyncData('services', () => ledger())
const adding = ref(useRoute().query.add === '1')
const tab = ref(0)
const editing = ref<Person>()
const name = ref('')
const message = ref('')
const busy = ref(false)
const month = currentMonth()
const cards = computed(() => {
  if (!data.value) return []
  const rows = data.value
  return rows.services
    .filter((s) => !!(s.endMonthExclusive && s.endMonthExclusive <= month) === (tab.value === 1))
    .map((s) => {
      const target = s.startMonth > month ? s.startMonth : month
      const { config, people } = plan(rows, s.id, target)
      const saved = rows.bills.find((p) => p.subscriptionId === s.id && p.month === target)
      return { ...s, fee: saved?.feeSatang ?? config?.feeSatang, count: saved?.items.length ?? people.length }
    })
})

async function rename() {
  if (!editing.value || busy.value) return
  busy.value = true
  try {
    await renameMember(editing.value, name.value)
    editing.value = undefined
    await refresh()
  } catch (e) {
    message.value = e instanceof BillingError ? e.message : 'บันทึกไม่ได้ กรุณาลองใหม่'
  } finally {
    busy.value = false
  }
}

function editName(person: Person) {
  editing.value = person
  name.value = person.displayName
  message.value = ''
}

async function close(id?: string) {
  if (id) await navigateTo('/subscriptions/' + id)
  adding.value = false
}
</script>

<template>
  <div class="subscription-page space-y-5">
    <UAlert v-if="error || !data" title="อ่านรายการไม่ได้ กรุณาโหลดหน้าใหม่" color="error" />
    <SubscriptionForm v-else-if="adding" :data="data" @close="close" />
    <template v-else>
      <div class="flex items-center justify-between">
        <h1 class="text-2xl font-bold">รายการ</h1>
        <UButton icon="i-lucide-plus" @click="adding = true">เพิ่มรายการ</UButton>
      </div>
      <div class="segmented grid-cols-3">
        <UButton
          v-for="(label, i) in ['ใช้งาน', 'เก็บถาวร', 'สมาชิก']"
          :key="label"
          :aria-pressed="tab === i"
          variant="ghost"
          @click="tab = i"
          >{{ label }}</UButton
        >
      </div>
      <template v-if="tab === 2">
        <p v-if="!data.members.length">เพิ่มสมาชิกได้เมื่อสร้างรายการ</p>
        <UCard v-for="person in data.members" :key="person.id">
          <form v-if="editing?.id === person.id" class="space-y-3" @submit.prevent="rename">
            <UInput v-model="name" aria-label="ชื่อสมาชิก" required />
            <p class="text-sm text-muted">เปลี่ยนชื่อในทุกรายการ รอบที่สร้างแล้วจะใช้ชื่อเดิม</p>
            <p v-if="message" role="alert" class="text-error">{{ message }}</p>
            <UButton type="submit" :loading="busy">บันทึกชื่อ</UButton>
            <UButton variant="ghost" @click="editing = undefined">ยกเลิก</UButton>
          </form>
          <div v-else class="flex items-center justify-between gap-2">
            <span class="wrap-anywhere"
              >{{ person.displayName }}
              <small
                v-if="data.members.some((m) => m.id !== person.id && m.displayName === person.displayName)"
                class="text-muted"
                >{{ person.id.slice(0, 6) }}</small
              ></span
            >
            <UButton variant="ghost" @click="editName(person)">แก้ชื่อ</UButton>
          </div>
        </UCard>
      </template>
      <template v-else>
        <UCard v-if="!cards.length" class="py-10 text-center">
          <UIcon name="i-lucide-layers" class="mb-3 size-10 text-primary" />
          <p>{{ tab ? 'ยังไม่มีรายการที่เก็บถาวร' : 'ยังไม่มีรายการแชร์ค่าใช้จ่าย' }}</p>
        </UCard>
        <NuxtLink v-for="card in cards" :key="card.id" :to="'/subscriptions/' + card.id" class="block">
          <UCard class="hover:ring-primary">
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0 wrap-anywhere">
                <h2 class="text-lg font-semibold">{{ card.name }}</h2>
                <p v-if="card.endMonthExclusive" class="text-sm text-muted">
                  สิ้นสุดตั้งแต่ {{ thaiMonth(card.endMonthExclusive) }}
                </p>
                <template v-if="!tab">
                  <p v-if="card.startMonth > month">เริ่ม {{ thaiMonth(card.startMonth) }}</p>
                  <p v-if="card.fee" class="text-primary">
                    {{ money(card.fee) }} บาท/เดือน · {{ card.count }} คน
                  </p>
                </template>
              </div>
              <UIcon name="i-lucide-chevron-right" class="shrink-0 text-muted" />
            </div>
          </UCard>
        </NuxtLink>
      </template>
    </template>
  </div>
</template>
