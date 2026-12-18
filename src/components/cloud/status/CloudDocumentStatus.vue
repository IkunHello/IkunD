<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { StorageQuotaShortfall } from '@/app/integrations/storage'
import type { CloudSyncState } from '@/components/home/cloud/types'
import AppButton from '@/components/ui/button/AppButton.vue'
import { formatBytes } from '@/components/ui/feedback/progress'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import Tip from '@/components/ui/overlay/Tip.vue'
import cloudStatusTheme from '@/theme/cloud/status'

const cloudStatus = tv(cloudStatusTheme)

/**
 * Where the open Cloud document stands, beside its name: saved, saving, waiting on this device,
 * or needing a choice. Opening it says where the file lives and offers what fits the state.
 */
const {
  state,
  workspace,
  host,
  savedAgo = null,
  viewOnly = false,
  atStorageLimit = false,
  canManagePlan = false,
  canManageSpace = false,
  localPersistFailed = false,
  quotaShortfall = null,
  notLive = false,
  canRejoin = false
} = defineProps<{
  state: CloudSyncState
  workspace: string
  host: string
  savedAgo?: string | null
  viewOnly?: boolean
  /** View only because the document's owner holds their whole storage allowance. */
  atStorageLimit?: boolean
  /** The server has a billing portal and this person is the workspace owner. */
  canManagePlan?: boolean
  /** This person owns or administers the workspace and can open Space Manager to free space. */
  canManageSpace?: boolean
  /** Browser local persistence failed; changes are in memory only and must be downloaded. */
  localPersistFailed?: boolean
  /** Exact shortfall bytes when a Cloud save failed due to storage quota. */
  quotaShortfall?: StorageQuotaShortfall | null
  /** The server ended this tab's live session; a conflict or failed save still shows first. */
  notLive?: boolean
  /** Whether rejoining loses nothing, which holds once the tab's changes are saved. */
  canRejoin?: boolean
}>()

const emit = defineEmits<{
  share: []
  openWorkspace: []
  resolve: []
  retry: []
  rejoin: []
  managePlan: []
  saveLocalCopy: []
}>()

const ui = cloudStatus()
const popoverOpen = ref(false)
/** Every action leads somewhere else, so the popover closes first. */
function act(
  action: 'share' | 'openWorkspace' | 'resolve' | 'retry' | 'rejoin' | 'managePlan' | 'saveLocalCopy'
) {
  popoverOpen.value = false
  if (action === 'share') emit('share')
  else if (action === 'managePlan') emit('managePlan')
  else if (action === 'openWorkspace') emit('openWorkspace')
  else if (action === 'resolve') emit('resolve')
  else if (action === 'rejoin') emit('rejoin')
  else if (action === 'saveLocalCopy') emit('saveLocalCopy')
  else emit('retry')
}
const isQuotaBlocked = computed(() => state === 'quota' || (viewOnly && atStorageLimit))
const showsNotLive = computed(
  () =>
    !localPersistFailed &&
    notLive &&
    state !== 'conflict' &&
    state !== 'quota' &&
    state !== 'revoked' &&
    state !== 'error' &&
    state !== 'trashed'
)
const syncAttribute = computed(() => {
  if (localPersistFailed) return 'local-error'
  if (state === 'quota') return 'quota'
  if (state === 'revoked') return 'revoked'
  if (showsNotLive.value) return 'not-live'
  return viewOnly ? 'view' : state
})
const popover = usePopoverUI({ content: 'w-72 p-3' })
const t = useMessages('cloud/editor')
const quotaDetail = computed(() => {
  const m = t.value
  const shortfall = quotaShortfall
  const base =
    shortfall && shortfall.availableBytes !== null && shortfall.shortfallBytes !== null
      ? m.statusQuotaShortfall({
          available: formatBytes(shortfall.availableBytes),
          required: formatBytes(shortfall.requiredBytes),
          shortfall: formatBytes(shortfall.shortfallBytes)
        })
      : m.statusStorageFullDetail
  return canManageSpace ? base : `${base} ${m.statusQuotaAskOwner}`
})
const summary = computed(() => {
  const m = t.value
  if (localPersistFailed) {
    return { label: m.statusLocalSaveFailed, detail: m.statusLocalSaveFailedDetail }
  }
  if (showsNotLive.value) return { label: m.statusNotLive, detail: m.statusNotLiveDetail }
  if (state === 'quota') {
    return { label: m.statusQuotaPending, detail: quotaDetail.value }
  }
  if (state === 'revoked') {
    return { label: m.statusAccessRevoked, detail: m.statusAccessRevokedDetail }
  }
  if (viewOnly && atStorageLimit) {
    return { label: m.statusStorageFull, detail: quotaDetail.value }
  }
  if (viewOnly) return { label: m.viewOnly, detail: m.statusViewOnlyDetail }
  const summaries: Record<CloudSyncState, { label: string; detail: string }> = {
    synced: {
      label: m.statusSavedTo({ workspace }),
      detail: savedAgo ? m.statusSavedAgo({ time: savedAgo }) : m.statusUpToDate
    },
    uploading: { label: m.statusSaving, detail: m.statusUploadingTo({ workspace }) },
    pending: { label: m.statusSavedOnDevice, detail: m.statusUploadsSoon },
    offline: { label: m.statusSavedOnDevice, detail: m.statusOfflineDetail },
    conflict: { label: m.statusConflict, detail: m.statusConflictDetail },
    error: { label: m.saveFailedHeading, detail: m.statusErrorDetail },
    trashed: { label: m.statusTrashed, detail: m.statusTrashedDetail },
    quota: { label: m.statusQuotaPending, detail: quotaDetail.value },
    revoked: { label: m.statusAccessRevoked, detail: m.statusAccessRevokedDetail }
  }
  return summaries[state]
})
</script>

