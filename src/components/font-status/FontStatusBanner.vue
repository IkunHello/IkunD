<script setup lang="ts">
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useDocumentFontStatus } from '@/app/editor/fonts/status'
import Tip from '@/components/ui/overlay/Tip.vue'

const fonts = useMessages('fonts')
const expanded = ref(false)
const {
  status,
  retrying,
  retry,
  selectAffectedNodes,
  needsLocalCjkAccess,
  localFontAccess,
  grantingLocalFonts,
  grantLocalCjkFonts
} = useDocumentFontStatus()
const issues = computed(() => status.value.issues)
const canGrantLocalFonts = computed(
  () => localFontAccess.value === 'prompt' || localFontAccess.value === 'denied'
)
</script>

<template>
  <div
    v-if="issues.length > 0 || needsLocalCjkAccess"
    data-test-id="font-status-banner"
    class="border-b border-warning-border bg-warning-bg text-xs text-warning"
  >
    <div v-if="issues.length > 0" class="flex items-center gap-2 px-3 py-1.5">
      <icon-lucide-triangle-alert class="size-3.5 shrink-0" />
      <button
        type="button"
        data-test-id="font-status-toggle"
        class="min-w-0 flex-1 text-start font-medium"
        @click="expanded = !expanded"
      >
        {{ issues.length === 1 ? fonts.issueFound : fonts.issuesFound({ count: issues.length }) }}
      </button>
      <button
        type="button"
        data-test-id="font-status-select"
        class="shrink-0 rounded px-1.5 py-0.5 font-medium text-warning-action transition-colors hover:bg-warning/20"
        @click="selectAffectedNodes"
      >
        {{ fonts.selectAffectedLayers }}
      </button>
      <button
        type="button"
        data-test-id="font-status-retry"
        class="shrink-0 rounded px-1.5 py-0.5 font-medium text-warning-action transition-colors hover:bg-warning/20 disabled:opacity-50"
        :disabled="retrying"
        @click="retry"
      >
        {{ retrying ? fonts.retrying : fonts.retry }}
      </button>
      <button
        type="button"
        :aria-label="expanded ? fonts.collapseIssues : fonts.expandIssues"
        class="flex size-5 shrink-0 items-center justify-center rounded hover:bg-warning/20"
        @click="expanded = !expanded"
      >
        <icon-lucide-chevron-up v-if="expanded" class="size-3.5" />
        <icon-lucide-chevron-down v-else class="size-3.5" />
      </button>
    </div>

    <div
      v-if="issues.length > 0 && expanded"
      class="grid gap-1 border-t border-warning-border px-3 py-2"
    >
      <div
        v-for="issue in issues"
        :key="`${issue.family}:${issue.name}`"
        data-test-id="font-status-issue"
        class="flex min-w-0 items-center gap-2"
      >
        <span class="min-w-0 flex-1 truncate">
          <strong>{{ issue.family }} {{ issue.name }}</strong>
          <template v-if="issue.substituteFamily"> → {{ issue.substituteFamily }} </template>
          <template v-else>— {{ fonts.noSubstitute }}</template>
          <Tip v-if="issue.reason === 'unsupported-format'" :label="fonts.unsupportedFormat">
            <span class="ms-1 opacity-75">· {{ fonts.unsupportedFormatShort }}</span>
          </Tip>
        </span>
        <span class="shrink-0 text-3xs opacity-75">
          {{
            issue.nodeIds.length === 1
              ? fonts.affectedLayer
              : fonts.affectedLayerCount({ count: issue.nodeIds.length })
          }}
        </span>
      </div>
    </div>

    <div
      v-if="needsLocalCjkAccess"
      data-test-id="font-status-cjk-banner"
      class="flex items-center gap-2 px-3 py-1.5"
      :class="{ 'border-t border-warning-border': issues.length > 0 }"
    >
      <icon-lucide-languages class="size-3.5 shrink-0" />
      <span class="min-w-0 flex-1">
        {{
          canGrantLocalFonts
            ? '检测到中文/CJK 文本，浏览器预览需授权读取本机系统字体以正常显示（桌面客户端自动支持）。'
            : '当前浏览器不支持读取本机中文字体，画布中文可能显示为方块；建议使用 Chrome / Edge 或 IkunD 桌面客户端。'
        }}
      </span>
      <button
        v-if="canGrantLocalFonts"
        type="button"
        data-test-id="font-status-grant-local"
        class="shrink-0 rounded px-2 py-0.5 font-medium text-warning-action transition-colors hover:bg-warning/20 disabled:opacity-50"
        :disabled="grantingLocalFonts"
        @click="grantLocalCjkFonts"
      >
        {{ grantingLocalFonts ? '授权中…' : '授权本机字体' }}
      </button>
    </div>
  </div>
</template>
