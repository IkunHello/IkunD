import { describe, expect, test } from 'bun:test'

import { createCloudTestDatabase } from '#cloud-tests/helpers/database'
import {
  CLOUD_FEATURE_KEYS,
  createAccountEntitlementRepository,
  createDefaultCloudPolicy,
  DatabaseEntitlementSource,
  createEntitlementService,
  EntitlementOpenFeatureProvider,
  StaticEntitlementSource
} from '#cloud/server'
import { capacityLimit } from '#cloud/server/policy/capacity'

test('annual grants replace the free capacity only during their term', () => {
  const startAt = '2026-01-01T00:00:00.000Z'
  const endAt = '2027-01-01T00:00:00.000Z'
  const capacity = { periods: [{ sku: 'S5' as const, startAt, endAt }] }
  expect(capacityLimit({ capacity }, Date.parse(startAt))).toBe(5 * 1024 ** 3)
  expect(capacityLimit({ capacity }, Date.parse(endAt))).toBe(524288000)
  expect(
    capacityLimit(
      { capacity: { ...capacity, protection: { bytes: 10 * 1024 ** 3, until: null } } },
      Date.parse(startAt)
    )
  ).toBe(10 * 1024 ** 3)
})

test('only enrolled official accounts use the free capacity', async () => {
  const runtime = await createCloudTestDatabase()
  try {
    const key = CLOUD_FEATURE_KEYS.maximumStorageBytes
    const defaults = { [key]: 10 * 1024 ** 3 }
    const account = { type: 'user' as const, id: 'owner' }
    const official = new DatabaseEntitlementSource(runtime.database, defaults, true)
    expect(await official.number(account, key)).toBe(defaults[key])
    await createAccountEntitlementRepository(runtime.database).set(
      'owner',
      { storage: { capacity: { periods: [] } } },
      'pilot'
    )
    expect(await official.number(account, key)).toBe(524288000)
    const local = new DatabaseEntitlementSource(runtime.database, defaults)
    expect(await local.number(account, key)).toBe(defaults[key])
  } finally {
    await runtime.close()
  }
})

async function workspaceLimits(participants: number, technicalMaximumParticipants: number) {
  const runtime = await createCloudTestDatabase()
  try {
    const workspaceId = crypto.randomUUID()
    await runtime.database
      .insertInto('workspace')
      .values({
        id: workspaceId,
        name: 'W',
        slug: `w-${workspaceId}`,
        createdBy: 'owner',
        ownerId: 'owner'
      })
      .execute()
    await runtime.database
      .insertInto('workspaceMember')
      .values({ workspaceId, userId: 'owner', role: 'admin' })
      .execute()
    const policy = createDefaultCloudPolicy(
      new EntitlementOpenFeatureProvider(
        new StaticEntitlementSource({ [CLOUD_FEATURE_KEYS.maximumParticipants]: participants })
      )
    )
    const service = createEntitlementService(
      runtime.database,
      policy,
      1_000_000,
      technicalMaximumParticipants
    )
    return (await service.workspace('owner', workspaceId)).limits
  } finally {
    await runtime.close()
  }
}

describe('workspace entitlements', () => {
  test('never report more participants than a room accepts', async () => {
    expect((await workspaceLimits(5000, 1000)).maximumParticipants).toBe(1000)
    expect((await workspaceLimits(10, 1000)).maximumParticipants).toBe(10)
  })

  test('keep pooled usage private while enforcing owner limits', async () => {
    const runtime = await createCloudTestDatabase()
    try {
      const [first, second] = [crypto.randomUUID(), crypto.randomUUID()]
      await runtime.database
        .insertInto('workspace')
        .values(
          [first, second].map((id) => ({
            id,
            name: 'W',
            slug: `w-${id}`,
            createdBy: 'owner',
            ownerId: 'owner'
          }))
        )
        .execute()
      await runtime.database
        .insertInto('workspaceMember')
        .values([
          { workspaceId: first, userId: 'owner', role: 'admin' },
          { workspaceId: second, userId: 'owner', role: 'admin' },
          { workspaceId: second, userId: 'member', role: 'editor' }
        ])
        .execute()
      await runtime.database
        .insertInto('workspaceStorageUsage')
        .values({ workspaceId: first, committedBytes: 40 })
        .execute()
      await createAccountEntitlementRepository(runtime.database).set(
        'owner',
        { storage: { maximumBytes: 100 } },
        'billing'
      )
      const service = createEntitlementService(
        runtime.database,
        createDefaultCloudPolicy(
          new EntitlementOpenFeatureProvider(new DatabaseEntitlementSource(runtime.database))
        ),
        1_000_000
      )
      expect(await service.storageWorkspaces('member')).toEqual([])
      expect(
        (await service.storageWorkspaces('owner')).map((w) => [
          w.id,
          w.committedBytes,
          w.reservedBytes
        ])
      ).toEqual([
        [first, 40, 0],
        [second, 0, 0]
      ])
      const entitlements = await service.workspace('member', second)
      expect(entitlements.limits.maximumStorageBytes).toBeNull()
      expect(entitlements.usage).toEqual({
        scope: 'workspace',
        storageFull: false,
        committedStorageBytes: 0,
        reservedStorageBytes: 0
      })
      expect((await service.workspace('owner', second)).usage.committedStorageBytes).toBe(40)
    } finally {
      await runtime.close()
    }
  })

  test('give an account its own plan, with the storage of every workspace it owns', async () => {
    const runtime = await createCloudTestDatabase()
    try {
      const [first, second, theirs] = [
        crypto.randomUUID(),
        crypto.randomUUID(),
        crypto.randomUUID()
      ]
      await runtime.database
        .insertInto('workspace')
        .values(
          [
            { id: first, ownerId: 'owner' },
            { id: second, ownerId: 'owner' },
            { id: theirs, ownerId: 'someone-else' }
          ].map(({ id, ownerId }) => ({
            id,
            name: 'W',
            slug: `w-${id}`,
            createdBy: ownerId,
            ownerId
          }))
        )
        .execute()
      await runtime.database
        .insertInto('workspaceStorageUsage')
        .values([
          { workspaceId: first, committedBytes: 40 },
          { workspaceId: second, committedBytes: 2 },
          { workspaceId: theirs, committedBytes: 500 }
        ])
        .execute()
      await createAccountEntitlementRepository(runtime.database).set(
        'owner',
        { storage: { maximumBytes: 100 } },
        'billing'
      )
      const service = createEntitlementService(
        runtime.database,
        createDefaultCloudPolicy(
          new EntitlementOpenFeatureProvider(new DatabaseEntitlementSource(runtime.database))
        ),
        1_000_000
      )
      const entitlements = await service.account('owner')
      expect(entitlements.limits.maximumStorageBytes).toBe(100)
      expect(entitlements.usage).toEqual({ committedStorageBytes: 42, reservedStorageBytes: 0 })
      // An account without workspaces has its deployment's defaults and holds nothing.
      expect((await service.account('newcomer')).usage).toEqual({
        committedStorageBytes: 0,
        reservedStorageBytes: 0
      })
    } finally {
      await runtime.close()
    }
  })
})
