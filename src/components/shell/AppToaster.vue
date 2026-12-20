<script setup lang="ts">
import { ToastProvider, ToastViewport } from 'reka-ui'

import { useMessages } from '@open-pencil/vue/i18n'

import { toast, toastDuration } from '@/app/shell/ui'
import AppToast from '@/components/ui/feedback/AppToast.vue'

const common = useMessages('common')
const settings = useMessages('settings')
</script>

<template>
  <ToastProvider swipe-direction="right">
    <AppToast
      v-for="t in toast.toasts.value"
      :key="t.id"
      :message="t.message"
      :variant="t.variant"
      :count="t.count"
      :progress="t.progress"
      :progress-label="t.progressLabel"
      :action-label="t.action?.label"
      :duration="toastDuration(t)"
      :copyable="t.variant !== 'default'"
      :copy-label="common.copyMessage"
      :copied-label="common.copiedExclamation"
      :close-label="common.close"
      @close="toast.remove(t.id)"
      @action="t.action?.run(t.id)"
    />
    <ToastViewport
      :label="`${settings.notifications} (F8)`"
      class="fixed bottom-4 inset-e-4 z-[9999] flex flex-col items-end gap-1.5"
    />
  </ToastProvider>
</template>
