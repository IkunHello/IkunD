<script setup lang="ts">
import { useHead } from '@unhead/vue'
import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'
import { useForm } from 'vee-validate'
import { computed, reactive, ref, useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'

import type { DocumentKind } from '@open-pencil/scene-graph'
import { useMessages, useLocale } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { workbenchDocumentAddress } from '@/app/cloud-portal/editor-navigation'
import { useWorkbenchAccess } from '@/app/cloud-portal/workbench/access'
import { useWorkbenchOrganization } from '@/app/cloud-portal/workbench/organization'
import { useWorkbenchPages } from '@/app/cloud-portal/workbench/pages'
import { projectPages } from '@/app/cloud-portal/workbench/project'
import { useWorkbench } from '@/app/cloud-portal/workbench/use'
import { workbenchUI } from '@/components/cloud-portal/workbench/ui'
import WorkbenchAccessDialog from '@/components/cloud-portal/workbench/WorkbenchAccessDialog.vue'
import WorkbenchOrganization from '@/components/cloud-portal/workbench/WorkbenchOrganization.vue'
import WorkbenchPageDialogs from '@/components/cloud-portal/workbench/WorkbenchPageDialogs.vue'
import WorkbenchPageMenu from '@/components/cloud-portal/workbench/WorkbenchPageMenu.vue'
import WorkbenchPagePreview from '@/components/cloud-portal/workbench/WorkbenchPagePreview.vue'
import WorkbenchProjectCard from '@/components/cloud-portal/workbench/WorkbenchProjectCard.vue'
import WorkbenchSidebar from '@/components/cloud-portal/workbench/WorkbenchSidebar.vue'
import WorkbenchTrash from '@/components/cloud-portal/workbench/WorkbenchTrash.vue'
import CloudSpaceManager from '@/components/home/cloud/CloudSpaceManager.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppFormDialog from '@/components/ui/dialog/AppFormDialog.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import AppSkeleton from '@/components/ui/feedback/AppSkeleton.vue'
import AppFormField from '@/components/ui/input/AppFormField.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

const route = useRoute()
const pageAddress = (id: string) => workbenchDocumentAddress(id, route.fullPath)
const t = useMessages('cloud/portal/workbench')
const model = useWorkbench()
const access = useWorkbenchAccess(model)
const organization = useWorkbenchOrganization(model)
const pageActions = useWorkbenchPages(model, organization)
const o = reactive(organization)
const storedLayout = useLocalStorage('ikund:workbench-layout', 'grid')
const layout = computed<'grid' | 'list'>({
  get: () => (storedLayout.value === 'list' ? 'list' : 'grid'),
  set: (value) => {
    storedLayout.value = value
  }
})
const sort = ref('updated')
const kindFilter = ref('all')
const { locale } = useLocale()
const controls = useTemplateRef<InstanceType<typeof WorkbenchOrganization>>('organizationControls')
const isProjectIndex = computed(() => model.view.value === 'team' && !o.current && !o.unfiled)
const showPages = computed(
  () => model.view.value !== 'trash' && (!isProjectIndex.value || !!model.search.value.trim())
)
const heading = computed(() => o.current?.name ?? (o.unfiled ? t.value.unfiled : model.title.value))
const date = (value: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(value))
const contents = (id: string) => projectPages(id, o.data, model.documents.value)
const folderUpdated = (id: string, updatedAt: string) => {
  const page = contents(id)[0]
  return page && page.updatedAt > updatedAt ? page.updatedAt : updatedAt
}
const visibleFolders = computed(() => {
  if (model.view.value !== 'team' || o.unfiled) return []
  const query = model.search.value.trim().toLowerCase()
  return o.children
    .filter(
      (folder) =>
        !query ||
        folder.name.toLowerCase().includes(query) ||
        contents(folder.id).some((page) => page.name.toLowerCase().includes(query))
    )
    .sort((a, b) =>
      sort.value === 'name'
        ? a.name.localeCompare(b.name)
        : folderUpdated(b.id, b.updatedAt).localeCompare(folderUpdated(a.id, a.updatedAt))
    )
})
const visiblePages = computed(() => {
  if (!showPages.value) return []
  return organization
    .filter(model.filtered.value)
    .filter((page) => kindFilter.value === 'all' || page.kind === kindFilter.value)
    .sort((a, b) =>
      sort.value === 'name' ? a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt)
    )
})
const visibleTrash = computed(() =>
  model.trashed.value
    .filter((page) => page.name.toLowerCase().includes(model.search.value.trim().toLowerCase()))
    .sort((a, b) =>
      sort.value === 'name' ? a.name.localeCompare(b.name) : b.deletedAt.localeCompare(a.deletedAt)
    )
)
const account = computed(() => model.portal.account.value)
const w = reactive(model)
const a = reactive(access)
const ui = computed(() => workbenchUI({ view: layout.value }))
useHead({ title: () => t.value.files })
const createOpen = ref(false)
const creatingTeam = ref(false)
const kind = ref<DocumentKind>('design')
const form = useForm({
  validationSchema: v.object({
    name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(100))
  }),
  initialValues: { name: '' }
})
const [name, nameAttrs] = form.defineField('name')
function showCreate(team = false) {
  creatingTeam.value = team
  kind.value = 'design'
  form.resetForm({ values: { name: team ? '' : t.value.defaultName } })
  w.error = null
  createOpen.value = true
}
const submit = form.handleSubmit(async (values) => {
  const success = creatingTeam.value
    ? await w.createTeam(values.name)
    : await w.createDocument(values.name, kind.value, o.current?.id)
  if (success) createOpen.value = false
})
async function refresh() {
  await Promise.all([w.load(), o.load()])
}
const kinds = () => [
  { value: 'design' as const, label: t.value.design },
  { value: 'board' as const, label: t.value.whiteboard },
  { value: 'slides' as const, label: t.value.slides }
]
const kindName = (value: DocumentKind) => kinds().find((item) => item.value === value)?.label
</script>

