<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { DocumentKind } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'
import { useViewportKind } from '@open-pencil/vue/editor/viewport-kind'
import { useMessages } from '@open-pencil/vue/i18n'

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
import { DOCUMENT_KIND_ICONS } from '@/components/document/kinds'
import { ofKind, type DocumentKindFilter } from '@/components/home/document/filter'
import AppButton from '@/components/ui/button/AppButton.vue'
import { AppConfirmationDialog } from '@/components/ui/dialog'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import { IS_TAURI } from '@/constants'

const { query = '', hasExternalRecentFiles = false } = defineProps<{
  query?: string
  hasExternalRecentFiles?: boolean
}>()

const view = defineModel<'grid' | 'list'>('view', { default: 'grid' })
const kind = defineModel<DocumentKindFilter>('kind', { default: 'all' })

interface UnifiedVaultCard {
  id: string
  name: string
  kind: DocumentKind
  updatedAt: string
  byteLength: number
  coverVersion: string
  syncStatus: VaultSyncStatus
  hasCloudBackup: boolean
  isRemoteOnly: boolean
  remoteMeta?: OssRemoteDocMeta
}

interface CoverEntry {
  url: string
  version: string
}

const files = useMessages('files')
const libraryMessages = useMessages('panels/libraries')
const { isTouch } = useViewportKind()

const kindOptions = computed(() => [
  { value: 'all', label: files.value.allFiles },
  { value: 'design', label: files.value.createDesign },
  { value: 'board', label: files.value.createBoard },
  { value: 'slides', label: files.value.createSlides }
])

const coverEntries = ref<Record<string, CoverEntry>>({})
const loadingCoverVersions = new Map<string, string>()
const openingId = ref<string | null>(null)
const renamingId = ref<string | null>(null)
const renameDraft = ref('')
const pendingDelete = ref<UnifiedVaultCard | null>(null)
const deleting = ref(false)

const ossConnected = computed(() => aliyunOssProfile.value !== null)
const ossBackupEnabled = computed(() => aliyunOssProfile.value?.mode === 'backup')

function normalizeKind(raw: string): DocumentKind {
  if (raw === 'board' || raw === 'slides') return raw
  return 'design'
}

const allVaultCards = computed<UnifiedVaultCard[]>(() => {
  const localCards: UnifiedVaultCard[] = vaultDocuments.value.map((doc: VaultDocumentMeta) => ({
    id: doc.id,
    name: doc.name,
    kind: normalizeKind(doc.kind),
    updatedAt: doc.updatedAt,
    byteLength: doc.byteLength,
    coverVersion: `${doc.updatedAt}:${doc.sha256}`,
    syncStatus: doc.syncStatus,
    hasCloudBackup: Boolean(doc.remoteVersionId) || doc.syncStatus === 'synced',
    isRemoteOnly: false
  }))

  const remoteCards: UnifiedVaultCard[] = vaultSyncState.remoteOnlyDocs.map((remote) => ({
    id: remote.docId,
    name: remote.name,
    kind: normalizeKind(remote.kind),
    updatedAt: remote.updatedAt,
    byteLength: remote.byteLength,
    coverVersion: `${remote.updatedAt}:${remote.sha256}`,
    syncStatus: 'cloud',
    hasCloudBackup: true,
    isRemoteOnly: true,
    remoteMeta: remote
  }))

  return [...localCards, ...remoteCards].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
})

const unifiedCards = computed<UnifiedVaultCard[]>(() =>
  allVaultCards.value.filter((item) => {
    const matchesQuery = !query || item.name.toLowerCase().includes(query)
    return matchesQuery && ofKind(item.kind, kind.value)
  })
)

const totalVaultCount = computed(() => allVaultCards.value.length)
const showViewControls = computed(() => totalVaultCount.value > 0 || hasExternalRecentFiles)

const deleteConfirmHeading = computed(() =>
  pendingDelete.value ? `确认移除「${pendingDelete.value.name}」？` : ''
)

