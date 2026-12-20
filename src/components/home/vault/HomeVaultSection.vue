<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import type { OssRemoteDocMeta } from '@/app/integrations/storage/aliyun-oss/client'
import { aliyunOssProfile } from '@/app/integrations/storage/aliyun-oss/store'
import { toast } from '@/app/shell/ui'
import { formatStorageBytes } from '@/app/storage/format-bytes'
import type { VaultDocumentMeta, VaultSyncStatus } from '@/app/storage/vault/schema'
import {
  patchVaultDocumentMeta,
  readVaultCover,
  refreshVaultDocuments,
  removeVaultDocument,
  revealVaultFolder,
  vaultDocuments,
  vaultLoading
} from '@/app/storage/vault/store'
import {
  flushVaultSyncQueue,
  scheduleVaultSync,
  syncVaultWithOss,
  vaultSyncState
} from '@/app/storage/vault/sync'
import {
  exportVaultDocumentToDisk,
  openRemoteVaultDocumentInTab,
  openVaultDocumentInTab
} from '@/app/tabs/open/vault'
import { ofKind, type DocumentKindFilter } from '@/components/home/document/filter'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { IS_TAURI } from '@/constants'

const {
  query = '',
  kind = 'all',
  view = 'grid'
} = defineProps<{
  query?: string
  kind?: DocumentKindFilter
  view?: 'grid' | 'list'
}>()

interface UnifiedVaultCard {
  id: string
  name: string
  kind: string
  updatedAt: string
  byteLength: number
  syncStatus: VaultSyncStatus
  isRemoteOnly: boolean
  remoteMeta?: OssRemoteDocMeta
}

const coverUrls = ref<Record<string, string>>({})
const openingId = ref<string | null>(null)
const renamingId = ref<string | null>(null)
const renameDraft = ref('')

const ossConnected = computed(() => aliyunOssProfile.value !== null)
const ossBackupEnabled = computed(() => aliyunOssProfile.value?.mode === 'backup')

const unifiedCards = computed<UnifiedVaultCard[]>(() => {
  const localCards: UnifiedVaultCard[] = vaultDocuments.value.map((doc: VaultDocumentMeta) => ({
    id: doc.id,
    name: doc.name,
    kind: doc.kind,
    updatedAt: doc.updatedAt,
    byteLength: doc.byteLength,
    syncStatus: doc.syncStatus,
    isRemoteOnly: false
  }))

  const remoteCards: UnifiedVaultCard[] = vaultSyncState.remoteOnlyDocs.map((remote) => ({
    id: remote.docId,
    name: remote.name,
    kind: remote.kind,
    updatedAt: remote.updatedAt,
    byteLength: remote.byteLength,
    syncStatus: 'cloud',
    isRemoteOnly: true,
    remoteMeta: remote
  }))

  const combined = [...localCards, ...remoteCards].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  )

  return combined.filter((item) => {
    const matchesQuery = !query || item.name.toLowerCase().includes(query)
    const normalizedKind =
      item.kind === 'board' || item.kind === 'slides' ? item.kind : 'design'
    return matchesQuery && ofKind(normalizedKind, kind)
  })
})

function statusLabel(status: VaultSyncStatus): string {
  switch (status) {
    case 'synced':
      return '已同步'
    case 'syncing':
      return '同步中'
    case 'pending':
      return '待同步'
    case 'cloud':
      return '云端'
    case 'conflict':
      return '冲突副本'
    case 'error':
      return '同步异常'
    default:
      return '仅本机'
  }
}

function statusClass(status: VaultSyncStatus): string {
  switch (status) {
    case 'synced':
      return 'text-accent border-accent/30 bg-accent/10'
    case 'conflict':
    case 'error':
      return 'text-error border-error/30 bg-error/10'
    default:
      return 'text-muted border-border bg-panel'
  }
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString()
}

async function loadCoverFor(id: string): Promise<void> {
  if (coverUrls.value[id]) return
  const bytes = await readVaultCover(id).catch(() => null)
  if (!bytes || bytes.byteLength === 0) return
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
  coverUrls.value = { ...coverUrls.value, [id]: url }
}

watch(
  unifiedCards,
  (cards) => {
    for (const card of cards) {
      void loadCoverFor(card.id)
    }
  },
  { immediate: true }
)

