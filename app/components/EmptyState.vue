<script setup lang="ts">
defineProps<{ title: string, icon: string, message: string }>()
</script>

<template>
  <h1 class="mb-5 text-2xl font-bold">{{ title }}</h1>
  <UCard class="rounded-3xl text-center">
    <div class="py-12 sm:py-20">
      <div class="mx-auto mb-5 grid size-18 place-items-center rounded-3xl bg-primary/10 text-primary">
        <UIcon :name="icon" class="size-9" aria-hidden="true" />
      </div>
      <h2 class="text-lg font-semibold">{{ message }}</h2>
      <p class="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted"><slot /></p>
    </div>
  </UCard>
</template>
