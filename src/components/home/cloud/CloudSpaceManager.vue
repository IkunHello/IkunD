<script setup lang="ts">
import { computed, ref, shallowRef, watch, onUnmounted } from 'vue'

import type { CloudAPIClient } from '@open-pencil/cloud/client'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'

import { broadcastStorageQuotaChanged } from '@/app/cloud/documents/quota-broadcast'
import { formatStorageBytes as size } from '@/app/storage/format-bytes'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialog from '@/components/ui/dialog/AppDialog.vue'
import AppProgress from '@/components/ui/feedback/AppProgress.vue'

import CloudStorageStatus from './CloudStorageStatus.vue'

const { api, workspace } = defineProps<{
  api: CloudAPIClient
  workspace: { id: string; name: string }
}>()
const emit = defineEmits<{ changed: [] }>()
type Page = Awaited<ReturnType<CloudAPIClient['storageFiles']>>
const { locale } = useLocale()
const t = useMessages('cloud/portal/plan')
const open = ref(false)
const currentId = ref(workspace.id)
const owned = shallowRef<Awaited<ReturnType<CloudAPIClient['storageWorkspaces']>>>([])
const current = computed(() => owned.value.find((w) => w.id === currentId.value))
const activeName = computed(
  () => current.value?.name ?? (currentId.value === workspace.id ? workspace.name : '')
)
function switchWorkspace(event: Event) {
  if (busy.value || preview.value || !(event.target instanceof HTMLSelectElement)) return
  const next = event.target.value
  if (!owned.value.some((w) => w.id === next)) return
  reset()
  currentId.value = next
  tab.value = 'files'
  manage.value = false
  void load()
}
type Tab = 'files' | 'trash' | 'revision' | 'image'
const tab = ref<Tab>('files')
const trash = computed(() => tab.value === 'trash')
const resource = computed(() =>
  tab.value === 'image' || tab.value === 'revision' ? tab.value : undefined
)
const permanent = computed(() => tab.value !== 'files')
const manage = ref(false)
const tabs = computed(() => {
  const values: { key: Tab; title: string }[] = [
    { key: 'files', title: t.value.spaceFiles },
    { key: 'trash', title: t.value.spaceTrash }
  ]
  if (manage.value)
    values.push(
      { key: 'image', title: t.value.spaceUnused },
      { key: 'revision', title: t.value.spaceAuto }
    )
  return values
})
const sort = ref<'size' | 'updated'>('size')
const search = ref('')
const page = shallowRef<Page>()
const storage = shallowRef<{
  usedBytes: number
  reservedBytes: number
  totalBytes: number | null
  storageFull: boolean
}>()
const selected = ref<string[]>([])
const preview = shallowRef<Page['items']>()
const busy = ref(false)
const failed = ref(false)
const done = ref(0)
const failures = ref<{ id: string; name: string }[]>([])
const history = ref<string[]>([])
const cursor = ref('')
const eligible = computed(
  () => page.value?.items.filter((row) => row.canClean).map((row) => row.id) ?? []
)
const free = computed(() =>
  permanent.value ? (preview.value?.reduce((sum, row) => sum + row.releasable, 0) ?? 0) : 0
)
let epoch = 0
function reset() {
  epoch++
  search.value = ''
  preview.value = undefined
  page.value = undefined
  storage.value = undefined
  selected.value = []
  history.value = []
  cursor.value = ''
  failures.value = []
  done.value = 0
  failed.value = false
  busy.value = false
}
onUnmounted(() => {
  epoch++
})
watch(
  () => workspace.id,
  () => {
    open.value = false
    reset()
  }
)
function toggle(value: boolean) {
  if (busy.value && preview.value) return
  reset()
  owned.value = []
  currentId.value = workspace.id
  open.value = value
  tab.value = 'files'
  manage.value = false
  if (value) void load()
}
async function load(keepResult = false) {
  const stamp = ++epoch
  const id = currentId.value
  busy.value = true
  failed.value = false
  selected.value = []
  preview.value = undefined
  page.value = undefined
  if (!keepResult) {
    done.value = 0
    failures.value = []
  }
  try {
    const [result, { usage, limits }, spaces] = await Promise.all([
      api.storageFiles(id, {
        resource: resource.value,
        trash: trash.value,
        sort: sort.value,
        search: search.value.trim(),
        cursor: cursor.value || undefined
      }),
      api.getWorkspaceEntitlements(id),
      !keepResult && owned.value.length ? owned.value : api.storageWorkspaces().catch(() => null)
    ])
    if (stamp !== epoch) return
    if (spaces && spaces.some((w) => w.id === id) && usage.scope !== 'workspace')
      owned.value = spaces
    else if (id === workspace.id) owned.value = []
    else throw new Error('Workspace ownership changed')
    manage.value = result.canManageResources === true
    page.value = result
    storage.value = {
      usedBytes: usage.committedStorageBytes,
      reservedBytes: usage.reservedStorageBytes,
      totalBytes: limits.maximumStorageBytes,
      storageFull: usage.storageFull ?? false
    }
  } catch {
    if (stamp === epoch) {
      failed.value = true
      storage.value = undefined
      owned.value = []
      currentId.value = workspace.id
      history.value = []
      cursor.value = ''
    }
  } finally {
    if (stamp === epoch) busy.value = false
  }
}
function first() {
  cursor.value = ''
  history.value = []
  void load()
}
function move(next: boolean) {
  if (next) {
    history.value.push(cursor.value)
    cursor.value = page.value?.next ?? ''
  } else cursor.value = history.value.pop() ?? ''
  void load()
}
function filter(value: Tab) {
  tab.value = value
  search.value = ''
  first()
}
function cancelPreview() {
  preview.value = undefined
  selected.value = selected.value.filter((id) => eligible.value.includes(id))
}
function retryFailed() {
  selected.value = failures.value.map((row) => row.id)
  void review()
}
async function review() {
  if (busy.value || !selected.value.length) return
  busy.value = true
  const stamp = ++epoch
  done.value = 0
  failures.value = []
  try {
    const result = await api.storageFiles(currentId.value, {
      resource: resource.value,
      trash: trash.value,
      sort: sort.value,
      preview: [...selected.value]
    })
    if (stamp !== epoch) return
    if (
      result.items.length !== selected.value.length ||
      result.items.some((row) => !row.canClean || !row.token)
    )
      throw new Error()
    preview.value = result.items
  } catch {
    if (stamp === epoch) failed.value = true
  } finally {
    if (stamp === epoch) busy.value = false
  }
}
async function apply() {
  if (busy.value || !preview.value) return
  const rows = preview.value
  const id = currentId.value
  const stamp = ++epoch
  busy.value = true
  for (const row of rows) {
    if (stamp !== epoch) return
    try {
      await api.storageClean(id, {
        id: row.id,
        token: row.token,
        resource: resource.value,
        trash: trash.value
      })
      if (stamp === epoch) done.value++
    } catch {
      if (stamp === epoch) failures.value.push({ id: row.id, name: row.name })
    }
  }
  if (stamp !== epoch) return
  if (done.value > 0 && (trash.value || resource.value)) {
    broadcastStorageQuotaChanged(id)
  }
  emit('changed')
  cursor.value = ''
  history.value = []
  await load(true)
}
</script>

