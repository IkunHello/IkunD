<script setup lang="ts">
import { computed, ref } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { useViewportKind } from '@open-pencil/vue/editor/viewport-kind'
import { useMessages } from '@open-pencil/vue/i18n'

import { toggleChatPanel } from '@/app/ai/chat/panel'
import { isCloudBinding } from '@/app/cloud/integration'
import { openWorkbench } from '@/app/cloud-portal/editor-navigation'
import { useEditorStore } from '@/app/editor/active-store'
import { openSettingsDialog } from '@/app/settings/dialog'
import { resolvedAppTheme } from '@/app/shell/theme'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import { pendingSyncCount } from '@/app/storage/sync'
import { hasLocalPersistenceFailed } from '@/app/storage/sync/local-failure'
import { createHomeTab } from '@/app/tabs'
import BrandMark from '@/components/brand/BrandMark.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDialog from '@/components/ui/dialog/AppDialog.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

defineProps<{ panel: 'file' | 'assets' | 'ai' | 'lint' }>()
const emit = defineEmits<{ select: [panel: 'file' | 'assets' | 'ai' | 'lint'] }>()
const cloudSite = __OPENPENCIL_CLOUD_SITE__
const store = useEditorStore()
const { isMobile } = useViewportKind()
const files = useMessages('files')
const menu = useMessages('menu')
const panels = useMessages('panels')
const settings = useMessages('settings')
const variables = useMessages('variables/panel')
const checks = useMessages('design-check')
const cloudEditor = useMessages('cloud/editor')
const workbenchTip = computed(() => '返回工作台')
const lints = computed(() => resolveEditorProfile(store.state).lint)
const leaveConfirmOpen = ref(false)
const exportingLocalCopy = ref(false)

async function hasUnsyncedBeforeWorkbench(): Promise<boolean> {
  if (store.hasUnsavedChanges() || hasLocalPersistenceFailed(store)) return true
  const binding = store.getStorageBinding()
  if (isCloudBinding(binding) && binding) {
    const meta = await getLocalCanvasStore().getMeta(binding.documentId).catch(() => null)
    if (meta && meta.syncStatus !== 'synced') return true
  }
  return pendingSyncCount.value > 0
}

async function requestOpenWorkbench() {
  if (await hasUnsyncedBeforeWorkbench()) {
    leaveConfirmOpen.value = true
    return
  }
  openWorkbench()
}

async function exportLocalCopyBeforeLeaving() {
  exportingLocalCopy.value = true
  try {
    await store.saveFigFileAs()
  } finally {
    exportingLocalCopy.value = false
  }
}

function confirmOpenWorkbench() {
  leaveConfirmOpen.value = false
  openWorkbench()
}
function select(panel: 'file' | 'assets' | 'ai' | 'lint') {
  if (panel === 'ai' && isMobile.value) {
    toggleChatPanel(store, true)
    return
  }
  emit('select', panel)
}
</script>

