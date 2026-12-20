<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import { computed, ref } from 'vue'

import type { DocumentKind } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'
import { useDocumentWorkspace } from '@open-pencil/vue/document/workspace'
import { useMessages, useLocale } from '@open-pencil/vue/i18n'

import { CLOUD_INCLUDED, CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/integration'
import { useHomeLocations } from '@/app/home/locations'
import {
  activeStorageProviderID,
  storagePreferencesComplete,
  type StorageDocument,
  type StorageLocation
} from '@/app/integrations/storage'
import { aliyunOssProfile } from '@/app/integrations/storage/aliyun-oss/store'
import { recentDocumentKind, type RecentDocument } from '@/app/recent-files'
import {
  matchingRecentFiles,
  openRecentDocument,
  useRecentFilesWorkspace
} from '@/app/recent-files/workspace'
import { openSettingsDialog } from '@/app/settings/dialog'
import { openFileDialog } from '@/app/shell/menu/use'
import { toast } from '@/app/shell/ui'
import {
  downloadMigrationBundle,
  exportRecoveryMigrationBundle,
  importMigrationBundle,
  parseMigrationBundle
} from '@/app/storage/migration/bundle'
import { createStoredDocument } from '@/app/storage/workspace/create'
import { createStorageWorkspaceSource } from '@/app/storage/workspace/source'
import { vaultDocuments } from '@/app/storage/vault/store'
import { vaultSyncState } from '@/app/storage/vault/sync'
import { recoverable, refreshRecoverableSnapshots } from '@/app/tabs/recovery'
import {
  CloudSharedSection,
  CloudTrashSection,
  CloudWorkspaceSection
} from '@/components/cloud/integration'
import { ofKind, type DocumentKindFilter } from '@/components/home/document/filter'
import HomeLayout from '@/components/home/HomeLayout.vue'
import HomeOssSection from '@/components/home/oss/HomeOssSection.vue'
import RecentFilesSection from '@/components/home/recent/RecentFilesSection.vue'
import RecoverySection from '@/components/home/recovery/RecoverySection.vue'
import HomeSearchActions from '@/components/home/search/HomeSearchActions.vue'
import HomeLocationMenu from '@/components/home/sidebar/HomeLocationMenu.vue'
import HomeSidebar from '@/components/home/sidebar/HomeSidebar.vue'
import HomeVaultSection from '@/components/home/vault/HomeVaultSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'

const emit = defineEmits<{ 'new-document': [kind: DocumentKind] }>()
const files = useMessages('files')
const settings = useMessages('settings')
const { locale } = useLocale()
const view = useLocalStorage<'grid' | 'list'>('open-pencil:home-files-view', 'grid')
/** Which kind of file Home lists, as Figma's file filter picks; a file of unknown kind shows in all. */
const kindFilter = useLocalStorage<DocumentKindFilter>('open-pencil:home-files-kind', 'all')
const query = ref('')
const openError = ref<string | null>(null)
const storageConfigured = ref(storagePreferencesComplete(activeStorageProviderID.value))
const places = useHomeLocations()

/** A new document lands in the place Home shows: a Cloud workspace, the bucket, or a local file. */
function newDocument(kind: DocumentKind) {
  // Until Cloud answers, the chosen workspace is unknown, and a local file is not what was meant.
  if (places.settling.value) return
  const target = newDesignTarget.value
  if (target) void createStoredDocument(target.location, kind)
  else emit('new-document', kind)
}

const workspace = useRecentFilesWorkspace()

const documents = workspace.documents

const storageWorkspace = useDocumentWorkspace<StorageDocument>({
  source: createStorageWorkspaceSource((snapshot) => {
    storageConfigured.value = snapshot.configured
  }),
  refreshInterval: 60_000,
  previewConcurrency: 6
})
const storageDocuments = storageWorkspace.documents
/** The Aliyun OSS repository as the sidebar lists it, or a prompt to set it up. */
const sidebarStorage = computed(() => {
  const oss = aliyunOssProfile.value
  if (!oss) return { label: '我的 OSS', detail: settings.value.notConfigured }
  return { label: oss.alias, detail: oss.bucket }
})
/** Where New design creates, named on the button; a local file when this is null. */
const newDesignTarget = computed<{ location: StorageLocation; label: string } | null>(() => {
  const workspace = places.workspace.value
  const serverId = places.serverId.value
  if (
    workspace &&
    serverId &&
    workspace.role !== 'viewer' &&
    workspace.role !== 'developer' &&
    !workspace.public
  ) {
    return {
      location: {
        providerId: CLOUD_STORAGE_PROVIDER_ID,
        profileId: serverId,
        containerId: workspace.id
      },
      label: workspace.name
    }
  }
  // Shared documents belong to other people's workspaces, Trash to none, and what is made in the
  // community gallery is public at once, so a new one goes to the person's own.
  const own = places.workspaces.value.find(
    (entry) => entry.role !== 'viewer' && entry.role !== 'developer' && !entry.public
  )
  const kind = places.location.value.kind
  if ((kind === 'shared' || kind === 'trash' || workspace?.public) && own && serverId) {
    return {
      location: { providerId: CLOUD_STORAGE_PROVIDER_ID, profileId: serverId, containerId: own.id },
      label: own.name
    }
  }
  if (places.location.value.kind === 'storage' && storageConfigured.value) {
    return {
      location: { providerId: activeStorageProviderID.value },
      label: sidebarStorage.value.label
    }
  }
  return null
})
const normalizedQuery = computed(() => query.value.trim().toLocaleLowerCase(locale.value))
const searchedRecentFiles = computed(() =>
  matchingRecentFiles(documents.value, normalizedQuery.value, locale.value)
)
const filteredRecentFiles = computed(() =>
  searchedRecentFiles.value.filter((document) =>
    ofKind(recentDocumentKind(document), kindFilter.value)
  )
)
const filteredRecoverable = computed(() =>
  recoverable.value.filter((snapshot) =>
    snapshot.documentName.toLocaleLowerCase(locale.value).includes(normalizedQuery.value)
  )
)
// Recent files counts matches before its kind filter, so its kind control stays to switch kinds.
// OSS view handles its own empty/search feedback.
const hasMatchingVaultDocs = computed(() => {
  if (!normalizedQuery.value) return false
  return (
    vaultDocuments.value.some((doc) =>
      doc.name.toLocaleLowerCase(locale.value).includes(normalizedQuery.value)
    ) ||
    vaultSyncState.remoteOnlyDocs.some((doc) =>
      doc.name.toLocaleLowerCase(locale.value).includes(normalizedQuery.value)
    )
  )
})
const noSearchMatches = computed(() => {
  if (!normalizedQuery.value) return false
  if (places.location.value.kind === 'storage') return false
  if (places.location.value.kind === 'recovery') return filteredRecoverable.value.length === 0
  if (filteredRecoverable.value.length > 0 || hasMatchingVaultDocs.value) return false
  return searchedRecentFiles.value.length === 0
})

async function openRecent(document: RecentDocument): Promise<void> {
  openError.value = null
  try {
    // Before the storage list first loads, an empty list would hide the revision to check.
    const listed = storageWorkspace.lastRefreshedAt.value ? storageDocuments.value : undefined
    await openRecentDocument(document, listed)
  } catch (error) {
    openError.value = errorMessage(error)
  }
}

const migrationBusy = ref(false)

async function exportRecoveryBackup(): Promise<void> {
  if (migrationBusy.value) return
  migrationBusy.value = true
  try {
    const bundle = await exportRecoveryMigrationBundle()
    downloadMigrationBundle(bundle)
    toast.info(`已导出 ${bundle.drafts.length} 份草稿备份（不含任何密钥）。`)
  } catch (error) {
    toast.error(`导出草稿备份失败：${errorMessage(error)}`)
  } finally {
    migrationBusy.value = false
  }
}

async function onImportBackupFile(event: Event): Promise<void> {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !input.files?.[0]) return
  const file = input.files[0]
  input.value = ''
  if (migrationBusy.value) return
  migrationBusy.value = true
  try {
    const text = await file.text()
    const bundle = parseMigrationBundle(text)
    if (!bundle) {
      toast.error('无法识别的备份文件格式，未改动现有草稿。')
      return
    }
    const result = await importMigrationBundle(bundle)
    await refreshRecoverableSnapshots()
    toast.info(
      `导入完成：新增 ${result.imported} 份，冲突保留副本 ${result.conflictsPreserved} 份，跳过重复 ${result.duplicatesSkipped} 份，拒绝损坏 ${result.corruptedRejected} 份。`
    )
  } catch (error) {
    toast.error(`导入草稿备份失败：${errorMessage(error)}`)
  } finally {
    migrationBusy.value = false
  }
}
</script>

