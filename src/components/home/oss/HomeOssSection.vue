<script setup lang="ts">
import { open as openNativeDialog, save as saveNativeDialog } from '@tauri-apps/plugin-dialog'
import { useClipboard, useTimeoutFn } from '@vueuse/core'
import { omit } from 'es-toolkit'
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
import { flushVaultSyncQueue, syncVaultWithOss, vaultSyncState } from '@/app/storage/vault/sync'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { IS_TAURI } from '@/constants'

const { query = '' } = defineProps<{ query?: string }>()

/** How long the Copy Keyword button shows its copied checkmark state. */
const COPY_FEEDBACK_MS = 2000

const configured = computed(() => aliyunOssProfile.value !== null)
const editing = ref(false)
const busy = ref(false)
const listLoading = ref(false)
const keywordCopied = ref(false)
const items = shallowRef<OssObjectItem[]>([])
const nextToken = ref<string | null>(null)
const listError = ref<string | null>(null)
const testResult = shallowRef<OssTestResult | null>(null)

// Form state: defaults optimized for personal multi-device auto-sync.
const alias = ref('')
const region = ref('cn-beijing')
const bucket = ref('')
const customDomain = ref('')
const prefix = ref('')
const mode = ref<AliyunOssMode>('backup')
const authType = ref<AliyunOssAuthType>('ram')
const accessKeyId = ref('')
const accessKeySecret = ref('')
const securityToken = ref('')
const stsExpiresAt = ref('')
const rememberCredentials = ref(true)

type OssFieldKey = 'alias' | 'region' | 'bucket' | 'customDomain'
const fieldErrors = ref<Partial<Record<OssFieldKey, string>>>({})

const { copy } = useClipboard({ legacy: true })
const { start: resetCopiedLater, stop: cancelCopiedReset } = useTimeoutFn(
  () => {
    keywordCopied.value = false
  },
  COPY_FEEDBACK_MS,
  { immediate: false }
)

function clearFieldError(field: OssFieldKey): void {
  if (!fieldErrors.value[field]) return
  fieldErrors.value = omit(fieldErrors.value, [field])
}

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
  mode.value = current?.mode ?? 'backup'
  authType.value = current?.authType ?? 'ram'
  stsExpiresAt.value = current?.stsExpiresAt ?? ''
  rememberCredentials.value = current?.rememberCredentials ?? true
  clearSecretDrafts()
  fieldErrors.value = {}
  testResult.value = null
  editing.value = true
}

function validateRequiredFields(): Partial<Record<OssFieldKey, string>> {
  const errors: Partial<Record<OssFieldKey, string>> = {}
  if (!alias.value.trim()) errors.alias = '请填写仓库别名（例如：个人设计备份）'
  if (!region.value.trim()) errors.region = '请填写地域（例如：cn-beijing）'
  if (!bucket.value.trim()) errors.bucket = '请填写私有 Bucket 名称'
  const domain = customDomain.value.trim()
  if (!domain) {
    errors.customDomain = '请填写已绑定 HTTPS 的自定义域名'
  } else if (!domain.startsWith('https://')) {
    errors.customDomain = '自定义域名必须以 https:// 开头'
  }
  return errors
}

function buildValidatedProfile(): AliyunOssProfile | null {
  const inlineErrors = validateRequiredFields()
  fieldErrors.value = inlineErrors
  if (Object.keys(inlineErrors).length > 0) {
    toast.error('请修正表单中标红的必填项。')
    return null
  }

  const parsed = v.safeParse(aliyunOssProfileSchema, {
    profileId: DEFAULT_OSS_PROFILE_ID,
    alias: alias.value,
    region: region.value,
    bucket: bucket.value,
    customDomain: customDomain.value,
    prefix: prefix.value,
    mode: mode.value,
    authType: authType.value,
    stsExpiresAt:
      authType.value === 'sts' && stsExpiresAt.value.trim()
        ? stsExpiresAt.value.trim()
        : undefined,
    rememberCredentials: rememberCredentials.value
  })
  if (!parsed.success) {
    toast.error('部分配置格式不符合要求，请检查地域、Bucket 名及 HTTPS 域名。')
    return null
  }
  return parsed.output
}