<template>
  <nav
    :aria-label="panels.layers"
    class="flex w-14 shrink-0 flex-col items-center gap-3 border-e border-border bg-panel py-3"
  >
    <Tip v-if="cloudSite" :label="workbenchTip" side="right">
      <button
        type="button"
        data-test-id="editor-workbench"
        class="grid size-11 shrink-0 -my-2 cursor-pointer place-items-center rounded-xl hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"
        :aria-label="workbenchTip"
        @click="requestOpenWorkbench()"
      >
        <BrandMark variant="app-icon" :appearance="resolvedAppTheme" class="size-6" decorative />
      </button>
    </Tip>
    <Tip v-else :label="files.home" side="right">
      <button
        type="button"
        data-test-id="editor-home-brand"
        class="grid size-11 shrink-0 -my-2 cursor-pointer place-items-center rounded-xl hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"
        :aria-label="files.home"
        @click="createHomeTab()"
      >
        <BrandMark variant="app-icon" :appearance="resolvedAppTheme" class="size-6" decorative />
      </button>
    </Tip>
    <button
      type="button"
      :aria-label="menu.file"
      :aria-pressed="panel === 'file'"
      :data-active="panel === 'file' || undefined"
      data-test-id="left-panel-layers-tab"
      class="flex w-11 flex-col items-center gap-1 rounded-lg py-2 text-3xs text-muted hover:bg-hover data-active:bg-accent/10 data-active:text-accent"
      @click="select('file')"
    >
      <icon-lucide-file class="size-4" /><span>{{ menu.file }}</span>
    </button>
    <button
      type="button"
      :aria-label="panels.assets"
      :aria-pressed="panel === 'assets'"
      :data-active="panel === 'assets' || undefined"
      data-test-id="left-panel-assets-tab"
      class="flex w-11 flex-col items-center gap-1 rounded-lg py-2 text-3xs text-muted hover:bg-hover data-active:bg-accent/10 data-active:text-accent"
      @click="select('assets')"
    >
      <icon-lucide-shapes class="size-4" /><span>{{ panels.assets }}</span>
    </button>
    <button
      type="button"
      :aria-label="panels.ai"
      data-test-id="properties-tab-ai"
      :aria-pressed="panel === 'ai'"
      :data-active="panel === 'ai' || undefined"
      class="flex w-11 flex-col items-center gap-1 rounded-lg py-2 text-3xs text-muted hover:bg-hover data-active:bg-accent/10 data-active:text-accent"
      @click="select(panel === 'ai' ? 'file' : 'ai')"
    >
      <icon-lucide-sparkles class="size-4" /><span>{{ panels.ai }}</span>
    </button>
    <div class="my-1 w-6 border-t border-border" />
    <button
      type="button"
      :aria-label="variables.localVariables"
      aria-haspopup="dialog"
      :aria-expanded="store.state.variablesOpen"
      :data-active="store.state.variablesOpen || undefined"
      class="flex w-11 flex-col items-center gap-1 rounded-lg py-2 text-3xs text-muted hover:bg-hover data-active:bg-accent/10 data-active:text-accent"
      @click="store.state.variablesOpen = true"
    >
      <icon-lucide-variable class="size-4" aria-hidden="true" /><span>{{ panels.variables }}</span>
    </button>
    <button
      v-if="lints"
      type="button"
      :aria-label="checks.tab"
      data-test-id="properties-tab-lint"
      :aria-pressed="panel === 'lint'"
      :data-active="panel === 'lint' || undefined"
      class="flex w-11 flex-col items-center gap-1 rounded-lg py-2 text-3xs text-muted hover:bg-hover data-active:bg-accent/10 data-active:text-accent"
      @click="select(panel === 'lint' ? 'file' : 'lint')"
    >
      <icon-lucide-list-checks class="size-4" aria-hidden="true" /><span>{{ checks.tab }}</span>
    </button>
    <div class="flex-1" />
    <IconButton
      :label="settings.title"
      data-test-id="app-settings-trigger"
      @click="openSettingsDialog()"
      ><icon-lucide-settings class="size-4"
    /></IconButton>
    <AppDialog
      v-if="cloudSite"
      v-model:open="leaveConfirmOpen"
      size="sm"
      :heading="cloudEditor.leaveUnsyncedTitle"
      :description="cloudEditor.leaveUnsyncedDetail"
    >
      <template #footer>
        <div class="flex flex-wrap items-center justify-end gap-2">
          <AppButton size="sm" variant="ghost" @click="leaveConfirmOpen = false">
            {{ cloudEditor.leaveStay }}
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            :disabled="exportingLocalCopy"
            @click="exportLocalCopyBeforeLeaving()"
          >
            {{ cloudEditor.statusSaveLocalCopy }}
          </AppButton>
          <AppButton size="sm" color="primary" variant="solid" @click="confirmOpenWorkbench()">
            {{ cloudEditor.leaveAnyway }}
          </AppButton>
        </div>
      </template>
    </AppDialog>
  </nav>
</template>
