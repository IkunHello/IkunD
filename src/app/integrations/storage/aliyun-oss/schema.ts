import * as v from 'valibot'

export const aliyunOssModeSchema = v.picklist(['readonly', 'backup'])
export const aliyunOssAuthTypeSchema = v.picklist(['sts', 'ram'])

/**
 * Non-secret Aliyun OSS connection metadata persisted in local preferences.
 * Access keys and STS tokens are stored exclusively by the native Rust credential store.
 */
export const aliyunOssProfileSchema = v.object({
  profileId: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  alias: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
  region: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
  bucket: v.pipe(v.string(), v.trim(), v.minLength(3), v.maxLength(63)),
  customDomain: v.pipe(v.string(), v.trim(), v.url(), v.startsWith('https://')),
  prefix: v.pipe(v.string(), v.trim(), v.maxLength(256)),
  mode: aliyunOssModeSchema,
  authType: aliyunOssAuthTypeSchema,
  stsExpiresAt: v.optional(v.string()),
  rememberCredentials: v.boolean()
})

export type AliyunOssMode = v.InferOutput<typeof aliyunOssModeSchema>
export type AliyunOssAuthType = v.InferOutput<typeof aliyunOssAuthTypeSchema>
export type AliyunOssProfile = v.InferOutput<typeof aliyunOssProfileSchema>