<template>
  <HomeLayout data-test-id="recent-files-home">
    <template #sidebar>
      <HomeSidebar
        :cloud="CLOUD_INCLUDED"
        :active="places.active.value"
        :account="places.account.value"
        :checking="places.checking.value"
        :workspaces="places.workspaces.value"
        :recoverable-count="recoverable.length"
        :storage="sidebarStorage"
        @select="places.select"
        @open-local-file="openFileDialog"
        @open-settings="openSettingsDialog('general')"
        @connect="places.connect"
        @open-account="places.openAccount"
        @storage-settings="places.storageSettings"
        @switch-server="places.connect"
        @new-workspace="places.newWorkspace"
        @sign-out="places.signOut"
      />
    </template>
    <HomeSearchActions
      v-model="query"
      :destination="newDesignTarget?.label ?? null"
      :creating-disabled="places.settling.value"
      @new-document="newDocument"
    >
      <template #location>
        <HomeLocationMenu
          :cloud="CLOUD_INCLUDED"
          :active="places.active.value"
          :account="places.account.value"
          :checking="places.checking.value"
          :workspaces="places.workspaces.value"
          :storage="sidebarStorage"
          @select="places.select"
          @connect="places.connect"
          @new-workspace="places.newWorkspace"
        />
      </template>
    </HomeSearchActions>

    <p v-if="openError" class="mb-4 text-xs text-error" role="alert">{{ openError }}</p>
    <!-- Unsaved work is this device's, so it shows in every place. -->
    <RecoverySection
      v-if="places.location.value.kind !== 'recovery'"
      :view="view"
      :snapshots="filteredRecoverable"
    />
    <!-- Nothing until Cloud says which workspace Home opens on. -->
    <template v-if="places.settling.value" />
    <CloudWorkspaceSection
      v-else-if="places.workspace.value && places.serverId.value"
      :server-id="places.serverId.value"
      :workspace="places.workspace.value"
      :query="normalizedQuery"
    />
    <CloudSharedSection
      v-else-if="places.location.value.kind === 'shared' && places.serverId.value"
      :server-id="places.serverId.value"
      :query="normalizedQuery"
    />
    <CloudTrashSection
      v-else-if="places.location.value.kind === 'trash' && places.serverId.value"
      :server-id="places.serverId.value"
      :query="normalizedQuery"
    />
    <template v-else>
      <p
        v-if="noSearchMatches"
        class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted"
      >
        {{ files.noMatchingFiles({ query: query.trim() }) }}
      </p>

      <HomeVaultSection
        v-if="!noSearchMatches && places.location.value.kind === 'recent'"
        v-model:view="view"
        v-model:kind="kindFilter"
        :query="normalizedQuery"
        :has-external-recent-files="documents.length > 0"
      />

      <RecentFilesSection
        v-if="!noSearchMatches && places.location.value.kind === 'recent' && documents.length > 0"
        v-model:view="view"
        v-model:kind="kindFilter"
        :workspace="workspace"
        :documents="filteredRecentFiles"
        :query="normalizedQuery"
        :show-controls="false"
        @open="openRecent"
      />

      <section v-if="places.location.value.kind === 'recovery'" data-test-id="home-recovery-page">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0">
            <h2 class="text-base font-semibold">草稿与迁移</h2>
            <p class="mt-0.5 text-xs text-muted">
              管理未保存的外部文件恢复草稿，或导出/导入旧版草稿备份包。
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <AppButton
              size="sm"
              variant="outline"
              :disabled="migrationBusy || recoverable.length === 0"
              data-test-id="home-recovery-export"
              @click="exportRecoveryBackup"
            >
              导出草稿备份
            </AppButton>
            <label class="inline-flex">
              <input
                type="file"
                accept="application/json,.json"
                class="sr-only"
                :disabled="migrationBusy"
                data-test-id="home-recovery-import-input"
                @change="onImportBackupFile"
              />
              <span
                class="inline-flex cursor-pointer items-center rounded-md border border-border bg-panel px-2.5 py-1.5 text-xs font-medium text-surface hover:bg-hover"
              >
                导入旧版草稿
              </span>
            </label>
          </div>
        </div>
        <RecoverySection
          v-if="filteredRecoverable.length"
          :view="view"
          :snapshots="filteredRecoverable"
        />
        <div
          v-else-if="!normalizedQuery"
          class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted"
        >
          <p>暂无未保存的恢复草稿。</p>
        </div>
      </section>

      <HomeOssSection
        v-if="places.location.value.kind === 'storage'"
        :query="normalizedQuery"
      />
    </template>
  </HomeLayout>
</template>
