<script setup lang="ts">
import { open as openNativeDialog, save as saveNativeDialog } from '@tauri-apps/plugin-dialog'
import { useClipboard } from '@vueuse/core'
import * as v from 'valibot'
import { computed, ref, shallowRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { randomHex } from '@open-pencil/std/random'

import {
  ossForgetProfile,
  ossListPage,
  ossPullCopy,
  ossPushSnapshot,
  ossSaveCredentials,
  ossTestConnection,
  type OssObjectItem,
  type OssTestResult
} from '@/app/integrations/storage/aliyun-oss/client'
import {
  aliyunOssProfileSchema,
  type AliyunOssAuthType,
  type AliyunOssMode,
  type AliyunOssProfile
} from '@/app/integrations/storage/aliyun-oss/schema'
import {
  aliyunOssProfile,
  clearAliyunOssProfile,
  DEFAULT_OSS_PROFILE_ID,
  saveAliyunOssProfile,
  WECHAT_TUTORIAL_KEYWORD
} from '@/app/integrations/storage/aliyun-oss/store'
import { toast } from '@/app/shell/ui'
import { formatStorageBytes } from '@/app/storage/format-bytes'
import { syncVaultWithOss } from '@/app/storage/vault/sync'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { IS_TAURI } from '@/constants'

const { query = '' } = defineProps<{ query?: string }>()

const configured = computed(() => aliyunOssProfile.value !== null)
const editing = ref(false)
const busy = ref(false)
const listLoading = ref(false)
const items = shallowRef<OssObjectItem[]>([])
const nextToken = ref<string | null>(null)
const listError = ref<string | null>(null)
const testResult = shallowRef<OssTestResult | null>(null)

// Form state matching Plan §3.2 exact field order.
const alias = ref('')
const region = ref('cn-beijing')
const bucket = ref('')
const customDomain = ref('')
const prefix = ref('')
const mode = ref<AliyunOssMode>('readonly')
const authType = ref<AliyunOssAuthType>('sts')
const accessKeyId = ref('')
const accessKeySecret = ref('')
const securityToken = ref('')
const stsExpiresAt = ref('')
const rememberCredentials = ref(true)

const { copy } = useClipboard({ legacy: true })

function clearSecretDrafts(): void {
  accessKeyId.value = ''
  accessKeySecret.value = ''
  securityToken.value = ''
}

function openConfig(): void {
  const current = aliyunOssProfile.value
  alias.value = current?.alias ?? '我的私有 OSS'
  region.value = current?.region ?? 'cn-beijing'
  bucket.value = current?.bucket ?? ''
  customDomain.value = current?.customDomain ?? ''
  prefix.value = current?.prefix ?? ''
  mode.value = current?.mode ?? 'readonly'
  authType.value = current?.authType ?? 'sts'
  stsExpiresAt.value = current?.stsExpiresAt ?? ''
  rememberCredentials.value = current?.rememberCredentials ?? true
  clearSecretDrafts()
  testResult.value = null
  editing.value = true
}

function buildValidatedProfile(): AliyunOssProfile | null {
  const parsed = v.safeParse(aliyunOssProfileSchema, {
    profileId: DEFAULT_OSS_PROFILE_ID,
    alias: alias.value,
    region: region.value,
    bucket: bucket.value,
    customDomain: customDomain.value,
    prefix: prefix.value,
    mode: mode.value,
    authType: authType.value,
    stsExpiresAt: authType.value === 'sts' && stsExpiresAt.value.trim() ? stsExpiresAt.value.trim() : undefined,
    rememberCredentials: rememberCredentials.value
  })
  if (!parsed.success) {
    toast.error('请完整填写仓库别名、地域、Bucket 名及 HTTPS 自定义域名（以 https:// 开头）。')
    return null
  }
  return parsed.output
}

async function copyTutorialKeyword(): Promise<void> {
  await copy(WECHAT_TUTORIAL_KEYWORD)
  toast.info(`已复制关键词：${WECHAT_TUTORIAL_KEYWORD}`)
}

async function persistCredentialsIfEntered(profile: AliyunOssProfile): Promise<void> {
  if (!accessKeyId.value.trim() && !accessKeySecret.value.trim()) return
  await ossSaveCredentials(
    profile.profileId,
    {
      accessKeyId: accessKeyId.value,
      accessKeySecret: accessKeySecret.value,
      securityToken: authType.value === 'sts' ? securityToken.value : undefined,
      expiresAt: authType.value === 'sts' ? stsExpiresAt.value : undefined
    },
    profile.rememberCredentials
  )
}

async function runTestConnection(): Promise<void> {
  const profile = buildValidatedProfile()
  if (!profile || busy.value) return
  busy.value = true
  testResult.value = null
  try {
    await persistCredentialsIfEntered(profile)
    const result = await ossTestConnection(profile)
    testResult.value = result
    if (result.ok) toast.info('连接测试通过。')
    else toast.warning('连接测试未通过，请查看分步诊断结果。')
  } catch (error) {
    toast.error(`测试连接失败：${errorMessage(error)}`)
  } finally {
    busy.value = false
  }
}

async function saveConfig(): Promise<void> {
  const profile = buildValidatedProfile()
  if (!profile || busy.value) return
  busy.value = true
  try {
    if (IS_TAURI) await persistCredentialsIfEntered(profile)
    saveAliyunOssProfile(profile)
    clearSecretDrafts()
    editing.value = false
    if (IS_TAURI) {
      toast.info('已保存 OSS 配置，正在自动同步本地与云端工作区…')
      void syncVaultWithOss()
    } else {
      toast.info('已保存 OSS 配置。')
    }
  } catch (error) {
    toast.error(`保存配置失败：${errorMessage(error)}`)
  } finally {
    busy.value = false
  }
}

async function disconnectAndClear(): Promise<void> {
  if (busy.value) return
  busy.value = true
  try {
    if (IS_TAURI) await ossForgetProfile(DEFAULT_OSS_PROFILE_ID)
    clearAliyunOssProfile()
    clearSecretDrafts()
    items.value = []
    nextToken.value = null
    listError.value = null
    testResult.value = null
    editing.value = false
    toast.info('已断开并清除本机凭据（未删除任何本机或桶内文件）。如不再使用请在阿里云 RAM 控制台吊销授权。')
  } catch (error) {
    toast.error(`断开清除失败：${errorMessage(error)}`)
  } finally {
    busy.value = false
  }
}

async function refreshList(append = false): Promise<void> {
  const profile = aliyunOssProfile.value
  if (!profile || listLoading.value) return
  listLoading.value = true
  listError.value = null
  try {
    const page = await ossListPage(profile, {
      continuationToken: append ? nextToken.value : null
    })
    items.value = append ? [...items.value, ...page.items] : page.items
    nextToken.value = page.isTruncated ? page.nextContinuationToken : null
  } catch (error) {
    listError.value = errorMessage(error)
  } finally {
    listLoading.value = false
  }
}

async function pullCopy(item: OssObjectItem): Promise<void> {
  const profile = aliyunOssProfile.value
  if (!profile || busy.value) return
  const suggestedName = item.name.endsWith('.fig')
    ? `${item.name.slice(0, -4)}-copy-${randomHex(2)}.fig`
    : `${item.name}-copy.fig`
  const destination = await saveNativeDialog({
    title: '选择副本保存位置（不覆盖已有文件）',
    defaultPath: suggestedName,
    filters: [{ name: 'Figma / IkunD Design', extensions: ['fig'] }]
  })
  if (!destination || typeof destination !== 'string') return

  busy.value = true
  try {
    const res = await ossPullCopy(profile, item.key, destination)
    const verifyNote = res.verifiedAgainstMetadata ? 'SHA-256 校验通过' : '已校验写入完整性'
    toast.info(`已下载副本至 ${res.localPath}（${verifyNote}）。`)
  } catch (error) {
    toast.error(`拉取副本失败：${errorMessage(error)}`)
  } finally {
    busy.value = false
  }
}

async function uploadNewVersion(): Promise<void> {
  const profile = aliyunOssProfile.value
  if (!profile || profile.mode !== 'backup' || busy.value) return
  const selected = await openNativeDialog({
    title: '选择已保存的 .fig 原稿上传新版本（最大 200 MiB）',
    multiple: false,
    filters: [{ name: 'Figma / IkunD Design', extensions: ['fig'] }]
  })
  if (!selected || typeof selected !== 'string') return
  const baseName = selected.split(/[/\\]/).pop() ?? 'design.fig'
  const docId = baseName
    .replace(/\.fig$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48) || `doc-${randomHex(4)}`

  busy.value = true
  try {
    const res = await ossPushSnapshot(profile, {
      localFilePath: selected,
      documentId: docId,
      documentName: baseName
    })
    toast.info(`已备份至〔${profile.alias}〕，版本 ${res.versionId}（${res.uploadedAt}）。`)
    await refreshList(false)
  } catch (error) {
    toast.error(`本机已保存，云端未完成：${errorMessage(error)}`)
  } finally {
    busy.value = false
  }
}

const filteredItems = computed(() => {
  const q = query.trim().toLowerCase()
  if (!q) return items.value
  return items.value.filter(
    (item) => item.name.toLowerCase().includes(q) || item.key.toLowerCase().includes(q)
  )
})
</script>

<template>
  <section data-test-id="home-oss-section">
    <!-- Unconfigured state: only the Configure OSS entry, no auto-scan or noise -->
    <div
      v-if="!configured && !editing"
      class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted"
    >
      <p class="text-sm font-medium text-surface">我的 OSS</p>
      <p class="mt-1">
        设计稿默认保存在本机。需要跨电脑手动交接时，可连接你自己掌控的私有阿里云 OSS。
      </p>
      <AppButton variant="outline" class="mt-4" data-test-id="home-oss-configure" @click="openConfig">
        配置 OSS
      </AppButton>
    </div>

    <!-- Config wizard matching Plan §3.2 -->
    <div
      v-else-if="editing"
      class="rounded-lg border border-border bg-panel p-4"
      data-test-id="home-oss-config-form"
    >
      <div class="mb-4 flex items-center justify-between gap-2">
        <h2 class="text-base font-semibold">配置自有阿里云 OSS</h2>
        <AppButton size="sm" variant="ghost" @click="editing = false">取消</AppButton>
      </div>

      <div class="mb-4 rounded-md border border-border bg-canvas px-3 py-2.5 text-xs text-muted">
        <p>
          没有可用的 OSS？关注公众号，回复【{{ WECHAT_TUTORIAL_KEYWORD }}】领取免费配置教程。已有 OSS
          可直接配置。云资源、域名和流量费用由阿里云等服务商按实际使用收取。
        </p>
        <div class="mt-2 flex items-center gap-2">
          <AppButton size="xs" variant="outline" @click="copyTutorialKeyword">复制关键词</AppButton>
          <span>仅在本地使用无需购买任何云服务</span>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">仓库别名</span>
          <AppInput v-model="alias" placeholder="例如：个人设计备份" />
        </label>
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">地域 (Region)</span>
          <AppInput v-model="region" placeholder="例如：cn-beijing" />
        </label>
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">Bucket 名</span>
          <AppInput v-model="bucket" placeholder="仅私有 Bucket 名" />
        </label>
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">HTTPS 自定义域名</span>
          <AppInput v-model="customDomain" placeholder="https://oss.example.com" />
        </label>
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">允许访问的目录前缀</span>
          <AppInput v-model="prefix" placeholder="例如：ikund-designs/" />
        </label>
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">访问模式</span>
          <select
            v-model="mode"
            class="h-8 rounded-md border border-border bg-panel-field px-2 text-xs text-surface"
          >
            <option value="readonly">只读模式（默认，仅浏览与拉取副本）</option>
            <option value="backup">可备份模式（允许上传新版本，不删不覆盖）</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">授权方式</span>
          <select
            v-model="authType"
            class="h-8 rounded-md border border-border bg-panel-field px-2 text-xs text-surface"
          >
            <option value="sts">STS 临时凭证（推荐）</option>
            <option value="ram">专用低权限 RAM AccessKey（禁止主账号 AK）</option>
          </select>
        </label>
        <label v-if="authType === 'sts'" class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">STS 过期时间（可选提示）</span>
          <AppInput v-model="stsExpiresAt" placeholder="例如：2026-12-20T12:00:00Z" />
        </label>
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">AccessKey ID</span>
          <AppInput v-model="accessKeyId" autocomplete="off" placeholder="留空则沿用已存凭据" />
        </label>
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">AccessKey Secret</span>
          <AppInput
            v-model="accessKeySecret"
            type="password"
            autocomplete="off"
            placeholder="仅写入系统凭据库，不返回界面"
          />
        </label>
        <label v-if="authType === 'sts'" class="flex flex-col gap-1 text-xs sm:col-span-2">
          <span class="font-medium text-surface">Security Token (STS)</span>
          <AppInput v-model="securityToken" type="password" autocomplete="off" placeholder="STS SecurityToken" />
        </label>
      </div>

      <label class="mt-3 flex items-center gap-2 text-xs text-muted">
        <input v-model="rememberCredentials" type="checkbox" />
        <span>记住凭据（保存至系统钥匙串 / Windows 凭据库；关闭则仅本次会话有效）</span>
      </label>

      <div v-if="testResult" class="mt-4 rounded-md border border-border bg-canvas p-3 text-xs">
        <p class="mb-2 font-medium text-surface">连接测试分步诊断</p>
        <ul class="space-y-1">
          <li
            v-for="step in testResult.steps"
            :key="step.step"
            :class="step.ok ? 'text-success' : 'text-error'"
          >
            [{{ step.ok ? '通过' : '失败' }}] {{ step.message }}
          </li>
        </ul>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-2">
        <AppButton variant="outline" :loading="busy" @click="runTestConnection">测试连接</AppButton>
        <AppButton color="primary" variant="solid" :loading="busy" @click="saveConfig">
          保存配置
        </AppButton>
        <AppButton
          v-if="configured"
          variant="ghost"
          class="ms-auto text-error"
          :disabled="busy"
          @click="disconnectAndClear"
        >
          断开并清除凭据
        </AppButton>
      </div>
    </div>

    <!-- Connected repository view -->
    <div v-else-if="aliyunOssProfile">
      <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h2 class="text-base font-semibold">{{ aliyunOssProfile.alias }}</h2>
            <span class="rounded bg-panel-field px-1.5 py-0.5 text-2xs text-muted">
              {{ aliyunOssProfile.mode === 'backup' ? '可备份' : '只读' }}
            </span>
          </div>
          <p class="mt-0.5 truncate text-xs text-muted">
            {{ aliyunOssProfile.bucket }} · {{ aliyunOssProfile.region }}
            <template v-if="aliyunOssProfile.prefix"> · 前缀 {{ aliyunOssProfile.prefix }}</template>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <AppButton size="sm" variant="outline" :loading="listLoading" @click="refreshList(false)">
            刷新目录
          </AppButton>
          <AppButton
            v-if="aliyunOssProfile.mode === 'backup'"
            size="sm"
            color="primary"
            variant="solid"
            :loading="busy"
            @click="uploadNewVersion"
          >
            上传新版本
          </AppButton>
          <AppButton size="sm" variant="outline" @click="openConfig">配置</AppButton>
        </div>
      </div>

      <p
        v-if="listError"
        class="mb-4 rounded-md border border-error/40 px-3 py-2 text-xs text-error"
        role="alert"
      >
        {{ listError }}
      </p>

      <div
        v-if="filteredItems.length === 0"
        class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted"
      >
        <p>当前未列出任何 .fig 文件。首次连接不会自动扫描整个桶，请点击上方「刷新目录」按前缀拉取列表。</p>
      </div>

      <div v-else class="overflow-hidden rounded-lg border border-border">
        <div
          v-for="item in filteredItems"
          :key="item.key"
          class="flex items-center justify-between gap-3 border-b border-border px-3 py-2.5 last:border-b-0"
        >
          <div class="min-w-0">
            <p class="truncate text-xs font-medium text-surface">{{ item.name }}</p>
            <p class="truncate text-2xs text-muted">
              {{ formatStorageBytes(item.size) }}
              <template v-if="item.lastModified"> · {{ item.lastModified }}</template>
              <template v-if="item.isIkundVersion"> · IkunD 历史版本</template>
            </p>
          </div>
          <AppButton size="xs" variant="outline" :disabled="busy" @click="pullCopy(item)">
            下载副本
          </AppButton>
        </div>
      </div>

      <div v-if="nextToken" class="mt-3 text-center">
        <AppButton size="sm" variant="outline" :loading="listLoading" @click="refreshList(true)">
          加载更多
        </AppButton>
      </div>
    </div>
  </section>
</template>