<template>
  <AppPopoverRoot v-model:open="popoverOpen">
    <Tip :label="summary.label" as-child>
      <PopoverTrigger
        :class="ui.trigger()"
        :data-state-sync="syncAttribute"
        :aria-label="summary.label"
      >
        <icon-lucide-triangle-alert v-if="localPersistFailed" class="size-3.5" />
        <icon-lucide-unplug v-else-if="showsNotLive" class="size-3.5" />
        <icon-lucide-hard-drive v-else-if="isQuotaBlocked" class="size-3.5" />
        <icon-lucide-shield-alert v-else-if="state === 'revoked'" class="size-3.5" />
        <icon-lucide-eye v-else-if="viewOnly" class="size-3.5" />
        <icon-lucide-cloud-check v-else-if="state === 'synced'" class="size-3.5" />
        <icon-lucide-loader-circle
          v-else-if="state === 'uploading'"
          class="size-3.5 animate-spin motion-reduce:animate-none"
        />
        <icon-lucide-cloud-off v-else-if="state === 'offline'" class="size-3.5" />
        <icon-lucide-cloud-upload v-else-if="state === 'pending'" class="size-3.5" />
        <icon-lucide-git-compare-arrows v-else-if="state === 'conflict'" class="size-3.5" />
        <icon-lucide-trash-2 v-else-if="state === 'trashed'" class="size-3.5" />
        <icon-lucide-circle-alert v-else class="size-3.5" />
        <span v-if="localPersistFailed" :class="ui.triggerLabel()">{{
          t.statusLocalSaveFailed
        }}</span>
        <span v-else-if="showsNotLive" :class="ui.triggerLabel()">{{ t.statusNotLive }}</span>
        <span v-else-if="state === 'quota'" :class="ui.triggerLabel()">{{
          t.statusStorageFull
        }}</span>
        <span v-else-if="state === 'revoked'" :class="ui.triggerLabel()">{{
          t.statusAccessRevoked
        }}</span>
        <span v-else-if="viewOnly || state === 'conflict'" :class="ui.triggerLabel()">
          {{ viewOnly ? (atStorageLimit ? t.statusStorageFull : t.viewOnly) : t.statusResolve }}
        </span>
      </PopoverTrigger>
    </Tip>
    <PopoverPortal>
      <PopoverContent side="bottom" align="start" :side-offset="6" :class="popover.content">
        <div :class="ui.header()">
          <span :class="ui.headerIcon()" :data-state-sync="syncAttribute">
            <icon-lucide-triangle-alert v-if="localPersistFailed" class="size-4" />
            <icon-lucide-unplug v-else-if="showsNotLive" class="size-4" />
            <icon-lucide-hard-drive v-else-if="isQuotaBlocked" class="size-4" />
            <icon-lucide-shield-alert v-else-if="state === 'revoked'" class="size-4" />
            <icon-lucide-eye v-else-if="viewOnly" class="size-4" />
            <icon-lucide-git-compare-arrows v-else-if="state === 'conflict'" class="size-4" />
            <icon-lucide-circle-alert v-else-if="state === 'error'" class="size-4" />
            <icon-lucide-trash-2 v-else-if="state === 'trashed'" class="size-4" />
            <icon-lucide-cloud-off v-else-if="state === 'offline'" class="size-4" />
            <icon-lucide-cloud class="size-4" v-else />
          </span>
          <div class="min-w-0">
            <p :class="ui.title()">{{ summary.label }}</p>
            <p :class="ui.detail()">{{ summary.detail }}</p>
          </div>
        </div>
        <dl :class="ui.facts()">
          <div :class="ui.fact()">
            <dt>{{ t.workspace }}</dt>
            <dd>{{ workspace }}</dd>
          </div>
          <div :class="ui.fact()">
            <dt>{{ t.server }}</dt>
            <dd>{{ host }}</dd>
          </div>
        </dl>
        <div :class="ui.actions()">
          <AppButton
            v-if="localPersistFailed"
            size="sm"
            color="primary"
            variant="solid"
            @click="act('saveLocalCopy')"
          >
            {{ t.statusSaveLocalCopy }}
          </AppButton>
          <AppButton
            v-else-if="state === 'conflict' && !viewOnly"
            size="sm"
            color="primary"
            variant="solid"
            @click="act('resolve')"
          >
            {{ t.statusChooseVersion }}
          </AppButton>
          <AppButton
            v-else-if="isQuotaBlocked && canManagePlan"
            size="sm"
            color="primary"
            variant="solid"
            @click="act('managePlan')"
          >
            {{ t.statusManagePlan }}
          </AppButton>
          <AppButton
            v-else-if="isQuotaBlocked && canManageSpace"
            size="sm"
            color="primary"
            variant="solid"
            @click="act('openWorkspace')"
          >
            {{ t.statusManageSpace }}
          </AppButton>
          <AppButton
            v-else-if="showsNotLive && canRejoin"
            size="sm"
            color="primary"
            variant="solid"
            @click="act('rejoin')"
          >
            {{ t.statusRejoin }}
          </AppButton>
          <AppButton
            v-if="isQuotaBlocked || state === 'revoked' || state === 'error'"
            size="sm"
            variant="outline"
            @click="act('saveLocalCopy')"
          >
            {{ t.statusSaveLocalCopy }}
          </AppButton>
          <AppButton
            v-if="
              !localPersistFailed &&
              ((state === 'error' || state === 'trashed' || state === 'quota') && !viewOnly)
            "
            size="sm"
            variant="outline"
            @click="act('retry')"
          >
            {{ t.tryAgain }}
          </AppButton>
          <AppButton
            v-if="state !== 'revoked'"
            size="sm"
            variant="outline"
            @click="act('share')"
          >
            <template #leading><icon-lucide-user-plus class="size-3.5" /></template>
            {{ t.share }}
          </AppButton>
          <AppButton
            v-if="!(isQuotaBlocked && canManageSpace && !canManagePlan)"
            size="sm"
            variant="ghost"
            @click="act('openWorkspace')"
          >{{ t.statusOpenWorkspace }}</AppButton>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
