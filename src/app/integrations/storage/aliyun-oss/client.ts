import { invoke } from '@tauri-apps/api/core'

import { randomHex } from '@open-pencil/std/random'

import { IS_TAURI } from '@/constants'

import type { AliyunOssProfile } from './schema'

export interface OssCredentialInput {
  accessKeyId: string
  accessKeySecret: string
  securityToken?: string
  expiresAt?: string
}

export interface OssTestStep {
  step: string
  ok: boolean
  message: string
}

export interface OssTestResult {
  ok: boolean
  steps: OssTestStep[]
  emptyPrefix: boolean
  probeObjectKey: string | null
}

export interface OssObjectItem {
  key: string
  name: string
  size: number
  lastModified: string
  isIkundVersion: boolean
  documentId: string | null
}

export interface OssListPageResult {
  items: OssObjectItem[]
  nextContinuationToken: string | null
  isTruncated: boolean
}

export interface OssPullResult {
  localPath: string
  size: number
  sha256: string
  verifiedAgainstMetadata: boolean
}

export interface OssPushResult {
  objectKey: string
  versionId: string
  sha256: string
  size: number
  uploadedAt: string
}

export interface OssRemoteDocMeta {
  schemaVersion: number
  docId: string
  name: string
  kind: string
  updatedAt: string
  latestVersionId: string
  latestVersionFile: string
  sha256: string
  byteLength: number
  hasCover: boolean
}

export interface OssSyncPushResult {
  docId: string
  versionId: string
  versionFile: string
  sha256: string
  byteLength: number
  updatedAt: string
}

function toRustProfile(profile: AliyunOssProfile) {
  return {
    profileId: profile.profileId,
    region: profile.region,
    bucket: profile.bucket,
    customDomain: profile.customDomain,
    prefix: profile.prefix,
    mode: profile.mode
  }
}

function assertDesktopRuntime(): void {
  if (!IS_TAURI) {
    throw new Error('自有阿里云 OSS 直连仅在 IkunD 桌面客户端中可用。')
  }
}

export async function ossSaveCredentials(
  profileId: string,
  credentials: OssCredentialInput,
  remember: boolean
): Promise<void> {
  assertDesktopRuntime()
  await invoke('oss_save_credentials', {
    profileId,
    credentials: {
      accessKeyId: credentials.accessKeyId.trim(),
      accessKeySecret: credentials.accessKeySecret.trim(),
      securityToken: credentials.securityToken?.trim() || null,
      expiresAt: credentials.expiresAt?.trim() || null
    },
    remember
  })
}

export async function ossTestConnection(profile: AliyunOssProfile): Promise<OssTestResult> {
  assertDesktopRuntime()
  return invoke<OssTestResult>('oss_test_connection', {
    profile: toRustProfile(profile)
  })
}

export async function ossListPage(
  profile: AliyunOssProfile,
  options?: { continuationToken?: string | null; subPrefix?: string | null }
): Promise<OssListPageResult> {
  assertDesktopRuntime()
  return invoke<OssListPageResult>('oss_list_page', {
    profile: toRustProfile(profile),
    continuationToken: options?.continuationToken ?? null,
    subPrefix: options?.subPrefix ?? null
  })
}

export async function ossListVersions(
  profile: AliyunOssProfile,
  documentId: string
): Promise<OssListPageResult> {
  assertDesktopRuntime()
  return invoke<OssListPageResult>('oss_list_versions', {
    profile: toRustProfile(profile),
    documentId
  })
}

export async function ossPullCopy(
  profile: AliyunOssProfile,
  objectKey: string,
  destinationPath: string
): Promise<OssPullResult> {
  assertDesktopRuntime()
  return invoke<OssPullResult>('oss_pull_copy', {
    profile: toRustProfile(profile),
    objectKey,
    destinationPath,
    transferId: `pull-${randomHex(6)}`
  })
}

export async function ossPushSnapshot(
  profile: AliyunOssProfile,
  params: {
    localFilePath: string
    documentId: string
    documentName: string
    parentVersion?: string | null
  }
): Promise<OssPushResult> {
  assertDesktopRuntime()
  return invoke<OssPushResult>('oss_push_snapshot', {
    profile: toRustProfile(profile),
    localFilePath: params.localFilePath,
    documentId: params.documentId,
    documentName: params.documentName,
    parentVersion: params.parentVersion ?? null,
    versionId: randomHex(6),
    transferId: `push-${randomHex(6)}`
  })
}

export async function ossCancelTransfer(transferId: string): Promise<boolean> {
  assertDesktopRuntime()
  return invoke<boolean>('oss_cancel_transfer', { transferId })
}

export async function ossForgetProfile(profileId: string): Promise<void> {
  assertDesktopRuntime()
  await invoke('oss_forget_profile', { profileId })
}

export async function ossSyncListDocs(profile: AliyunOssProfile): Promise<OssRemoteDocMeta[]> {
  assertDesktopRuntime()
  return invoke<OssRemoteDocMeta[]>('oss_sync_list_docs', {
    profile: toRustProfile(profile)
  })
}

export async function ossSyncPullCover(
  profile: AliyunOssProfile,
  docId: string
): Promise<boolean> {
  assertDesktopRuntime()
  return invoke<boolean>('oss_sync_pull_cover', {
    profile: toRustProfile(profile),
    docId
  })
}

export async function ossSyncPullVersion<T>(
  profile: AliyunOssProfile,
  remoteMeta: OssRemoteDocMeta
): Promise<T> {
  assertDesktopRuntime()
  return invoke<T>('oss_sync_pull_version', {
    profile: toRustProfile(profile),
    remoteMeta
  })
}

export async function ossSyncPushDoc(
  profile: AliyunOssProfile,
  docId: string
): Promise<OssSyncPushResult> {
  assertDesktopRuntime()
  return invoke<OssSyncPushResult>('oss_sync_push_doc', {
    profile: toRustProfile(profile),
    docId,
    versionId: randomHex(6)
  })
}
