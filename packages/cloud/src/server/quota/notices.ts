import { CLOUD_ACCOUNT_PLAN_PATH } from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import type { TransactionalEmailService } from '#cloud/server/email'
import { CLOUD_FEATURE_KEYS } from '#cloud/server/policy/keys'
import type { CloudPolicy } from '#cloud/server/policy/policy'
import type { Kysely } from 'kysely'

/** Default hysteresis: usage must drop at least 5 percentage points below threshold to re-arm. */
export const NOTICE_HYSTERESIS_RATIO = 0.05

export type StorageThresholdLevel = 'ok' | 'tip-80' | 'warn-90' | 'full-100'

/**
 * Evaluates storage usage ratio against 80% / 90% / 100% thresholds using exact integer math
 * (never floating-point rounding drift at exact boundaries).
 */
export function storageUsageThreshold(
  usedBytes: number,
  limitBytes: number | null
): StorageThresholdLevel {
  if (limitBytes === null || limitBytes <= 0) return 'ok'
  if (usedBytes >= limitBytes) return 'full-100'
  if (usedBytes * 100 >= limitBytes * 90) return 'warn-90'
  if (usedBytes * 100 >= limitBytes * 80) return 'tip-80'
  return 'ok'
}

/**
 * Whether a previously sent notice for `thresholdPercent` (e.g. 90 or 100) may be cleared and
 * re-armed: requires usage to drop strictly below `thresholdPercent - hysteresisPercent`.
 */
export function shouldClearThresholdNotice(
  usedBytes: number,
  limitBytes: number | null,
  thresholdPercent = 100,
  hysteresisPercent = 5
): boolean {
  if (limitBytes === null || limitBytes <= 0) return true
  const clearPercent = Math.max(0, thresholdPercent - hysteresisPercent)
  return usedBytes * 100 < limitBytes * clearPercent
}

export type StorageLimitNoticeResult = {
  /** Accounts told this pass that their storage is full. */
  notified: number
  /** Accounts back under their plan by at least the hysteresis margin, re-armed for future notices. */
  cleared: number
}

export type StorageLimitNoticeOptions = {
  policy: CloudPolicy
  email: TransactionalEmailService
  publicURL: string
  /** Whether the server sells plans, so the email offers more storage. */
  upgradable: boolean
  deploymentMode: 'official' | 'self-hosted'
  /** Percentage points below 100% required before clearing a sent notice; defaults to 5. */
  hysteresisPercent?: number
}

/**
 * Emails each account once when it holds all the storage its plan allows, which makes its
 * workspaces read-only (`storageLimitReached`), whether it filled its plan or its plan shrank below
 * what it holds, as when a subscription lapses. A pass compares every owner's committed storage
 * with their plan, so it reaches both however the plan changed.
 */
export function createStorageLimitNoticeService(
  database: Kysely<CloudDatabase>,
  options: StorageLimitNoticeOptions
) {
  /**
   * Each account's limit: a number, null when its plan sets none, or undefined when the policy
   * failed to answer, which decides nothing either way until a pass where it answers.
   */
  async function limit(userId: string): Promise<number | null | undefined> {
    const maximum = await options.policy.numberResolution(
      CLOUD_FEATURE_KEYS.maximumStorageBytes,
      Number.MAX_SAFE_INTEGER,
      { targetingKey: userId, subjectType: 'user', deploymentMode: options.deploymentMode }
    )
    if (maximum.failed) return undefined
    return maximum.value === Number.MAX_SAFE_INTEGER ? null : maximum.value
  }

  async function notify(userId: string, usedBytes: number, limitBytes: number): Promise<boolean> {
    return database.transaction().execute(async (transaction) => {
      const notice = await transaction
        .insertInto('storageLimitNotice')
        .values({ userId })
        .onConflict((conflict) => conflict.column('userId').doNothing())
        .returning('notifiedAt')
        .executeTakeFirst()
      if (!notice) return false
      const user = await transaction
        .selectFrom('user')
        .select(['name', 'email'])
        .where('id', '=', userId)
        .executeTakeFirst()
      if (!user) return false
      await options.email.enqueue(
        {
          idempotencyKey: `storage-limit-reached/${userId}/${new Date(notice.notifiedAt).getTime()}`,
          kind: 'storage-limit-reached',
          recipientEmail: user.email,
          payload: {
            name: user.name,
            usedBytes,
            limitBytes,
            upgradable: options.upgradable,
            actionURL: new URL(
              options.upgradable ? CLOUD_ACCOUNT_PLAN_PATH : '/',
              options.publicURL
            ).href
          }
        },
        transaction
      )
      return true
    })
  }

  return {
    async notifyStorageLimits(): Promise<StorageLimitNoticeResult> {
      const [owners, notices] = await Promise.all([
        database
          .selectFrom('workspace')
          .innerJoin('workspaceStorageUsage', 'workspaceStorageUsage.workspaceId', 'workspace.id')
          .select((expression) => [
            'workspace.ownerId',
            expression.fn.sum<string | number>('workspaceStorageUsage.committedBytes').as('bytes')
          ])
          .groupBy('workspace.ownerId')
          .execute(),
        database.selectFrom('storageLimitNotice').select('userId').execute()
      ])
      const usage = new Map(owners.map((owner) => [owner.ownerId, Number(owner.bytes)]))
      const result: StorageLimitNoticeResult = { notified: 0, cleared: 0 }
      for (const [userId, usedBytes] of usage) {
        const limitBytes = await limit(userId)
        if (typeof limitBytes === 'number' && usedBytes >= limitBytes) {
          if (await notify(userId, usedBytes, limitBytes)) result.notified++
        }
      }
      // A notice clears only after usage drops below the hysteresis margin (default 95% of limit),
      // preventing repeated spam when usage oscillates right around 100%.
      const hysteresisPercent = options.hysteresisPercent ?? 5
      for (const { userId } of notices) {
        const usedBytes = usage.get(userId) ?? 0
        const limitBytes = await limit(userId)
        if (limitBytes === undefined) continue
        if (!shouldClearThresholdNotice(usedBytes, limitBytes, 100, hysteresisPercent)) continue
        await database.deleteFrom('storageLimitNotice').where('userId', '=', userId).execute()
        result.cleared++
      }
      return result
    }
  }
}

export type StorageLimitNoticeService = ReturnType<typeof createStorageLimitNoticeService>
