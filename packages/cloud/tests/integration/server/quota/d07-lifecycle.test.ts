import { describe, expect, test } from 'bun:test'

import { createCloudTestDatabase } from '#cloud-tests/helpers/database'
import { staticEntitlementsSchema } from '#cloud/contract'
import {
  createAccountEntitlementRepository,
  createDefaultCloudPolicy,
  createStorageLimitNoticeService,
  createTransactionalEmailService,
  EntitlementOpenFeatureProvider,
  StaticEntitlementSource,
  staticEntitlementValues
} from '#cloud/server'
import { annualStorage, capacityLimit } from '#cloud/server/policy/capacity'
import {
  analyzeMigration,
  consumeGraceEditBuffer,
  DEFAULT_GRACE_BUFFER_BYTES,
  enrollMigrationBatch,
  evaluateCapacityGraceState,
  GRACE_DURATION_MS,
  rollbackMigrationBatch,
  shouldClearThresholdNotice,
  storageUsageThreshold
} from '#cloud/server/quota'
import * as v from 'valibot'

const MB = 1024 ** 2
const GB = 1024 ** 3
const DAY_MS = 24 * 60 * 60_000

async function createUser(database: Awaited<ReturnType<typeof createCloudTestDatabase>>['database'], email: string, name: string) {
  const id = crypto.randomUUID()
  const now = new Date()
  await database
    .insertInto('user')
    .values({
      id,
      email,
      name,
      emailVerified: true,
      createdAt: now,
      updatedAt: now
    })
    .execute()
  return id
}

describe('D07 T07: notice thresholds and 5% hysteresis deduplication', () => {
  test('evaluates 80%, 90%, and 100% boundaries exactly and enforces 5% hysteresis before re-arming', async () => {
    expect(storageUsageThreshold(399 * MB, 500 * MB)).toBe('ok')
    expect(storageUsageThreshold(400 * MB, 500 * MB)).toBe('tip-80')
    expect(storageUsageThreshold(450 * MB, 500 * MB)).toBe('warn-90')
    expect(storageUsageThreshold(500 * MB, 500 * MB)).toBe('full-100')

    // 90% threshold clears only below 85%; 100% threshold clears only below 95%.
    expect(shouldClearThresholdNotice(430 * MB, 500 * MB, 90, 5)).toBe(false)
    expect(shouldClearThresholdNotice(424 * MB, 500 * MB, 90, 5)).toBe(true)
    expect(shouldClearThresholdNotice(480 * MB, 500 * MB, 100, 5)).toBe(false)
    expect(shouldClearThresholdNotice(474 * MB, 500 * MB, 100, 5)).toBe(true)

    const { database, close } = await createCloudTestDatabase()
    try {
      const ownerId = await createUser(database, 't07@example.com', 'Owner')
      const workspaceId = crypto.randomUUID()
      await database
        .insertInto('workspace')
        .values({
          id: workspaceId,
          name: 'T07 Studio',
          slug: `t07-${workspaceId}`,
          createdBy: ownerId,
          ownerId
        })
        .execute()
      await database
        .insertInto('workspaceStorageUsage')
        .values({ workspaceId, committedBytes: 500 * MB })
        .execute()

      const notices = createStorageLimitNoticeService(database, {
        policy: createDefaultCloudPolicy(
          new EntitlementOpenFeatureProvider(
            new StaticEntitlementSource(
              staticEntitlementValues({ storage: { maximumBytes: 500 * MB } })
            )
          )
        ),
        email: createTransactionalEmailService(database, {
          encryptionSecret: 'd07-notice-test-secret-at-least-32-characters',
          from: 'cloud@example.com'
        }),
        publicURL: 'https://cloud.example.com',
        upgradable: false,
        deploymentMode: 'official'
      })

      // Hits 100%: notifies once.
      expect(await notices.notifyStorageLimits()).toEqual({ notified: 1, cleared: 0 })
      expect(await notices.notifyStorageLimits()).toEqual({ notified: 0, cleared: 0 })

      // Drops to 97% (within 5% hysteresis band): does NOT clear, so returning to 100% does NOT spam.
      await database
        .updateTable('workspaceStorageUsage')
        .set({ committedBytes: 485 * MB })
        .where('workspaceId', '=', workspaceId)
        .execute()
      expect(await notices.notifyStorageLimits()).toEqual({ notified: 0, cleared: 0 })

      await database
        .updateTable('workspaceStorageUsage')
        .set({ committedBytes: 500 * MB })
        .where('workspaceId', '=', workspaceId)
        .execute()
      expect(await notices.notifyStorageLimits()).toEqual({ notified: 0, cleared: 0 })

      // Drops to 94% (below 95%): clears & re-arms, so hitting 100% again sends a second notice.
      await database
        .updateTable('workspaceStorageUsage')
        .set({ committedBytes: 470 * MB })
        .where('workspaceId', '=', workspaceId)
        .execute()
      expect(await notices.notifyStorageLimits()).toEqual({ notified: 0, cleared: 1 })

      await database
        .updateTable('workspaceStorageUsage')
        .set({ committedBytes: 500 * MB })
        .where('workspaceId', '=', workspaceId)
        .execute()
      expect(await notices.notifyStorageLimits()).toEqual({ notified: 1, cleared: 0 })
    } finally {
      await close()
    }
  })
})