<template>
  <AppButton size="sm" @click="toggle(true)">
    <template #leading><icon-lucide-hard-drive class="size-4" /></template>{{ t.spaceManage }}
  </AppButton>
  <AppDialog
    :open="open"
    :heading="t.spaceManage"
    :description="activeName"
    size="lg"
    :show-close="!busy || !preview"
    @update:open="toggle"
  >
    <div class="flex min-w-0 flex-col gap-4 max-sm:gap-2 text-sm">
      <div v-if="storage" class="rounded-xl bg-hover p-4 max-sm:p-2">
        <div class="mb-2 flex items-baseline justify-between gap-2">
          <span class="text-xs text-muted">{{
            !current && storage.totalBytes === null ? t.spaceTeam : t.spacePool
          }}</span>
          <span class="font-semibold tabular-nums"
            >{{ size(storage.usedBytes) }}
            <template v-if="storage.totalBytes !== null">
              / {{ size(storage.totalBytes) }}</template
            ></span
          >
        </div>
        <AppProgress
          v-if="storage.totalBytes !== null"
          :amount="{
            value: Math.min(storage.usedBytes, storage.totalBytes),
            max: storage.totalBytes
          }"
          :aria-label="t.planStorage"
          :ui="{ root: 'w-full mb-2' }"
        />
        <CloudStorageStatus :storage="storage" />
        <div
          v-if="current && owned.length > 1"
          class="mt-3 flex flex-wrap items-center gap-2 border-t border-current/10 pt-3 text-xs"
        >
          <label class="flex min-w-0 flex-1 items-center gap-2">
            <span class="shrink-0 text-muted">{{ t.spaceTeam }}</span>
            <select
              :value="currentId"
              :aria-label="t.spaceTeam"
              class="min-w-0 flex-1 truncate rounded-md bg-panel px-2 py-1.5"
              :disabled="busy || !!preview"
              @change="switchWorkspace"
            >
              <option v-for="item in owned" :key="item.id" :value="item.id">
                {{ item.name }} · {{ size(item.committedBytes) }}
              </option>
            </select>
          </label>
          <span v-if="current.reservedBytes" class="text-muted">{{
            t.storageReserved({ size: size(current.reservedBytes) })
          }}</span>
        </div>
      </div>
      <template v-if="preview">
        <div
          role="alert"
          class="rounded-lg border border-current p-3"
          :class="permanent ? 'text-red-600' : 'text-muted'"
        >
          <p class="font-semibold">
            {{ permanent ? t.spacePurge : t.spaceMove }} · {{ preview.length }}
          </p>
          <p v-if="resource">
            {{ resource === 'image' ? t.spaceUnused : t.spaceAuto }} · {{ t.spaceSafe }}
          </p>
          <p>{{ permanent ? t.spaceForever : t.spaceKept }}</p>
          <p>{{ t.spaceRelease }} · {{ size(free) }}</p>
        </div>
        <div class="max-h-[30vh] overflow-auto">
          <div v-for="row in preview" :key="row.id" class="flex justify-between gap-3 py-1">
            <span class="break-all"
              >{{ row.name
              }}<small v-if="resource" class="block text-muted">{{
                new Date(row.updated).toLocaleString(locale)
              }}</small></span
            ><span class="shrink-0">{{ size(row.bytes) }}</span>
          </div>
        </div>
        <p v-if="busy" role="status">{{ done + failures.length }} / {{ preview.length }}</p>
      </template>
      <template v-else>
        <div class="flex flex-wrap items-center gap-2">
          <AppButton
            v-for="mode in tabs"
            :key="mode.key"
            :disabled="busy"
            :variant="tab === mode.key ? 'solid' : 'ghost'"
            :color="tab === mode.key ? 'primary' : 'neutral'"
            @click="filter(mode.key)"
            >{{ mode.title }}</AppButton
          >
          <form
            class="ml-auto flex min-w-0 gap-1 max-sm:order-last max-sm:flex-1 max-sm:basis-40"
            @submit.prevent="first"
          >
            <input
              v-model="search"
              maxlength="255"
              :disabled="busy"
              :placeholder="t.spaceFind"
              :aria-label="t.spaceFind"
              class="w-32 max-sm:min-w-0 max-sm:flex-1 rounded-md border border-current/20 bg-transparent px-2 text-xs"
            />
            <AppButton type="submit" :disabled="busy">{{ t.spaceFind }}</AppButton>
          </form>
          <select
            v-model="sort"
            :disabled="busy"
            :aria-label="t.spaceSort"
            class="rounded-md max-sm:ml-auto bg-panel p-1 text-xs"
            @change="first"
          >
            <option value="size">{{ t.spaceLargest }}</option>
            <option value="updated">{{ t.spaceRecent }}</option>
          </select>
        </div>
        <p v-if="done || failures.length" role="status" class="break-words text-xs">
          {{ t.spaceDone }} {{ done }}
          <span v-if="failures.length" class="text-red-600"
            >{{ t.spaceFailed }} {{ failures.map((row) => row.name).join('、') }}</span
          >
          <AppButton v-if="failures.length && !busy && !failed" @click="retryFailed"
            >{{ t.spaceRetryFailed }} ({{ failures.length }})</AppButton
          >
        </p>
        <p v-if="failed" role="alert">
          {{ t.spaceRetry }} <AppButton @click="first">{{ t.spaceRefresh }}</AppButton>
        </p>
        <p v-else-if="busy" role="status">{{ t.spaceLoading }}</p>
        <template v-else-if="page">
          <div
            class="max-h-[38vh] max-sm:max-h-[26dvh] overflow-auto rounded-lg border border-current/10"
          >
            <table class="w-full table-fixed text-left text-xs">
              <thead class="sticky top-0 bg-panel text-muted">
                <tr>
                  <th class="w-9 p-2">
                    <input
                      type="checkbox"
                      :aria-label="t.spaceAll"
                      :disabled="!eligible.length"
                      :checked="eligible.length > 0 && selected.length === eligible.length"
                      :indeterminate="selected.length > 0 && selected.length < eligible.length"
                      @change="selected = selected.length === eligible.length ? [] : [...eligible]"
                    />
                  </th>
                  <th class="py-3">
                    {{
                      resource === 'image'
                        ? t.spaceUnused
                        : resource === 'revision'
                          ? t.spaceAuto
                          : t.spaceFiles
                    }}
                  </th>
                  <th class="w-24 max-sm:hidden">{{ t.spaceDate }}</th>
                  <th class="w-24 text-right max-sm:w-16">{{ t.spaceSize }}</th>
                  <th class="w-28 pr-3 text-right max-sm:w-20 max-sm:pr-1">{{ t.spaceRelease }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in page.items"
                  :key="row.id"
                  class="border-t border-current/10 hover:bg-hover"
                >
                  <td class="p-2">
                    <input
                      v-model="selected"
                      type="checkbox"
                      :value="row.id"
                      :aria-label="row.name"
                      :disabled="!row.canClean"
                    />
                  </td>
                  <td class="py-3 pr-2 max-sm:py-1">
                    <details v-if="row.currentBytes !== undefined">
                      <summary class="cursor-pointer truncate" :title="row.name">
                        {{ row.name }}
                      </summary>
                      <dl class="mt-2 flex flex-col gap-1 text-muted">
                        <div
                          v-for="line in [
                            { label: t.spaceCurrent, bytes: row.currentBytes },
                            {
                              label: t.spaceVersions,
                              bytes: Math.max(0, row.bytes - row.currentBytes)
                            },
                            {
                              label: t.spaceRetained,
                              bytes: Math.max(0, row.bytes - row.releasable)
                            }
                          ]"
                          :key="line.label"
                          class="flex flex-wrap justify-between gap-x-2"
                        >
                          <dt>{{ line.label }}</dt>
                          <dd class="tabular-nums">{{ size(line.bytes) }}</dd>
                        </div>
                      </dl>
                    </details>
                    <span v-else class="block truncate" :title="row.name">{{ row.name }}</span>
                    <small v-if="resource" class="block text-muted">{{
                      new Date(row.updated).toLocaleString(locale)
                    }}</small>
                  </td>
                  <td class="text-muted max-sm:hidden">
                    {{ new Date(row.updated).toLocaleDateString(locale) }}
                  </td>
                  <td class="text-right tabular-nums">{{ size(row.bytes) }}</td>
                  <td class="pr-3 text-right tabular-nums max-sm:pr-1">
                    {{ row.canClean ? size(row.releasable) : '—' }}
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-if="!page.items.length" class="p-6 text-center text-muted">{{ t.spaceEmpty }}</p>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span v-if="!resource">{{ t.spaceImages }} · {{ size(page.imageBytes) }}</span>
            <div>
              <AppButton :disabled="!history.length" @click="move(false)">{{
                t.spacePrev
              }}</AppButton
              >{{ history.length + 1
              }}<AppButton :disabled="!page.next" @click="move(true)">{{ t.spaceNext }}</AppButton>
            </div>
          </div>
          <p class="text-xs text-muted">{{ resource ? t.spaceSafe : t.spaceExplain }}</p>
        </template>
      </template>
    </div>
    <template #footer>
      <AppButton v-if="preview" :disabled="busy" @click="cancelPreview">{{
        t.spaceBack
      }}</AppButton>
      <AppButton
        v-if="preview"
        :disabled="busy"
        :class="permanent ? 'bg-red-600 text-white hover:bg-red-700' : ''"
        variant="solid"
        color="primary"
        @click="apply"
        >{{ permanent ? t.spacePurge : t.spaceMove }}</AppButton
      >
      <AppButton
        v-else
        variant="solid"
        color="primary"
        :disabled="failed || busy || !selected.length"
        @click="review"
        >{{ t.spaceReview }} ({{ selected.length }})</AppButton
      >
    </template>
  </AppDialog>
</template>