<template>
  <div :class="ui.root()" data-test-id="workbench">
    <WorkbenchSidebar
      :workbench="model"
      :organization="organization"
      @create-team="showCreate(true)"
      @create-project="controls?.show('project')"
      @manage-team="w.selected && a.showTeam(w.selected)"
    />
    <main :class="ui.main()">
      <header :class="ui.toolbar()">
        <span class="truncate text-xs text-muted">{{
          w.selected?.personal ? t.personal : w.selected?.name
        }}</span>
        <div class="flex items-center gap-2">
          <CloudSpaceManager
            v-if="w.selected"
            :key="w.selected.id"
            :api="model.api"
            :workspace="w.selected"
            @changed="refresh"
          />
          <IconButton :label="t.refresh" @click="refresh"
            ><icon-lucide-refresh-cw class="size-4"
          /></IconButton>
          <AppButton
            v-if="w.canCreate"
            color="primary"
            variant="solid"
            :disabled="w.busy || w.loading || o.loading"
            @click="isProjectIndex ? controls?.show('project') : showCreate()"
          >
            <icon-lucide-plus class="size-3.5" />{{ isProjectIndex ? t.newProject : t.newBoard }}
          </AppButton>
          <AppButton
            v-if="w.selected && w.view === 'team'"
            variant="outline"
            @click="a.showTeam(w.selected)"
          >
            <icon-lucide-users class="size-3.5" />{{ t.manageTeam }}
          </AppButton>
        </div>
      </header>
      <section :class="ui.content()">
        <div :class="ui.titleRow()">
          <div class="flex min-w-0 flex-1 items-center gap-3 max-sm:basis-full">
            <span
              class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-panel-secondary text-muted"
            >
              <icon-lucide-trash-2 v-if="w.view === 'trash'" class="size-6" />
              <icon-lucide-folder v-else-if="o.current" class="size-6" />
              <icon-lucide-users v-else-if="w.view === 'team'" class="size-6" />
              <icon-lucide-clock-3 v-else-if="w.view === 'recent'" class="size-6" />
              <icon-lucide-share-2 v-else class="size-6" />
            </span>
            <div class="min-w-0">
              <h1 :class="ui.title()">{{ heading }}</h1>
              <p :class="ui.description()">
                {{
                  w.view === 'trash'
                    ? t.trashHint
                    : isProjectIndex
                      ? t.projectsDescription
                      : w.view === 'shared'
                        ? t.documentHint
                        : t.organizationHint
                }}
              </p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <AppSelect
              v-if="showPages"
              v-model="kindFilter"
              :label="t.filterType"
              :ui="{ trigger: 'w-auto min-w-28' }"
              :options="[{ value: 'all', label: t.allTypes }, ...kinds()]"
            />
            <AppSelect
              v-model="sort"
              :label="t.sortBy"
              :ui="{ trigger: 'w-auto min-w-28' }"
              :options="[
                { value: 'updated', label: t.lastModified },
                { value: 'name', label: t.name }
              ]"
            />
            <div
              v-if="w.view !== 'trash'"
              class="flex items-center gap-0.5 rounded-md bg-panel-field p-0.5"
              :aria-label="t.displayMode"
            >
              <button
                type="button"
                :class="ui.viewButton()"
                :data-active="layout === 'grid'"
                :aria-label="t.gridView"
                :aria-pressed="layout === 'grid'"
                @click="layout = 'grid'"
              >
                <icon-lucide-layout-grid class="size-3.5" />
              </button>
              <button
                type="button"
                :class="ui.viewButton()"
                :data-active="layout === 'list'"
                :aria-label="t.listView"
                :aria-pressed="layout === 'list'"
                @click="layout = 'list'"
              >
                <icon-lucide-list class="size-3.5" />
              </button>
            </div>
          </div>
        </div>
        <div v-show="w.view === 'team'">
          <WorkbenchOrganization
            ref="organizationControls"
            :organization="organization"
            :busy="w.busy"
            :can-create="w.canCreate && !w.loading && !o.loading"
            :error="w.error"
          />
        </div>

        <AppAlert v-if="w.error" tone="error" :heading="w.error" />
        <AppAlert
          v-if="!w.loading && w.view === 'team' && !w.canCreate"
          :heading="w.selected?.role === 'developer' ? t.developerHint : t.readOnlyHint"
        />
        <WorkbenchTrash
          v-if="w.view === 'trash'"
          :documents="visibleTrash"
          :searching="!!w.search.trim()"
          :loading="w.loading"
          :busy="w.busy"
          @restore="pageActions.restore($event)"
          @purge="pageActions.confirm($event, 'purge')"
        />
        <template v-else>
          <div v-if="w.loading || o.loading" :class="ui.grid()">
            <AppSkeleton v-for="index in 6" :key="index" :class="ui.skeleton()" />
          </div>
          <template v-else>
            <div v-if="visibleFolders.length" :class="ui.projectGrid()">
              <WorkbenchProjectCard
                v-for="folder in visibleFolders"
                :key="folder.id"
                :folder="folder"
                :pages="contents(folder.id)"
                :client="w.api"
                :updated="date(folderUpdated(folder.id, folder.updatedAt))"
                :view="layout"
                @open="o.navigate(folder.id)"
              />
            </div>
            <h2
              v-if="visibleFolders.length && visiblePages.length"
              class="text-xs font-medium text-muted"
            >
              {{ t.pagesLabel }}
            </h2>
            <div v-if="visiblePages.length" :class="ui.grid()">
              <article
                v-for="file in visiblePages"
                :key="file.id"
                :class="ui.card()"
                v-test-id="'board-card-' + file.id"
              >
                <a
                  :href="pageAddress(file.id)"
                  :class="ui.preview()"
                  :aria-label="t.open + ': ' + file.name"
                >
                  <WorkbenchPagePreview
                    :client="w.api"
                    :page-id="file.id"
                    :revision-id="file.currentRevisionId"
                  >
                    <div class="flex flex-col items-center gap-4">
                      <icon-lucide-layout-template
                        v-if="file.kind === 'design'"
                        class="size-14"
                      /><icon-lucide-sticky-note
                        v-else-if="file.kind === 'board'"
                        class="size-14"
                      /><icon-lucide-presentation v-else class="size-14" /><span class="text-xs">{{
                        kindName(file.kind)
                      }}</span>
                    </div>
                  </WorkbenchPagePreview>
                </a>
                <div :class="ui.file()">
                  <div class="min-w-0 flex-1">
                    <a :href="pageAddress(file.id)" :class="ui.fileName()">{{ file.name }}</a>
                    <p :class="ui.meta()">{{ t.updated }} {{ date(file.updatedAt) }}</p>
                  </div>
                  <WorkbenchPageMenu
                    :page="file"
                    :actions="pageActions"
                    :href="pageAddress(file.id)"
                    :busy="w.busy"
                    @share="a.showDocument(file)"
                  />
                </div>
                <div
                  v-if="w.view === 'team' && w.canCreate"
                  class="border-t border-border px-4 py-2"
                >
                  <AppSelect
                    :model-value="o.placement(file.id) ?? 'root'"
                    :options="o.destinations"
                    :disabled="w.busy"
                    :aria-label="t.movePage + ': ' + file.name"
                    @update:model-value="o.move(file.id, $event)"
                  />
                </div>
              </article>
            </div>
            <AppPlaceholder
              v-if="!visibleFolders.length && !visiblePages.length"
              :label="w.search ? t.noResults : isProjectIndex ? t.noProjects : t.empty"
              :description="isProjectIndex ? t.projectsDescription : t.emptyDescription"
              :fill="false"
              size="panel"
              :class="ui.empty()"
            >
              <template #icon><icon-lucide-layout-template class="size-10" /></template>
              <template v-if="w.canCreate" #action
                ><AppButton
                  color="primary"
                  variant="solid"
                  @click="isProjectIndex ? controls?.show('project') : showCreate()"
                  >{{ isProjectIndex ? t.newProject : t.newBoard }}</AppButton
                ></template
              >
            </AppPlaceholder>
          </template>
        </template>
      </section>
    </main>
    <AppFormDialog
      v-model:open="createOpen"
      :heading="creatingTeam ? t.newTeam : t.newBoard"
      :description="creatingTeam ? t.teamHint : t.emptyDescription"
      :error="w.error"
      @submit="submit"
    >
      <AppFormField v-slot="field" :label="t.name" :error="form.errors.value.name"
        ><AppInput
          :id="field.id"
          v-model="name"
          v-bind="nameAttrs"
          autofocus
          :state="form.errors.value.name ? 'invalid' : 'idle'"
      /></AppFormField>
      <AppFormField v-if="!creatingTeam" :label="t.newBoard" :label-for="false"
        ><AppSelect v-model="kind" :options="kinds()" :aria-label="t.newBoard"
      /></AppFormField>
      <template #footer
        ><AppDialogCancel :disabled="w.busy">{{ t.cancel }}</AppDialogCancel
        ><AppButton type="submit" color="primary" variant="solid" :loading="w.busy">{{
          t.create
        }}</AppButton></template
      >
    </AppFormDialog>
    <WorkbenchPageDialogs :actions="pageActions" :busy="w.busy" :error="w.error" />
    <WorkbenchAccessDialog
      :key="a.team?.id ?? a.document?.id ?? 'access'"
      :access="access"
      :busy="w.busy"
      :error="w.error"
      :self="account?.user.userId ?? ''"
    />
  </div>
</template>