describe('D07 T09: 30-day expiry grace period and 10 MB cumulative edit buffer', () => {
  test('S5 expires at 700 MB -> +6 MB succeeds, +5 MB rejected, day 30 read-only, cleaning to 490 MB recovers', async () => {
    const { database, close } = await createCloudTestDatabase()
    try {
      const ownerId = await createUser(database, 't09@example.com', 'Grace Owner')
      const repo = createAccountEntitlementRepository(database)
      const startAt = '2026-01-01T00:00:00.000Z'
      const endAt = '2027-01-01T00:00:00.000Z'
      await repo.set(
        ownerId,
        {
          storage: {
            capacity: {
              periods: [{ sku: 'S5', startAt, endAt }]
            }
          }
        },
        'billing'
      )

      const day1 = new Date(Date.parse(endAt) + DAY_MS)
      // New documents / imports are blocked during grace.
      const newDocAttempt = await consumeGraceEditBuffer(database, ownerId, {
        isExistingDocument: false,
        netDeltaBytes: 1 * MB,
        usedBytes: 700 * MB,
        now: day1
      })
      expect(newDocAttempt.allowed).toBe(false)
      expect(newDocAttempt.reason).toBe('new-resource-blocked')
      expect(newDocAttempt.state.status).toBe('grace')

      // Existing document +6 MB succeeds within 10 MB cumulative buffer.
      const edit1 = await consumeGraceEditBuffer(database, ownerId, {
        isExistingDocument: true,
        netDeltaBytes: 6 * MB,
        usedBytes: 700 * MB,
        now: day1
      })
      expect(edit1.allowed).toBe(true)
      expect(edit1.state.bufferUsedBytes).toBe(6 * MB)
      expect(edit1.state.bufferRemainingBytes).toBe(DEFAULT_GRACE_BUFFER_BYTES - 6 * MB)

      // Next existing document +5 MB exceeds cumulative 10 MB buffer -> rejected.
      const edit2 = await consumeGraceEditBuffer(database, ownerId, {
        isExistingDocument: true,
        netDeltaBytes: 5 * MB,
        usedBytes: 706 * MB,
        now: day1
      })
      expect(edit2.allowed).toBe(false)
      expect(edit2.reason).toBe('buffer-exhausted')

      // At day 30 cutoff -> transitions to read-only.
      const day30 = new Date(Date.parse(endAt) + GRACE_DURATION_MS)
      const afterCutoff = await consumeGraceEditBuffer(database, ownerId, {
        isExistingDocument: true,
        netDeltaBytes: 1 * MB,
        usedBytes: 706 * MB,
        now: day30
      })
      expect(afterCutoff.allowed).toBe(false)
      expect(afterCutoff.reason).toBe('grace-expired')
      expect(afterCutoff.state.status).toBe('read-only')

      // Cleaning usage down to 490 MB (<= 500 MB free limit) immediately restores normal state.
      const recovered = await consumeGraceEditBuffer(database, ownerId, {
        isExistingDocument: true,
        netDeltaBytes: 1 * MB,
        usedBytes: 490 * MB,
        now: day30
      })
      expect(recovered.allowed).toBe(true)
      expect(recovered.state.status).toBe('normal')
      const storedAfter = v.parse(staticEntitlementsSchema, (await repo.get(ownerId))!.values)
      expect(storedAfter.storage.capacity?.grace).toBeUndefined()

      // Pure state helper sanity check: buffer disabled (0) rejects immediately during grace.
      const disabled = evaluateCapacityGraceState(
        { capacity: { periods: [{ sku: 'S5', startAt, endAt }] } },
        700 * MB,
        day1.getTime(),
        { bufferLimitBytes: 0 }
      )
      expect(disabled.status).toBe('grace')
      expect(disabled.bufferRemainingBytes).toBe(0)
    } finally {
      await close()
    }
  })
})

