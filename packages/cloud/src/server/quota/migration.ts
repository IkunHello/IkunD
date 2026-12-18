import { staticEntitlementsSchema, type StaticEntitlements } from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import { annualStorage } from '#cloud/server/policy/capacity'
import type { Kysely } from 'kysely'
import * as v from 'valibot'

export const DEFAULT_MIGRATION_NOTICE_DAYS = 90
const DAY_MS = 24 * 60 * 60_000

export type MigrationCategory = 'promised' | 'trial' | 'new' | 'unknown'

export type MigrationAccountReport = {
  userId: string
  category: MigrationCategory
  committedBytes: number
  reservedBytes: number
  excessOverFreeBytes: number
  currentMaximumBytes: number | null
  notifiedAt: string | null
  transitionEndsAt: string | null
}

export type MigrationAnalysisReport = {
  generatedAt: string
  freeLimitBytes: number
  counts: Record<MigrationCategory, number>
  totalExcessBytes: number
  activeReservationCount: number
  ownerlessWorkspaceCount: number
  accounts: MigrationAccountReport[]
}

export type EnrollMigrationBatchOptions = {
  batchId: string
  /** When omitted, considers all eligible non-unknown accounts; otherwise only these userIds. */
  userIds?: readonly string[]
  /** Defaults to true (read-only dry run). Must be explicitly false to write entitlements. */
  dryRun?: boolean
  /** Minimum advance notice window for legacy trial accounts; defaults to 90 days. */
  noticeDays?: number
  /** Temporary floor during the 90-day transition for trial accounts without an explicit promise. */
  defaultTrialBytes?: number
  now?: Date
}

export type EnrollMigrationBatchResult = {
  batchId: string
  dryRun: boolean
  enrolled: number
  skipped: number
  promisedProtected: number
  trialNotified: number
  accounts: Array<{
    userId: string
    category: MigrationCategory
    action: 'enroll-promised' | 'enroll-trial' | 'skip-already-enrolled' | 'skip-unknown'
    protectionBytes: number | null
    transitionEndsAt: string | null
  }>
}

export type RollbackMigrationBatchResult = {
  batchId: string
  reverted: number
  preservedPaidOrders: number
}

function classifyAccount(stored: StaticEntitlements | null): MigrationCategory {
  if (!stored) return 'trial'
  if (stored.storage.capacity) {
    if (stored.storage.capacity.protection?.until === null) return 'promised'
    return 'new'
  }
  if (stored.storage.maximumBytes !== undefined) return 'promised'
  return 'trial'
}

/**
 * Generates a read-only migration report classifying accounts into promised, trial, new, and
 * unknown (ownerless workspaces), without mutating any records.
 */
export async function analyzeMigration(
  database: Kysely<CloudDatabase>,
  now = new Date()
): Promise<MigrationAnalysisReport> {
  const [users, workspaces, usageRows, reservationRows, entitlementRows] = await Promise.all([
    database.selectFrom('user').select('id').execute(),
    database.selectFrom('workspace').select(['id', 'ownerId']).execute(),
    database
      .selectFrom('workspaceStorageUsage')
      .select(['workspaceId', 'committedBytes'])
      .execute(),
    database
      .selectFrom('uploadStorageReservation')
      .select(['workspaceId', 'bytes'])
      .where('committedAt', 'is', null)
      .where('releasedAt', 'is', null)
      .where('expiresAt', '>', now)
      .execute(),
    database.selectFrom('accountEntitlement').select(['userId', 'values', 'source']).execute()
  ])

  const userIds = new Set(users.map((u) => u.id))
  const usageByWorkspace = new Map(usageRows.map((r) => [r.workspaceId, Number(r.committedBytes)]))
  const reservedByWorkspace = new Map<string, number>()
  for (const row of reservationRows) {
    reservedByWorkspace.set(
      row.workspaceId,
      (reservedByWorkspace.get(row.workspaceId) ?? 0) + Number(row.bytes)
    )
  }

  let ownerlessWorkspaceCount = 0
  const committedByOwner = new Map<string, number>()
  const reservedByOwner = new Map<string, number>()
  for (const ws of workspaces) {
    if (!ws.ownerId || !userIds.has(ws.ownerId)) {
      ownerlessWorkspaceCount++
      continue
    }
    committedByOwner.set(
      ws.ownerId,
      (committedByOwner.get(ws.ownerId) ?? 0) + (usageByWorkspace.get(ws.id) ?? 0)
    )
    reservedByOwner.set(
      ws.ownerId,
      (reservedByOwner.get(ws.ownerId) ?? 0) + (reservedByWorkspace.get(ws.id) ?? 0)
    )
  }

  const entitlementsByUser = new Map(
    entitlementRows.map((row) => [row.userId, v.parse(staticEntitlementsSchema, row.values)])
  )

  const counts: Record<MigrationCategory, number> = {
    promised: 0,
    trial: 0,
    new: 0,
    unknown: ownerlessWorkspaceCount
  }
  let totalExcessBytes = 0
  const accounts: MigrationAccountReport[] = []

  for (const user of users) {
    const stored = entitlementsByUser.get(user.id) ?? null
    const category = classifyAccount(stored)
    counts[category]++
    const committedBytes = committedByOwner.get(user.id) ?? 0
    const reservedBytes = reservedByOwner.get(user.id) ?? 0
    const excessOverFreeBytes = Math.max(0, committedBytes - annualStorage.FREE.bytes)
    totalExcessBytes += excessOverFreeBytes
    accounts.push({
      userId: user.id,
      category,
      committedBytes,
      reservedBytes,
      excessOverFreeBytes,
      currentMaximumBytes: stored?.storage.maximumBytes ?? null,
      notifiedAt: stored?.storage.capacity?.migration?.notifiedAt ?? null,
      transitionEndsAt: stored?.storage.capacity?.migration?.transitionEndsAt ?? null
    })
  }

  return {
    generatedAt: now.toISOString(),
    freeLimitBytes: annualStorage.FREE.bytes,
    counts,
    totalExcessBytes,
    activeReservationCount: reservationRows.length,
    ownerlessWorkspaceCount,
    accounts
  }
}