const deleteConfirmDescription = computed(() => {
  const target = pendingDelete.value
  if (!target) return ''
  if (target.hasCloudBackup) {
    return '将从本机工作区移除该文件；已同步至自有阿里云 OSS 的历史版本不受影响，后续仍可从云端拉取。'
  }
  return '该文件仅保存在本机工作区，移除后将永久删除且无法恢复。如需保留，请先点击「导出 .fig」备份。'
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

function revokeCoverFor(id: string): void {
  const existing = coverEntries.value[id]
  if (!existing) return
  URL.revokeObjectURL(existing.url)
  const rest = Object.fromEntries(Object.entries(coverEntries.value).filter(([key]) => key !== id))
  coverEntries.value = rest
}

async function loadCoverFor(card: UnifiedVaultCard): Promise<void> {
  const cached = coverEntries.value[card.id]
  if (cached?.version === card.coverVersion) return
  if (loadingCoverVersions.get(card.id) === card.coverVersion) return
  loadingCoverVersions.set(card.id, card.coverVersion)

  const bytes = await readVaultCover(card.id).catch(() => null)
  if (loadingCoverVersions.get(card.id) !== card.coverVersion) return
  loadingCoverVersions.delete(card.id)

  if (!bytes || bytes.byteLength === 0) return
  const nextURL = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
  const previous = coverEntries.value[card.id]
  if (previous) URL.revokeObjectURL(previous.url)
  coverEntries.value = {
    ...coverEntries.value,
    [card.id]: { url: nextURL, version: card.coverVersion }
  }
}

watch(
  allVaultCards,
  (cards) => {
    const activeIds = new Set(cards.map((card) => card.id))
    for (const id of Object.keys(coverEntries.value)) {
      if (!activeIds.has(id)) revokeCoverFor(id)
    }
    for (const card of cards) {
      void loadCoverFor(card)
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
  loadingCoverVersions.clear()
  for (const entry of Object.values(coverEntries.value)) {
    URL.revokeObjectURL(entry.url)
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

function requestDeleteCard(card: UnifiedVaultCard): void {
  pendingDelete.value = card
}

async function confirmDeleteCard(): Promise<void> {
  const card = pendingDelete.value
  if (!card || deleting.value) return
  deleting.value = true
  try {
    await removeVaultDocument(card.id)
    revokeCoverFor(card.id)
    pendingDelete.value = null
    const suffix = card.hasCloudBackup ? '（OSS 云端历史版本不受影响）' : ''
    toast.info(`已从本机工作区移除「${card.name}」${suffix}。`)
  } catch (error) {
    toast.error(`移除失败：${errorMessage(error)}`)
  } finally {
    deleting.value = false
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

function coverPlaceholder(card: UnifiedVaultCard): string {
  if (openingId.value === card.id) return '正在打开…'
  if (card.isRemoteOnly) return '云端设计稿（点击拉取并打开）'
  return '暂无封面预览'
}

function handleDeleteDialogOpen(open: boolean): void {
  if (!open && !deleting.value) pendingDelete.value = null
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
    <div class="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2">
      <div class="col-span-2 min-w-0 sm:col-span-1">
        <h1 class="text-base font-semibold text-surface">工作区文件</h1>
        <p class="mt-0.5 text-xs text-muted">
          所有新建与编辑都会自动实时保存到独立数据目录，软件更新不受影响
          <template v-if="ossConnected">
            · {{ ossBackupEnabled ? '已开启 OSS 自动双向同步' : '已连接 OSS（只读模式，可拉取云端）' }}
          </template>
        </p>
      </div>
      <div class="col-span-2 flex items-center justify-end gap-1.5 sm:col-span-1">
        <AppButton
          v-if="IS_TAURI && ossConnected"
          size="sm"
          variant="outline"
          :disabled="vaultSyncState.status === 'syncing'"
          @click="manualSyncNow"
        >
          {{ vaultSyncState.status === 'syncing' ? '同步中…' : '立即同步 OSS' }}
        </AppButton>
        <AppButton v-if="IS_TAURI" size="sm" variant="outline" @click="openVaultDir">
          打开数据目录
        </AppButton>
        <template v-if="showViewControls">
          <AppSelect
            v-model="kind"
            :label="files.fileKind"
            :options="kindOptions"
            class="w-28 shrink-0"
            data-test-id="home-files-kind"
          />
          <SegmentedControl
            v-model="view"
            required
            label="工作区文件视图"
            :size="isTouch ? 'touch' : 'md'"
            :options="[
              { value: 'grid', label: libraryMessages.gridView },
              { value: 'list', label: libraryMessages.listView }
            ]"
          >
            <template #option="{ option }">
              <icon-lucide-layout-grid v-if="option.value === 'grid'" class="size-3.5" />
              <icon-lucide-list v-else class="size-3.5" />
            </template>
          </SegmentedControl>
        </template>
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
      v-else-if="totalVaultCount === 0 && !query && !hasExternalRecentFiles"
      class="rounded-lg border border-dashed border-border px-4 py-10 text-center text-xs text-muted"
    >
      <p class="font-medium text-surface">还没有工作区文件</p>
      <p class="mt-1">
        点击右上角「设计 / 白板 / 幻灯片」开始创作，所有修改会自动实时保存到独立工作区。
      </p>
    </div>

    <div
      v-else-if="totalVaultCount > 0 && unifiedCards.length === 0 && !query"
      class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted"
    >
      当前类型筛选下暂无工作区文件。
    </div>

    <div
      v-else-if="unifiedCards.length > 0 && view === 'grid'"
      class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      <article
        v-for="card in unifiedCards"
        :key="card.id"
        data-test-id="vault-document-card"
        class="group flex flex-col overflow-hidden rounded-lg border border-border bg-panel transition-colors hover:border-accent/50"
      >
        <button
          type="button"
          class="relative flex aspect-video w-full cursor-pointer items-center justify-center overflow-hidden bg-hover/50 text-xs text-muted"
          :disabled="openingId === card.id"
          @click="openCard(card)"
        >
          <img
            v-if="coverEntries[card.id]"
            :src="coverEntries[card.id].url"
            :alt="card.name"
            class="h-full w-full object-cover"
          />
          <span v-else class="px-3 text-center">
            {{ coverPlaceholder(card) }}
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
              class="flex w-full cursor-pointer items-center gap-1.5 text-start text-xs font-medium text-surface hover:text-accent"
              @click="openCard(card)"
            >
              <component :is="DOCUMENT_KIND_ICONS[card.kind]" class="size-3.5 shrink-0 text-muted" />
              <span class="truncate">{{ card.name }}</span>
            </button>
            <p class="mt-1 text-2xs text-muted">
              {{ formatTime(card.updatedAt) }} · {{ formatStorageBytes(card.byteLength) }}
            </p>
          </div>

          <div class="flex items-center justify-end gap-1 border-t border-border/60 pt-2">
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
              <AppButton
                size="sm"
                variant="ghost"
                class="hover:text-error"
                data-test-id="vault-card-remove"
                @click="requestDeleteCard(card)"
              >
                移除
              </AppButton>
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
        data-test-id="vault-document-row"
        class="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 hover:bg-hover/40"
      >
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <component :is="DOCUMENT_KIND_ICONS[card.kind]" class="size-3.5 shrink-0 text-muted" />
            <div v-if="renamingId === card.id" class="flex items-center gap-1.5">
              <AppInput
                v-model="renameDraft"
                class="h-7 w-48 text-xs"
                @keyup.enter="commitRename(card)"
                @keyup.escape="cancelRename"
              />
              <AppButton size="sm" variant="solid" @click="commitRename(card)">确定</AppButton>
            </div>
            <button
              v-else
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
        <div class="flex shrink-0 items-center gap-1">
          <AppButton
            size="sm"
            variant="outline"
            :disabled="openingId === card.id"
            @click="openCard(card)"
          >
            {{ card.isRemoteOnly ? '拉取并打开' : '打开' }}
          </AppButton>
          <AppButton v-if="!card.isRemoteOnly" size="sm" variant="ghost" @click="startRename(card)">
            重命名
          </AppButton>
          <AppButton v-if="!card.isRemoteOnly" size="sm" variant="ghost" @click="exportCard(card)">
            导出 .fig
          </AppButton>
          <AppButton
            v-if="!card.isRemoteOnly"
            size="sm"
            variant="ghost"
            class="hover:text-error"
            data-test-id="vault-card-remove"
            @click="requestDeleteCard(card)"
          >
            移除
          </AppButton>
        </div>
      </div>
    </div>

    <AppConfirmationDialog
      :open="pendingDelete !== null"
      :heading="deleteConfirmHeading"
      :description="deleteConfirmDescription"
      confirm-label="确认移除"
      cancel-label="取消"
      tone="danger"
      :confirm-loading="deleting"
      @update:open="handleDeleteDialogOpen"
      @confirm="confirmDeleteCard"
      @cancel="pendingDelete = null"
    />
  </section>
</template>