describe('D07 T13: 90-day migration dry-run, enrollment, idempotency, and batch rollback', () => {
  test('protects promised 10 GB accounts, gives trial accounts 90-day notice, and rolls back without losing paid periods', async () => {
    const { database, close } = await createCloudTestDatabase()
    try {
      const promisedId = await createUser(database, 'promised@example.com', 'Promised')
      const trialId = await createUser(database, 'trial@example.com', 'Trial')
      const repo = createAccountEntitlementRepository(database)

      // Account A has an explicit 10 GB promise; Account B has no explicit promise (legacy trial).
      await repo.set(promisedId, { storage: { maximumBytes: 10 * GB } }, 'operator')

      const now = new Date('2026-06-01T00:00:00.000Z')
      const analysis = await analyzeMigration(database, now)
      expect(analysis.counts.promised).toBe(1)
      expect(analysis.counts.trial).toBe(1)

      // Dry-run does not mutate DB.
      const preview = await enrollMigrationBatch(database, {
        batchId: 'batch-01',
        dryRun: true,
        now
      })
      expect(preview.enrolled).toBe(2)
      expect(preview.promisedProtected).toBe(1)
      expect(preview.trialNotified).toBe(1)
      expect(await repo.get(trialId)).toBeUndefined()

      // Real enrollment applies 10 GB permanent protection to A and 90-day notice protection to B.
      const applied = await enrollMigrationBatch(database, {
        batchId: 'batch-01',
        dryRun: false,
        defaultTrialBytes: 2 * GB,
        now
      })
      expect(applied.enrolled).toBe(2)

      // Re-running the same batch is idempotent and skips already-enrolled accounts.
      const rerun = await enrollMigrationBatch(database, {
        batchId: 'batch-01',
        dryRun: false,
        now
      })
      expect(rerun.enrolled).toBe(0)
      expect(rerun.skipped).toBe(2)

      const promisedStored = v.parse(staticEntitlementsSchema, (await repo.get(promisedId))!.values)
      const trialStored = v.parse(staticEntitlementsSchema, (await repo.get(trialId))!.values)

      const day89 = now.getTime() + 89 * DAY_MS
      const day90 = now.getTime() + 90 * DAY_MS
      // Promised account stays at 10 GB permanently (even after 90 days).
      expect(capacityLimit(promisedStored.storage, day89)).toBe(10 * GB)
      expect(capacityLimit(promisedStored.storage, day90)).toBe(10 * GB)
      // Trial account stays protected before day 90 and only drops to 500 MB at day 90.
      expect(capacityLimit(trialStored.storage, day89)).toBe(2 * GB)
      expect(capacityLimit(trialStored.storage, day90)).toBe(annualStorage.FREE.bytes)

      // Trial user purchases an S5 plan after migration.
      await repo.set(
        trialId,
        {
          ...trialStored,
          storage: {
            ...trialStored.storage,
            capacity: {
              ...trialStored.storage.capacity!,
              periods: [
                {
                  sku: 'S5',
                  startAt: '2026-06-15T00:00:00.000Z',
                  endAt: '2027-06-15T00:00:00.000Z'
                }
              ]
            }
          }
        },
        'billing'
      )

      // Rollback reverts batch-01 while strictly preserving the newly purchased S5 period!
      const rolled = await rollbackMigrationBatch(database, 'batch-01')
      expect(rolled.reverted).toBe(2)
      expect(rolled.preservedPaidOrders).toBe(1)

      const promisedAfter = v.parse(staticEntitlementsSchema, (await repo.get(promisedId))!.values)
      expect(promisedAfter.storage.capacity).toBeUndefined()
      expect(promisedAfter.storage.maximumBytes).toBe(10 * GB)

      const trialAfter = v.parse(staticEntitlementsSchema, (await repo.get(trialId))!.values)
      expect(trialAfter.storage.capacity?.migration).toBeUndefined()
      expect(trialAfter.storage.capacity?.periods).toHaveLength(1)
      expect(trialAfter.storage.capacity?.periods[0]?.sku).toBe('S5')
    } finally {
      await close()
    }
  })
})