/**
 * Enrolls a batch of legacy accounts into `storage.capacity` safely and idempotently:
 * - Promised accounts keep their explicit limit permanently (`protection.until = null`).
 * - Trial accounts receive a 90-day transition notice (`notifiedAt` & `transitionEndsAt`) and are
 *   never downgraded before the notice window ends.
 * - Re-running never overwrites paid `periods` added later.
 */
export async function enrollMigrationBatch(
  database: Kysely<CloudDatabase>,
  options: EnrollMigrationBatchOptions
): Promise<EnrollMigrationBatchResult> {
  const dryRun = options.dryRun !== false
  const noticeDays = options.noticeDays ?? DEFAULT_MIGRATION_NOTICE_DAYS
  const now = options.now ?? new Date()
  const transitionEndsAt = new Date(now.getTime() + noticeDays * DAY_MS).toISOString()
  const notifiedAt = now.toISOString()
  const defaultTrialBytes = options.defaultTrialBytes ?? 10 * 1024 ** 3

  const report = await analyzeMigration(database, now)
  const targetSet = options.userIds ? new Set(options.userIds) : null
  const result: EnrollMigrationBatchResult = {
    batchId: options.batchId,
    dryRun,
    enrolled: 0,
    skipped: 0,
    promisedProtected: 0,
    trialNotified: 0,
    accounts: []
  }

  for (const account of report.accounts) {
    if (targetSet && !targetSet.has(account.userId)) continue
    const existingRow = await database
      .selectFrom('accountEntitlement')
      .selectAll()
      .where('userId', '=', account.userId)
      .executeTakeFirst()
    const stored = existingRow
      ? v.parse(staticEntitlementsSchema, existingRow.values)
      : v.parse(staticEntitlementsSchema, {})

    // Already enrolled (or already migrated): never overwrite existing capacity or paid periods.
    if (stored.storage.capacity) {
      result.skipped++
      result.accounts.push({
        userId: account.userId,
        category: account.category,
        action: 'skip-already-enrolled',
        protectionBytes: stored.storage.capacity.protection?.bytes ?? null,
        transitionEndsAt: stored.storage.capacity.migration?.transitionEndsAt ?? null
      })
      continue
    }

    if (account.category === 'promised' && stored.storage.maximumBytes !== undefined) {
      const protectionBytes = stored.storage.maximumBytes
      const updated: StaticEntitlements = {
        ...stored,
        storage: {
          ...stored.storage,
          capacity: {
            periods: [],
            protection: { bytes: protectionBytes, until: null },
            migration: {
              batchId: options.batchId,
              category: 'promised',
              notifiedAt,
              transitionEndsAt: null,
              previousMaximumBytes: stored.storage.maximumBytes,
              previousSource: existingRow?.source ?? null
            }
          }
        }
      }
      if (!dryRun) {
        await writeMigratedEntitlement(database, account.userId, updated, existingRow !== undefined)
      }
      result.enrolled++
      result.promisedProtected++
      result.accounts.push({
        userId: account.userId,
        category: 'promised',
        action: 'enroll-promised',
        protectionBytes,
        transitionEndsAt: null
      })
      continue
    }

    // Legacy trial account without explicit promise: grant 90-day transition protection.
    const protectionBytes = Math.max(
      defaultTrialBytes,
      account.committedBytes,
      annualStorage.FREE.bytes
    )
    const updated: StaticEntitlements = {
      ...stored,
      storage: {
        ...stored.storage,
        capacity: {
          periods: [],
          protection: { bytes: protectionBytes, until: transitionEndsAt },
          migration: {
            batchId: options.batchId,
            category: 'trial',
            notifiedAt,
            transitionEndsAt,
            previousMaximumBytes: stored.storage.maximumBytes ?? null,
            previousSource: existingRow?.source ?? null
          }
        }
      }
    }
    if (!dryRun) {
      await writeMigratedEntitlement(database, account.userId, updated, existingRow !== undefined)
    }
    result.enrolled++
    result.trialNotified++
    result.accounts.push({
      userId: account.userId,
      category: 'trial',
      action: 'enroll-trial',
      protectionBytes,
      transitionEndsAt
    })
  }

  return result
}