onMounted(async () => {
  await refreshVaultDocuments()
  if (IS_TAURI && aliyunOssProfile.value) {
    void syncVaultWithOss()
  }
})

onBeforeUnmount(() => {
  for (const url of Object.values(coverUrls.value)) {
    URL.revokeObjectURL(url)
  }
})

async function openCard(card: UnifiedVaultCard): Promise<void> {
  if (openingId.value || renamingId.value === card.id) return
  openingId.value = card.id
  try {
    if (card.isRemoteOnly && card.remoteMeta) {
      await openRemoteVaultDocumentInTab(card.remoteMeta)
    } else {
      await openVaultDocumentInTab(card.id)
    }
  } catch (error) {
    toast.error(`打开文档失败：${errorMessage(error)}`)
  } finally {
    openingId.value = null
  }
}

function startRename(card: UnifiedVaultCard): void {
  if (card.isRemoteOnly) return
  renamingId.value = card.id
  renameDraft.value = card.name
}

function cancelRename(): void {
  renamingId.value = null
  renameDraft.value = ''
}

async function commitRename(card: UnifiedVaultCard): Promise<void> {
  const next = renameDraft.value.trim()
  cancelRename()
  if (!next || next === card.name) return
  try {
    await patchVaultDocumentMeta({ id: card.id, name: next })
    scheduleVaultSync(card.id)
    toast.info(`已重命名为「${next}」`)
  } catch (error) {
    toast.error(`重命名失败：${errorMessage(error)}`)
  }
}

async function exportCard(card: UnifiedVaultCard): Promise<void> {
  try {
    const exported = await exportVaultDocumentToDisk(card.id)
    if (exported) {
      toast.info(`已导出「${card.name}.fig」`)
    }
  } catch (error) {
    toast.error(`导出失败：${errorMessage(error)}`)
  }
}

async function deleteCard(card: UnifiedVaultCard): Promise<void> {
  try {
    await removeVaultDocument(card.id)
    toast.info(`已从本地工作区移除「${card.name}」（云端历史版本不受影响）。`)
  } catch (error) {
    toast.error(`移除失败：${errorMessage(error)}`)
  }
}

async function manualSyncNow(): Promise<void> {
  if (!IS_TAURI || !aliyunOssProfile.value) return
  await syncVaultWithOss()
  await flushVaultSyncQueue()
  if (vaultSyncState.status === 'error' && vaultSyncState.lastError) {
    toast.error(`同步未完成：${vaultSyncState.lastError}`)
  } else {
    toast.info('工作区已与 OSS 完成同步。')
  }
}

async function openVaultDir(): Promise<void> {
  try {
    await revealVaultFolder()
  } catch (error) {
    toast.error(`无法打开工作区目录：${errorMessage(error)}`)
  }
}
</script>