async function copyTutorialKeyword(): Promise<void> {
  await copy(WECHAT_TUTORIAL_KEYWORD)
  keywordCopied.value = true
  cancelCopiedReset()
  resetCopiedLater()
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
  if (!IS_TAURI) {
    toast.warning('浏览器预览模式无法直接调用系统安全凭据库测试 OSS，请在桌面客户端中执行连接测试。')
    return
  }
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
      toast.info('已保存 OSS 配置（桌面端启动后将自动启用同步）。')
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
    toast.info(
      '已断开并清除本机凭据（未删除任何本机或桶内文件）。如不再使用请在阿里云 RAM 控制台吊销授权。'
    )
  } catch (error) {
    toast.error(`断开清除失败：${errorMessage(error)}`)
  } finally {
    busy.value = false
  }
}

async function syncWorkspaceNow(): Promise<void> {
  if (!IS_TAURI || !aliyunOssProfile.value || busy.value) return
  busy.value = true
  try {
    await syncVaultWithOss()
    await flushVaultSyncQueue()
    if (vaultSyncState.status === 'error' && vaultSyncState.lastError) {
      toast.error(`工作区同步未完成：${vaultSyncState.lastError}`)
    } else {
      toast.info('本地工作区已与私有 OSS 完成双向同步。')
    }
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
  const docId =
    baseName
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
    <!-- Unconfigured state -->
    <div
      v-if="!configured && !editing"
      class="rounded-lg border border-dashed border-border px-4 py-10 text-center text-xs text-muted"
    >
      <p class="text-sm font-semibold text-surface">我的 OSS（自有云盘自动同步）</p>
      <p class="mx-auto mt-1.5 max-w-lg leading-relaxed">
        设计稿默认自动实时保存在本机独立工作区。连接你自己掌控的私有阿里云 OSS 后，可开启多电脑自动双向同步与不可变历史版本备份。
      </p>
      <AppButton variant="outline" class="mt-4" data-test-id="home-oss-configure" @click="openConfig">
        配置 OSS
      </AppButton>
    </div>

    <!-- Config wizard -->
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
          <AppButton
            size="xs"
            variant="outline"
            data-test-id="oss-copy-keyword"
            @click="copyTutorialKeyword"
          >
            {{ keywordCopied ? '已复制 ✓' : '复制关键词' }}
          </AppButton>
          <span>仅在本地使用无需购买任何云服务</span>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">
            仓库别名 <span class="text-error" aria-hidden="true">*</span>
          </span>
          <AppInput
            v-model="alias"
            placeholder="例如：个人设计备份"
            :class="{ 'border-error': fieldErrors.alias }"
            @update:model-value="clearFieldError('alias')"
          />
          <span v-if="fieldErrors.alias" class="text-2xs text-error" role="alert">
            {{ fieldErrors.alias }}
          </span>
        </label>

        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">
            地域 (Region) <span class="text-error" aria-hidden="true">*</span>
          </span>
          <AppInput
            v-model="region"
            placeholder="例如：cn-beijing"
            :class="{ 'border-error': fieldErrors.region }"
            @update:model-value="clearFieldError('region')"
          />
          <span v-if="fieldErrors.region" class="text-2xs text-error" role="alert">
            {{ fieldErrors.region }}
          </span>
        </label>

        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">
            Bucket 名 <span class="text-error" aria-hidden="true">*</span>
          </span>
          <AppInput
            v-model="bucket"
            placeholder="仅私有 Bucket 名"
            :class="{ 'border-error': fieldErrors.bucket }"
            @update:model-value="clearFieldError('bucket')"
          />
          <span v-if="fieldErrors.bucket" class="text-2xs text-error" role="alert">
            {{ fieldErrors.bucket }}
          </span>
        </label>

        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">
            HTTPS 自定义域名 <span class="text-error" aria-hidden="true">*</span>
          </span>
          <AppInput
            v-model="customDomain"
            placeholder="https://oss.example.com"
            :class="{ 'border-error': fieldErrors.customDomain }"
            @update:model-value="clearFieldError('customDomain')"
          />
          <span v-if="fieldErrors.customDomain" class="text-2xs text-error" role="alert">
            {{ fieldErrors.customDomain }}
          </span>
        </label>

        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">允许访问的目录前缀（可选）</span>
          <AppInput v-model="prefix" placeholder="例如：ikund-designs/" />
        </label>

        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">访问模式</span>
          <select
            v-model="mode"
            class="h-8 rounded-md border border-border bg-panel-field px-2 text-xs text-surface"
          >
            <option value="backup">自动同步与备份模式（推荐，不删不覆盖）</option>
            <option value="readonly">只读模式（仅浏览与拉取副本，不上传）</option>
          </select>
        </label>

        <label class="flex flex-col gap-1 text-xs">
          <span class="font-medium text-surface">授权方式</span>
          <select
            v-model="authType"
            class="h-8 rounded-md border border-border bg-panel-field px-2 text-xs text-surface"
          >
            <option value="ram">专用低权限 RAM AccessKey（长期同步推荐，禁止主账号 AK）</option>
            <option value="sts">STS 临时凭证（短期临时授权）</option>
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
          <AppInput
            v-model="securityToken"
            type="password"
            autocomplete="off"
            placeholder="STS SecurityToken"
          />
        </label>
      </div>

      <label class="mt-3 flex items-center gap-2 text-xs text-muted">
        <input v-model="rememberCredentials" type="checkbox" />
        <span>
          {{
            IS_TAURI
              ? '记住凭据（保存至系统钥匙串 / Windows 凭据库；关闭则仅本次会话有效）'
              : '桌面客户端启用时将加密保存至系统钥匙串 / Windows 凭据库（当前浏览器预览仅保存配置参数）'
          }}
        </span>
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
      <div class="mb-4 rounded-lg border border-border bg-panel p-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h2 class="text-base font-semibold">{{ aliyunOssProfile.alias }}</h2>
              <span class="rounded bg-accent/10 px-1.5 py-0.5 text-2xs font-medium text-accent">
                {{ aliyunOssProfile.mode === 'backup' ? '自动双向同步' : '只读模式' }}
              </span>
            </div>
            <p class="mt-0.5 truncate text-xs text-muted">
              {{ aliyunOssProfile.bucket }} · {{ aliyunOssProfile.region }}
              <template v-if="aliyunOssProfile.prefix"> · 前缀 {{ aliyunOssProfile.prefix }}</template>
            </p>
            <p class="mt-1.5 text-xs text-muted">
              {{
                aliyunOssProfile.mode === 'backup'
                  ? '工作区内的设计稿在编辑停止后将自动上传备份，并在多设备间自动拉取更新；不会删除或覆盖旧版本。'
                  : '当前为只读模式，可从云端拉取历史副本，不会自动上传本地修改。'
              }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <AppButton
              v-if="IS_TAURI"
              size="sm"
              color="primary"
              variant="solid"
              :loading="busy || vaultSyncState.status === 'syncing'"
              @click="syncWorkspaceNow"
            >
              立即同步工作区
            </AppButton>
            <AppButton size="sm" variant="outline" @click="openConfig">修改配置</AppButton>
          </div>
        </div>
        <p
          v-if="vaultSyncState.lastError"
          class="mt-3 rounded-md border border-error/40 bg-error/5 px-3 py-2 text-xs text-error"
          role="alert"
        >
          最近同步异常：{{ vaultSyncState.lastError }}
        </p>
      </div>

      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0">
          <h3 class="text-sm font-medium text-surface">桶内原始 .fig 对象（高级手动操作）</h3>
          <p class="mt-0.5 text-xs text-muted">
            日常创作无需手动上传；如需查看桶内原始历史文件或下载指定版本副本，可在此按前缀刷新。
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <AppButton size="sm" variant="outline" :loading="listLoading" @click="refreshList(false)">
            刷新桶内列表
          </AppButton>
          <AppButton
            v-if="aliyunOssProfile.mode === 'backup'"
            size="sm"
            variant="outline"
            :loading="busy"
            @click="uploadNewVersion"
          >
            手动上传 .fig
          </AppButton>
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
        <p>当前未列出任何 .fig 文件。首次连接不会自动扫描整个桶，请点击上方「刷新桶内列表」按前缀拉取。</p>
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