async function writeMigratedEntitlement(
  database: Kysely<CloudDatabase>,
  userId: string,
  values: StaticEntitlements,
  exists: boolean
): Promise<void> {
  const source = 'migration'
  if (exists) {
    await database
      .updateTable('accountEntitlement')
      .set({
        values,
        source,
        revision: (expression) => expression('accountEntitlement.revision', '+', 1),
        updatedAt: new Date()
      })
      .where('userId', '=', userId)
      .execute()
    return
  }
  await database
    .insertInto('accountEntitlement')
    .values({ userId, values, source })
    .execute()
}

/**
 * Rolls back a specific migration batch without touching documents, orders, or paid periods added
 * after migration. Accounts with paid periods keep their periods intact while reverting migration
 * protection; accounts without paid periods restore their exact pre-migration state.
 */
export async function rollbackMigrationBatch(
  database: Kysely<CloudDatabase>,
  batchId: string
): Promise<RollbackMigrationBatchResult> {
  const rows = await database.selectFrom('accountEntitlement').selectAll().execute()
  let reverted = 0
  let preservedPaidOrders = 0

  for (const row of rows) {
    const stored = v.parse(staticEntitlementsSchema, row.values)
    const migration = stored.storage.capacity?.migration
    if (!migration || migration.batchId !== batchId) continue

    const periods = stored.storage.capacity?.periods ?? []
    if (periods.length > 0) {
      // Preserve paid periods added after migration; only drop the migration metadata & trial protection.
      const restored: StaticEntitlements = {
        ...stored,
        storage: {
          ...(migration.previousMaximumBytes !== null && migration.previousMaximumBytes !== undefined
            ? { maximumBytes: migration.previousMaximumBytes }
            : {}),
          capacity: {
            periods,
            ...(stored.storage.capacity?.grace ? { grace: stored.storage.capacity.grace } : {})
          }
        }
      }
      await database
        .updateTable('accountEntitlement')
        .set({
          values: restored,
          source: migration.previousSource ?? row.source,
          revision: (expression) => expression('accountEntitlement.revision', '+', 1),
          updatedAt: new Date()
        })
        .where('userId', '=', row.userId)
        .execute()
      reverted++
      preservedPaidOrders++
      continue
    }

    // No paid periods: restore exact pre-migration state.
    if (migration.previousSource === null || migration.previousSource === undefined) {
      await database.deleteFrom('accountEntitlement').where('userId', '=', row.userId).execute()
    } else {
      const { capacity: _dropped, ...restStorage } = stored.storage
      const restored: StaticEntitlements = {
        ...stored,
        storage: {
          ...restStorage,
          ...(migration.previousMaximumBytes !== null && migration.previousMaximumBytes !== undefined
            ? { maximumBytes: migration.previousMaximumBytes }
            : {})
        }
      }
      await database
        .updateTable('accountEntitlement')
        .set({
          values: restored,
          source: migration.previousSource,
          revision: (expression) => expression('accountEntitlement.revision', '+', 1),
          updatedAt: new Date()
        })
        .where('userId', '=', row.userId)
        .execute()
    }
    reverted++
  }

  return { batchId, reverted, preservedPaidOrders }
}
