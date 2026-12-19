import { StorageSerializers, useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'
import { computed, ref } from 'vue'

import { IS_BROWSER } from '@/constants'

import { aliyunOssProfileSchema, type AliyunOssProfile } from './schema'

const OSS_PROFILE_STORAGE_KEY = 'ikund:aliyun-oss-profile-v1'
export const DEFAULT_OSS_PROFILE_ID = 'primary'
export const WECHAT_TUTORIAL_KEYWORD = 'IkunD免费云部署'

const stored = !IS_BROWSER
  ? ref<unknown>(null)
  : useLocalStorage<unknown>(OSS_PROFILE_STORAGE_KEY, null, {
      serializer: StorageSerializers.object,
      writeDefaults: false
    })

/** Validated non-secret Aliyun OSS profile, or null when not configured. */
export const aliyunOssProfile = computed<AliyunOssProfile | null>(() => {
  const parsed = v.safeParse(aliyunOssProfileSchema, stored.value)
  return parsed.success ? parsed.output : null
})

export function saveAliyunOssProfile(profile: AliyunOssProfile): void {
  stored.value = v.parse(aliyunOssProfileSchema, profile)
}

export function clearAliyunOssProfile(): void {
  stored.value = null
}
