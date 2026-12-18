import { expect, test } from 'bun:test'

import { createCloudTestDatabase } from '#cloud-tests/helpers/database'
import { createMemoryObjectStore } from '#cloud-tests/helpers/objects'
import {
  CLOUD_FEATURE_KEYS,
  createDefaultCloudPolicy,
  EntitlementOpenFeatureProvider,
  StaticEntitlementSource
} from '#cloud/server'
import { createDocumentService } from '#cloud/server/documents'
import { createWorkspaceService } from '#cloud/server/workspaces'

test('purging below storage limit advances collaboration epoch and notifies open rooms across owner workspaces', async () => {
  const { database, close } = await createCloudTestDatabase()
  const objects = createMemoryObjectStore()
  try {
    const ownerId = crypto.randomUUID()
    const now = new Date()
    await database
      .insertInto('user')
      .values({
        id: ownerId,
        email: 'owner@example.com',
        name: 'Owner',
        emailVerified: true,
        createdAt: now,
        updatedAt: now
      })
      .execute()
    const workspaces = createWorkspaceService(database)
    const ws1 = await workspaces.create(ownerId, { name: 'Studio A', slug: 'studio-a' })
    const ws2 = await workspaces.create(ownerId, { name: 'Studio B', slug: 'studio-b' })

    const notified: string[] = []
    const policy = createDefaultCloudPolicy(
      new EntitlementOpenFeatureProvider(
        new StaticEntitlementSource({
          [CLOUD_FEATURE_KEYS.maximumStorageBytes]: 100
        })
      )
    )
    const documents = createDocumentService(database, objects.store, {
      policy,
      deploymentMode: 'official',
      onDocumentAccessChanged: (documentId) => notified.push(documentId)
    })

    const doc1 = await documents.create(ownerId, ws1.id, { name: 'Heavy File', kind: 'design' })
    const doc2 = await documents.create(ownerId, ws2.id, { name: 'Second File', kind: 'design' })

    // Simulate usage at limit (100 / 100 bytes) in ws1.
    await database
      .insertInto('workspaceStorageUsage')
      .values({ workspaceId: ws1.id, committedBytes: 100 })
      .onConflict((oc) => oc.column('workspaceId').doUpdateSet({ committedBytes: 100 }))
      .execute()
    const objId = crypto.randomUUID()
    await database
      .insertInto('storageObject')
      .values({
        id: objId,
        objectKey: `test/${objId}.fig`,
        checksum: 'abc',
        byteSize: 100,
        contentType: 'application/octet-stream'
      })
      .execute()
    const revId = crypto.randomUUID()
    await database
      .insertInto('documentRevision')
      .values({
        id: revId,
        documentId: doc1.id,
        parentRevisionId: null,
        storageObjectId: objId,
        createdBy: ownerId
      })
      .execute()
    await database
      .updateTable('document')
      .set({ currentRevisionId: revId })
      .where('id', '=', doc1.id)
      .execute()

    const beforeEpochs = await database
      .selectFrom('document')
      .select(['id', 'collaborationEpoch'])
      .where('id', 'in', [doc1.id, doc2.id])
      .execute()
    const beforeMap = new Map(beforeEpochs.map((row) => [row.id, row.collaborationEpoch]))

    // Moving to trash does not free space and does not broadcast.
    await documents.remove(ownerId, doc1.id)
    expect(notified).toEqual([])

    // Purging drops usage from 100 -> 0 (below limit), advancing epochs & notifying both workspaces.
    await documents.trash.purge(ownerId, doc1.id)
    expect(new Set(notified)).toEqual(new Set([doc1.id, doc2.id]))

    const afterEpochs = await database
      .selectFrom('document')
      .select(['id', 'collaborationEpoch'])
      .where('id', 'in', [doc1.id, doc2.id])
      .execute()
    for (const row of afterEpochs) {
      expect(row.collaborationEpoch).toBe((beforeMap.get(row.id) ?? 0) + 1)
    }
  } finally {
    await close()
  }
})
