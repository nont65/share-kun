<script setup lang="ts">
const links = [
  { to: '/', label: 'หน้าหลัก', icon: 'i-lucide-house' },
  { to: '/subscriptions', label: 'รายการ', icon: 'i-lucide-layers' },
  { to: '/history', label: 'ประวัติ', icon: 'i-lucide-history' },
  { to: '/settings', label: 'ตั้งค่า', icon: 'i-lucide-settings' }
]
const route = useRoute()

function current(to: string) {
  const path = route.path.replace(/\/$/, '') || '/'
  if (path === to) return 'page'
  if (to === '/subscriptions' && path.startsWith('/subscriptions/')) return 'location'
}
</script>

<template>
  <nav aria-label="เมนูหลัก" class="fixed inset-x-0 bottom-0 border-t border-default bg-default pb-[env(safe-area-inset-bottom)]">
    <div class="mx-auto grid max-w-3xl grid-cols-4 py-2">
      <NuxtLink
        v-for="link in links" :key="link.to" :to="link.to"
        :aria-current="current(link.to)"
        class="group flex flex-col items-center gap-1 text-sm text-muted aria-[current]:font-semibold aria-[current]:text-primary"
      >
        <span class="flex h-8 w-15 items-center justify-center rounded-full group-aria-[current]:bg-primary/10">
          <UIcon :name="link.icon" class="size-5" aria-hidden="true" />
        </span>
        {{ link.label }}
      </NuxtLink>
    </div>
  </nav>
</template>
