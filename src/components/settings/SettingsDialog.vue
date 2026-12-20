<script setup lang="ts">
import { tryOnScopeDispose } from '@vueuse/core'
import { AlertDialogCancel, DialogClose } from 'reka-ui'
import { computed, ref, watch, type Component } from 'vue'
import IconActivity from '~icons/lucide/activity'
import IconBell from '~icons/lucide/bell'
import IconBlocks from '~icons/lucide/blocks'
import IconBookOpen from '~icons/lucide/book-open'
import IconChartNoAxesCombined from '~icons/lucide/chart-no-axes-combined'
import IconCloud from '~icons/lucide/cloud'
import IconMessageSquareText from '~icons/lucide/message-square-text'
import IconPenTool from '~icons/lucide/pen-tool'
import IconPlug from '~icons/lucide/plug'
import IconSettings from '~icons/lucide/settings'
import IconSlidersHorizontal from '~icons/lucide/sliders-horizontal'
import IconSparkles from '~icons/lucide/sparkles'
import IconType from '~icons/lucide/type'

import { useViewportKind } from '@open-pencil/vue/editor/viewport-kind'
import { useMessages } from '@open-pencil/vue/i18n'

import { CLOUD_INCLUDED } from '@/app/cloud/integration'
import {
  settingsDialogOpen,
  registerSettingsNavigation,
  settingsDialogSection,
  type SettingsSection
} from '@/app/settings/dialog'
import { provideSettingsNavigation } from '@/app/settings/navigation/use'
import { CloudSettingsSection } from '@/components/cloud/integration'
import ChatSettingsSection from '@/components/settings/chat/ChatSettingsSection.vue'
import DiagnosticsSettingsPanel from '@/components/settings/diagnostics/DiagnosticsSettingsPanel.vue'
import EditorSettingsPanel from '@/components/settings/editor/EditorSettingsPanel.vue'
import FontSettingsPanel from '@/components/settings/fonts/FontSettingsPanel.vue'
import GeneralSettingsPanel from '@/components/settings/general/GeneralSettingsPanel.vue'
import SettingsBreadcrumb from '@/components/settings/layout/SettingsBreadcrumb.vue'
import SettingsPage from '@/components/settings/layout/SettingsPage.vue'
import MCPWorkspacePanel from '@/components/settings/mcp/MCPWorkspacePanel.vue'
import MediaSettingsPanel from '@/components/settings/media/MediaSettingsPanel.vue'
import ModelsPanel from '@/components/settings/models/ModelsPanel.vue'
import NotificationSettingsSection from '@/components/settings/notifications/NotificationSettingsSection.vue'
import PromptsSettingsPanel from '@/components/settings/prompts/PromptsSettingsPanel.vue'
import SkillsSettingsPanel from '@/components/settings/skills/SkillsSettingsPanel.vue'
import ToolAccessSettingsPanel from '@/components/settings/tool-access/ToolAccessSettingsPanel.vue'
import UsageSettingsPanel from '@/components/settings/usage/UsageSettingsPanel.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import {
  AppAlertDialogRoot,
  AppDialogFooter,
  AppDialogHeader,
  AppDialogRoot
} from '@/components/ui/dialog'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import {
  AppTabsContent,
  AppTabsHeading,
  AppTabsList,
  AppTabsRoot,
  AppTabsTrigger
} from '@/components/ui/tabs'

const { isMobile } = useViewportKind()
const settings = useMessages('settings')
const common = useMessages('common')
const navigation = provideSettingsNavigation()
tryOnScopeDispose(registerSettingsNavigation(navigation.request))
const { editing, confirming, crumb } = navigation
interface SectionItem {
  value: SettingsSection
  label: string
  icon: Component
}

const DEVELOPER_SECTIONS: ReadonlySet<SettingsSection> = new Set([
  'tools',
  'skills',
  'prompts',
  'mcp'
])
const developerExpanded = ref(DEVELOPER_SECTIONS.has(settingsDialogSection.value))

watch(settingsDialogSection, (section) => {
  if (DEVELOPER_SECTIONS.has(section)) developerExpanded.value = true
})

