<script setup lang="ts">
import { computed, ref } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { holdsUnkeptEdits } from '@/app/document/close/controller'
import { useEditorStore } from '@/app/editor/active-store'
import { aliyunOssProfile } from '@/app/integrations/storage/aliyun-oss/store'
import { toast } from '@/app/shell/ui'
import { getVaultDocumentId } from '@/app/storage/vault/keeper'
import { vaultDocuments } from '@/app/storage/vault/store'
import { flushVaultSyncQueue, syncVaultWithOss, vaultSyncState } from '@/app/storage/vault/sync'
import Tip from '@/components/ui/overlay/Tip.vue'
import { IS_TAURI } from '@/constants'

const store = useEditorStore()
const busy = ref(false)

const vaultId = computed(() => getVaultDocumentId(store))
const vaultMeta = computed(() => {
  const id = vaultId.value
  if (!id) return null
  return vaultDocuments.value.find((doc) => doc.id === id) ?? null
})

const isDirty = computed(() => holdsUnkeptEdits(store))
const ossBackupEnabled = computed(() => aliyunOssProfile.value?.mode === 'backup')

function formatSavedTime(iso: string | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

type PillTone = 'muted' | 'accent' | 'error'

interface PillState {
  label: string
  tooltip: string
  tone: PillTone
  spinning: boolean
  clickable: boolean
  kind: 'save' | 'sync' | 'info'
}

function nonVaultPillState(dirty: boolean): PillState {
  if (dirty) {
    return {
      label: '有未保存更改',
      tooltip: '点击立即保存当前本地文件',
      tone: 'muted',
      spinning: false,
      clickable: true,
      kind: 'save'
    }
  }
  return {
    label: '本地文件',
    tooltip: '当前打开的是外部磁盘文件',
    tone: 'muted',
    spinning: false,
    clickable: false,
    kind: 'info'
  }
}

function vaultSyncPillState(
  syncStatus: string | undefined,
  savedSuffix: string,
  backupEnabled: boolean
): PillState {
  if (syncStatus === 'syncing' || vaultSyncState.status === 'syncing') {
    return {
      label: '同步 OSS 中…',
      tooltip: `本机已保存${savedSuffix}，正在同步至私有阿里云 OSS`,
      tone: 'accent',
      spinning: true,
      clickable: false,
      kind: 'info'
    }
  }
  if (syncStatus === 'error' || (backupEnabled && vaultSyncState.status === 'error')) {
    const detail = vaultSyncState.lastError ? `：${vaultSyncState.lastError}` : ''
    return {
      label: 'OSS 同步异常',
      tooltip: `本机已安全保存${savedSuffix}，但云端同步未完成${detail}。点击重试`,
      tone: 'error',
      spinning: false,
      clickable: IS_TAURI && backupEnabled,
      kind: 'sync'
    }
  }
  if (syncStatus === 'pending' && backupEnabled) {
    return {
      label: '已存本机 · 待同步',
      tooltip: `已保存到本机独立工作区${savedSuffix}，点击立即同步至 OSS`,
      tone: 'muted',
      spinning: false,
      clickable: IS_TAURI,
      kind: 'sync'
    }
  }
  if (syncStatus === 'synced') {
    return {
      label: '已自动同步',
      tooltip: `已保存到独立工作区并同步至私有 OSS${savedSuffix}`,
      tone: 'accent',
      spinning: false,
      clickable: false,
      kind: 'info'
    }
  }
  return {
    label: '已自动保存',
    tooltip: `所有更改自动保存到应用独立工作区${savedSuffix}`,
    tone: 'muted',
    spinning: false,
    clickable: false,
    kind: 'info'
  }
}

const pill = computed<PillState>(() => {
  if (!vaultId.value) return nonVaultPillState(isDirty.value)
  if (busy.value || isDirty.value) {
    return {
      label: '自动保存中…',
      tooltip: '修改将在数秒内自动保存到独立工作区，点击可立即保存',
      tone: 'muted',
      spinning: true,
      clickable: !busy.value,
      kind: 'save'
    }
  }
  const meta = vaultMeta.value
  const savedAt = formatSavedTime(meta?.updatedAt)
  const savedSuffix = savedAt ? `（上次保存 ${savedAt}）` : ''
  return vaultSyncPillState(meta?.syncStatus, savedSuffix, ossBackupEnabled.value)
})

const toneClass = computed(() => {
  if (pill.value.tone === 'error') return 'text-error hover:bg-error/10'
  if (pill.value.tone === 'accent') return 'text-accent hover:bg-accent/10'
  return 'text-muted hover:bg-hover hover:text-surface'
})

async function handleAction(): Promise<void> {
  if (!pill.value.clickable || busy.value) return
  busy.value = true
  try {
    if (pill.value.kind === 'save') {
      await store.saveFigFile()
    } else if (pill.value.kind === 'sync' && IS_TAURI && ossBackupEnabled.value) {
      await syncVaultWithOss()
      await flushVaultSyncQueue()
      if (vaultSyncState.status === 'error' && vaultSyncState.lastError) {
        toast.error(`OSS 同步失败：${vaultSyncState.lastError}`)
      } else {
        toast.info('已与私有阿里云 OSS 完成同步。')
      }
    }
  } catch (error) {
    toast.error(`保存或同步失败：${errorMessage(error)}`)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Tip :label="pill.tooltip" side="bottom">
    <button
      type="button"
      data-test-id="editor-vault-sync-status"
      class="inline-flex h-6 max-w-full items-center gap-1.5 rounded-md px-2 text-2xs transition-colors"
      :class="[toneClass, pill.clickable ? 'cursor-pointer' : 'cursor-default']"
      :disabled="!pill.clickable"
      @click="handleAction"
    >
      <icon-lucide-loader-2 v-if="pill.spinning" class="size-3 shrink-0 animate-spin" />
      <icon-lucide-cloud-alert v-else-if="pill.tone === 'error'" class="size-3 shrink-0" />
      <icon-lucide-cloud-check v-else-if="pill.tone === 'accent'" class="size-3 shrink-0" />
      <icon-lucide-check v-else class="size-3 shrink-0" />
      <span class="truncate">{{ pill.label }}</span>
    </button>
  </Tip>
</template>
