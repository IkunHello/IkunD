<script setup lang="ts">
import { onMounted } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useFontSettings } from '@/app/settings/fonts/use'
import { isTauri } from '@/app/tauri/env'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsPage from '@/components/settings/layout/SettingsPage.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'

/**
 * Where text gets its fonts: local system fonts, plus desktop font cache management.
 */
const fonts = useMessages('fonts')
const common = useMessages('common')
/** Only the desktop app downloads fonts to disk; the browser leaves caching to itself. */
const desktop = isTauri()
const {
  accessState,
  accessStateLabel,
  busyAction,
  cacheCount,
  cacheSize,
  cacheUpdatedLabel,
  canRequestLocalFonts,
  status,
  clearCache,
  refreshSummary,
  requestAccess
} = useFontSettings()

onMounted(() => {
  void refreshSummary()
})
</script>

<template>
  <SettingsPage data-test-id="font-settings-panel">
    <div class="flex flex-col gap-6">
      <SettingsSection>
        <template #title>{{ fonts.settingsTitle }}</template>
        <template #description>{{
          desktop ? fonts.settingsDesktopDescription : fonts.settingsBrowserDescription
        }}</template>
        <SettingsGroup>
          <SettingsRow
            :label="fonts.systemFontAccess"
            :description="
              accessState === 'granted' ? fonts.systemFontsAvailable : fonts.allowBrowserFontAccess
            "
          >
            <AppButton
              v-if="canRequestLocalFonts"
              variant="outline"
              data-test-id="font-settings-request-access"
              :loading="busyAction === 'access'"
              :disabled="busyAction !== null"
              @click="requestAccess"
            >
              {{ common.allow }}
            </AppButton>
            <span v-else class="text-xs text-surface">{{ accessStateLabel }}</span>
          </SettingsRow>
        </SettingsGroup>
      </SettingsSection>

      <SettingsSection v-if="desktop">
        <template #title>{{ fonts.downloadedCache }}</template>
        <SettingsGroup>
          <SettingsRow
            :label="`${fonts.cachedFontCount(cacheCount)} · ${cacheSize}`"
            :description="`${common.lastUpdated}: ${cacheUpdatedLabel}`"
          >
            <span class="flex gap-2">
              <AppButton
                variant="outline"
                data-test-id="font-settings-refresh-cache"
                :disabled="busyAction !== null"
                @click="refreshSummary"
              >
                {{ common.refresh }}
              </AppButton>
              <AppButton
                variant="outline"
                data-test-id="font-settings-clear-cache"
                :loading="busyAction === 'clear'"
                :disabled="busyAction !== null || cacheCount === 0"
                @click="clearCache"
              >
                {{ fonts.clearCache }}
              </AppButton>
            </span>
          </SettingsRow>
        </SettingsGroup>
      </SettingsSection>

      <p v-if="status" role="status" class="text-2xs leading-relaxed text-muted">
        {{ status }}
      </p>
    </div>
  </SettingsPage>
</template>