/** The sidebar's pages, keeping designer-facing settings concise while folding developer AI tools. */
const coreGroups = computed<{ label: string; sections: SectionItem[] }[]>(() => [
  {
    label: settings.value.groupApp,
    sections: [
      { value: 'general', label: settings.value.general, icon: IconSettings },
      { value: 'editor', label: settings.value.editor, icon: IconPenTool },
      { value: 'fonts', label: settings.value.fonts, icon: IconType },
      { value: 'notifications', label: settings.value.notifications, icon: IconBell },
      ...(CLOUD_INCLUDED
        ? [{ value: 'cloud' as const, label: settings.value.cloud, icon: IconCloud }]
        : [])
    ]
  },
  {
    label: settings.value.groupAI,
    sections: [
      { value: 'ai', label: settings.value.models, icon: IconSparkles },
      { value: 'services', label: settings.value.integrations, icon: IconBlocks },
      { value: 'usage', label: settings.value.usage, icon: IconChartNoAxesCombined }
    ]
  },
  {
    label: settings.value.groupDataAndPrivacy,
    sections: [{ value: 'diagnostics', label: settings.value.diagnostics, icon: IconActivity }]
  }
])

const developerSections = computed<SectionItem[]>(() => [
  { value: 'tools', label: settings.value.toolAccess, icon: IconSlidersHorizontal },
  { value: 'skills', label: settings.value.skills, icon: IconBookOpen },
  { value: 'prompts', label: settings.value.prompts, icon: IconMessageSquareText },
  { value: 'mcp', label: settings.value.mcp, icon: IconPlug }
])

const groups = computed<{ label: string; sections: SectionItem[] }[]>(() => [
  ...coreGroups.value,
  { label: '开发者选项', sections: developerSections.value }
])
const sections = computed(() => groups.value.flatMap((group) => group.sections))
const selectGroups = computed(() =>
  groups.value.map((group) => ({
    label: group.label,
    options: group.sections.map(({ value, label }) => ({ value, label }))
  }))
)
function onSectionChange(section: string | number): void {
  const match = sections.value.find((item) => item.value === section)
  if (!match || match.value === settingsDialogSection.value) return
  navigation.request(() => {
    settingsDialogSection.value = match.value
  })
}
/** The page an editor was opened from, picked again in the sidebar, leads back to its list. */
function onTriggerClick(section: string): void {
  if (section === settingsDialogSection.value && editing.value) navigation.back()
}
function onOpenChange(open: boolean): void {
  if (open) settingsDialogOpen.value = true
  else
    navigation.request(
      () => {
        settingsDialogOpen.value = false
      },
      { closesWindow: true }
    )
}
</script>

