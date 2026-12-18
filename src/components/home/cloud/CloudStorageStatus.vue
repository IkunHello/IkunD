<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { formatStorageBytes } from '@/app/storage/format-bytes'

const { storage } = defineProps<{
  storage: {
    usedBytes: number
    totalBytes: number | null
    reservedBytes?: number
    storageFull?: boolean
  }
}>()
const t = useMessages('cloud/portal/plan')
const remaining = computed(() =>
  storage.totalBytes === null
    ? null
    : Math.max(0, storage.totalBytes - storage.usedBytes - (storage.reservedBytes ?? 0))
)
const threshold = computed(() => {
  if (storage.totalBytes === null) return 0
  const percent = (storage.usedBytes * 100) / storage.totalBytes
  return percent >= 100 ? 100 : percent >= 90 ? 90 : percent >= 80 ? 80 : 0
})
</script>

<template>
  <span
    v-if="remaining !== null || storage.storageFull || storage.reservedBytes"
    role="status"
    class="flex flex-wrap gap-x-2 text-xs text-muted"
  >
    <strong v-if="storage.storageFull || remaining === 0" class="text-red-600">{{
      t.storageNoRoom
    }}</strong>
    <strong v-else-if="threshold" :class="threshold >= 90 ? 'text-red-600' : 'text-amber-600'">
      {{ t.storageThreshold({ percent: String(threshold) }) }}
    </strong>
    <span v-if="remaining !== null">{{
      t.storageAvailable({ size: formatStorageBytes(remaining) })
    }}</span>
    <span v-if="storage.reservedBytes">{{
      t.storageReserved({ size: formatStorageBytes(storage.reservedBytes) })
    }}</span>
  </span>
</template>