<template>
  <section class="mb-8" data-test-id="home-vault-section">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div class="min-w-0">
        <h2 class="text-sm font-semibold text-surface">工作区文件</h2>
        <p class="mt-0.5 text-xs text-muted">
          所有新建与编辑都会自动实时保存到独立数据目录，软件更新不受影响
          <template v-if="ossConnected">
            · {{ ossBackupEnabled ? '已开启 OSS 自动双向同步' : '已连接 OSS（只读模式，可拉取云端）' }}
          </template>
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <AppButton
          v-if="IS_TAURI && ossConnected"
          size="sm"
          variant="outline"
          :disabled="vaultSyncState.status === 'syncing'"
          @click="manualSyncNow"
        >
          {{ vaultSyncState.status === 'syncing' ? '同步中…' : '立即同步 OSS' }}
        </AppButton>
        <AppButton
          v-if="IS_TAURI"
          size="sm"
          variant="outline"
          @click="openVaultDir"
        >
          打开数据目录
        </AppButton>
      </div>
    </div>

    <p
      v-if="vaultSyncState.lastError"
      class="mb-3 rounded-md border border-error/30 bg-error/5 px-3 py-2 text-xs text-error"
    >
      OSS 自动同步提示（本地文件已安全保存）：{{ vaultSyncState.lastError }}
    </p>

    <div
      v-if="vaultLoading && unifiedCards.length === 0"
      class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted"
    >
      正在加载工作区文件…
    </div>

    <div
      v-else-if="unifiedCards.length === 0 && !query"
      class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted"
    >
      还没有工作区文件。点击右上角「设计 / 白板 / 幻灯片」开始创作，所有修改会自动实时保存。
    </div>

    <div
      v-else-if="unifiedCards.length > 0 && view === 'grid'"
      class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      <article
        v-for="card in unifiedCards"
        :key="card.id"
        class="group flex flex-col overflow-hidden rounded-lg border border-border bg-panel transition-colors hover:border-accent/50"
      >
        <button
          type="button"
          class="relative flex aspect-16/10 w-full cursor-pointer items-center justify-center overflow-hidden bg-hover/50 text-xs text-muted"
          :disabled="openingId === card.id"
          @click="openCard(card)"
        >
          <img
            v-if="coverUrls[card.id]"
            :src="coverUrls[card.id]"
            :alt="card.name"
            class="h-full w-full object-cover"
          />
          <span v-else class="px-3 text-center">
            {{ openingId === card.id ? '正在打开…' : card.isRemoteOnly ? '云端设计稿（点击拉取并打开）' : '暂无封面预览' }}
          </span>
          <span
            class="absolute inset-e-2 top-2 rounded border px-1.5 py-0.5 text-2xs font-medium"
            :class="statusClass(card.syncStatus)"
          >
            {{ statusLabel(card.syncStatus) }}
          </span>
        </button>

        <div class="flex flex-1 flex-col justify-between gap-2 p-3">
          <div>
            <div v-if="renamingId === card.id" class="flex items-center gap-1.5">
              <AppInput
                v-model="renameDraft"
                class="h-7 text-xs"
                @keyup.enter="commitRename(card)"
                @keyup.escape="cancelRename"
              />
              <AppButton size="sm" variant="solid" @click="commitRename(card)">确定</AppButton>
            </div>
            <button
              v-else
              type="button"
              class="block w-full cursor-pointer truncate text-start text-xs font-medium text-surface hover:text-accent"
              @click="openCard(card)"
            >
              {{ card.name }}
            </button>
            <p class="mt-1 text-2xs text-muted">
              {{ formatTime(card.updatedAt) }} · {{ formatStorageBytes(card.byteLength) }}
            </p>
          </div>

          <div class="flex items-center justify-end gap-1.5 border-t border-border/60 pt-2">
            <template v-if="card.isRemoteOnly">
              <AppButton
                size="sm"
                variant="outline"
                :disabled="openingId === card.id"
                @click="openCard(card)"
              >
                {{ openingId === card.id ? '拉取中…' : '拉取并打开' }}
              </AppButton>
            </template>
            <template v-else>
              <AppButton size="sm" variant="ghost" @click="startRename(card)">重命名</AppButton>
              <AppButton size="sm" variant="ghost" @click="exportCard(card)">导出 .fig</AppButton>
              <AppButton size="sm" variant="ghost" @click="deleteCard(card)">移除</AppButton>
            </template>
          </div>
        </div>
      </article>
    </div>

    <div
      v-else-if="unifiedCards.length > 0"
      class="divide-y divide-border overflow-hidden rounded-lg border border-border bg-panel"
    >
      <div
        v-for="card in unifiedCards"
        :key="card.id"
        class="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 hover:bg-hover/40"
      >
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="cursor-pointer truncate text-start text-xs font-medium text-surface hover:text-accent"
              @click="openCard(card)"
            >
              {{ card.name }}
            </button>
            <span
              class="shrink-0 rounded border px-1.5 py-0.5 text-2xs font-medium"
              :class="statusClass(card.syncStatus)"
            >
              {{ statusLabel(card.syncStatus) }}
            </span>
          </div>
          <p class="mt-0.5 text-2xs text-muted">
            {{ formatTime(card.updatedAt) }} · {{ formatStorageBytes(card.byteLength) }}
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <AppButton
            size="sm"
            variant="outline"
            :disabled="openingId === card.id"
            @click="openCard(card)"
          >
            {{ card.isRemoteOnly ? '拉取并打开' : '打开' }}
          </AppButton>
          <AppButton v-if="!card.isRemoteOnly" size="sm" variant="ghost" @click="exportCard(card)">
            导出 .fig
          </AppButton>
          <AppButton v-if="!card.isRemoteOnly" size="sm" variant="ghost" @click="deleteCard(card)">
            移除
          </AppButton>
        </div>
      </div>
    </div>
  </section>
</template>