<template>
  <AppDialogRoot
    :open="settingsDialogOpen"
    size="xl"
    :ui="{ content: 'w-[min(52.5rem,96vw)]' }"
    height="full"
    data-test-id="app-settings-dialog"
    @update:open="onOpenChange"
  >
    <AppDialogHeader :heading="settings.title" :description="settings.description">
      <!-- An open editor turns the title into the path back to where it was opened from. On a
           phone the section picker below already names the section, so the path starts at the
           list. -->
      <template v-if="crumb" #title>
        <SettingsBreadcrumb
          :steps="isMobile ? [crumb.parent] : [settings.title, crumb.parent]"
          :current="crumb.title"
          @back="navigation.back()"
        />
      </template>
    </AppDialogHeader>

    <AppTabsRoot
      :model-value="settingsDialogSection"
      @update:model-value="onSectionChange"
      :orientation="isMobile ? 'horizontal' : 'vertical'"
    >
      <div v-if="isMobile" class="shrink-0 border-b border-border p-3">
        <AppSelect
          :model-value="settingsDialogSection"
          :groups="selectGroups"
          :label="settings.title"
          :ui="{ trigger: 'w-full' }"
          @update:model-value="onSectionChange"
        />
      </div>
      <AppTabsList v-show="!isMobile" :label="settings.title">
        <template v-for="group in coreGroups" :key="group.label">
          <AppTabsHeading>{{ group.label }}</AppTabsHeading>
          <AppTabsTrigger
            v-for="section in group.sections"
            :key="section.value"
            :value="section.value"
            :data-test-id="`settings-section-${section.value}`"
            @click="onTriggerClick(section.value)"
          >
            <template #leading><component :is="section.icon" class="size-3.5" /></template>
            {{ section.label }}
          </AppTabsTrigger>
        </template>

        <button
          type="button"
          data-test-id="settings-developer-toggle"
          :aria-expanded="developerExpanded"
          class="mt-3 flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-2xs font-medium text-muted transition-colors hover:bg-hover hover:text-surface"
          @click="developerExpanded = !developerExpanded"
        >
          <span>开发者与高级选项</span>
          <icon-lucide-chevron-down
            class="size-3.5 transition-transform"
            :class="{ 'rotate-180': developerExpanded }"
          />
        </button>
        <template v-if="developerExpanded">
          <AppTabsTrigger
            v-for="section in developerSections"
            :key="section.value"
            :value="section.value"
            :data-test-id="`settings-section-${section.value}`"
            @click="onTriggerClick(section.value)"
          >
            <template #leading><component :is="section.icon" class="size-3.5" /></template>
            {{ section.label }}
          </AppTabsTrigger>
        </template>
      </AppTabsList>

      <AppTabsContent value="general" as-child>
        <SettingsPage><GeneralSettingsPanel /></SettingsPage>
      </AppTabsContent>
      <AppTabsContent value="editor" as-child>
        <EditorSettingsPanel />
      </AppTabsContent>
      <AppTabsContent value="fonts" as-child>
        <FontSettingsPanel />
      </AppTabsContent>
      <AppTabsContent value="notifications" as-child>
        <SettingsPage><NotificationSettingsSection /></SettingsPage>
      </AppTabsContent>
      <AppTabsContent v-if="CLOUD_INCLUDED" value="cloud" as-child>
        <CloudSettingsSection />
      </AppTabsContent>
      <AppTabsContent value="ai" as-child>
        <section class="flex min-h-0 min-w-0 flex-1 flex-col" data-test-id="settings-ai-panel">
          <ModelsPanel>
            <ChatSettingsSection />
          </ModelsPanel>
        </section>
      </AppTabsContent>
      <AppTabsContent value="tools" as-child>
        <ToolAccessSettingsPanel target="ai" />
      </AppTabsContent>
      <AppTabsContent value="skills" as-child>
        <SkillsSettingsPanel />
      </AppTabsContent>
      <AppTabsContent value="prompts" as-child>
        <PromptsSettingsPanel />
      </AppTabsContent>
      <AppTabsContent value="services" as-child>
        <MediaSettingsPanel />
      </AppTabsContent>
      <AppTabsContent value="mcp" as-child>
        <MCPWorkspacePanel />
      </AppTabsContent>
      <AppTabsContent value="usage" as-child>
        <SettingsPage>
          <UsageSettingsPanel />
        </SettingsPage>
      </AppTabsContent>
      <AppTabsContent value="diagnostics" as-child>
        <SettingsPage><DiagnosticsSettingsPanel /></SettingsPage>
      </AppTabsContent>
    </AppTabsRoot>

    <AppDialogFooter v-if="!editing">
      <DialogClose as-child>
        <AppButton color="primary" variant="solid" data-test-id="app-settings-done">
          {{ common.done }}
        </AppButton>
      </DialogClose>
    </AppDialogFooter>
  </AppDialogRoot>
  <AppAlertDialogRoot :open="confirming" @update:open="!$event && navigation.keepEditing()">
    <AppDialogHeader
      :heading="settings.discardChanges"
      :description="settings.discardChangesDescription"
      :show-close="false"
    />
    <AppDialogFooter>
      <AlertDialogCancel as-child
        ><AppButton>{{ settings.keepEditing }}</AppButton></AlertDialogCancel
      >
      <AppButton color="error" variant="solid" @click="navigation.discard">{{
        settings.discard
      }}</AppButton>
    </AppDialogFooter>
  </AppAlertDialogRoot>
</template>
