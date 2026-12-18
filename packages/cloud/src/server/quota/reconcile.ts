import type { CloudDatabase } from '#cloud/server/db'
import { sumBy } from 'es-toolkit'
import type { Kysely } from 'kysely'

export type StorageReconciliation = {
  workspaceId: string
  recordedBytes: number
  calculatedBytes: number
  corrected: boolean
}

export function createStorageReconciliationService(database: Kysely<CloudDatabase>) {
  return {
    /** Shadow metering only. Compare the counter with distinct live objects per owner. */
    async auditOwners() {
      const revisions = database
        .selectFrom('documentRevision')
        .innerJoin('document', 'document.id', 'documentRevision.documentId')
        .where('document.purgedAt', 'is', null)
        .select(['document.workspaceId', 'documentRevision.storageObjectId as objectId'])
      const references = revisions
        .union(
          database
            .selectFrom('documentVersion')
            .innerJoin('document', 'document.id', 'documentVersion.documentId')
            .where('document.purgedAt', 'is', null)
            .where('documentVersion.libraryObjectId', 'is not', null)
            .select(['document.workspaceId', 'documentVersion.libraryObjectId as objectId'])
            .$narrowType<{ objectId: string }>()
        )
        .union(
          database
            .selectFrom('workspaceImage')
            .select(['workspaceId', 'storageObjectId as objectId'])
        )
      const unique = database
        .selectFrom(references.as('refs'))
        .innerJoin('workspace', 'workspace.id', 'refs.workspaceId')
        .select(['workspace.ownerId', 'refs.objectId'])
        .distinct()
      const calculated = database
        .selectFrom(unique.as('objects'))
        .innerJoin('storageObject', 'storageObject.id', 'objects.objectId')
        .select(['objects.ownerId', (eb) => eb.fn.sum('storageObject.byteSize').as('bytes')])
        .groupBy('objects.ownerId')
      const recorded = database
        .selectFrom('workspace')
        .leftJoin('workspaceStorageUsage', 'workspaceStorageUsage.workspaceId', 'workspace.id')
        .select(['workspace.ownerId', (eb) => eb.fn.sum('committedBytes').as('bytes')])
        .groupBy('workspace.ownerId')
      const rows = await database
        .selectFrom(recorded.as('recorded'))
        .leftJoin(calculated.as('calculated'), 'calculated.ownerId', 'recorded.ownerId')
        .select([
          'recorded.ownerId',
          'recorded.bytes as recordedBytes',
          'calculated.bytes as calculatedBytes'
        ])
        .orderBy('recorded.ownerId')
        .execute()
      return rows.map((row) => ({
        ownerId: row.ownerId,
        recordedBytes: String(row.recordedBytes ?? 0),
        calculatedBytes: String(row.calculatedBytes ?? 0)
      }))
    },

    async reconcile(options: { dryRun: boolean }): Promise<StorageReconciliation[]> {
      const workspaces = await database.selectFrom('workspace').select('id').execute()
      const results: StorageReconciliation[] = []
      for (const workspace of workspaces) {
        const [recorded, objects] = await Promise.all([
          database
            .selectFrom('workspaceStorageUsage')
            .select('committedBytes')
            .where('workspaceId', '=', workspace.id)
            .executeTakeFirst(),
          database
            .selectFrom('storageObject')
            .innerJoin('documentRevision', 'documentRevision.storageObjectId', 'storageObject.id')
            .innerJoin('document', 'document.id', 'documentRevision.documentId')
            .select(['storageObject.id', 'storageObject.byteSize'])
            .distinct()
            .where('document.workspaceId', '=', workspace.id)
            // A document deleted forever came off the usage then, though its files wait out a grace.
            .where('document.purgedAt', 'is', null)
            .union((union) =>
              union
                .selectFrom('storageObject')
                .innerJoin('documentVersion', 'documentVersion.libraryObjectId', 'storageObject.id')
                .innerJoin('document', 'document.id', 'documentVersion.documentId')
                .select(['storageObject.id', 'storageObject.byteSize'])
                .where('document.workspaceId', '=', workspace.id)
                .where('document.purgedAt', 'is', null)
            )
            // Images are the workspace's once, whichever revisions use them.
            .union((union) =>
              union
                .selectFrom('storageObject')
                .innerJoin('workspaceImage', 'workspaceImage.storageObjectId', 'storageObject.id')
                .select(['storageObject.id', 'storageObject.byteSize'])
                .where('workspaceImage.workspaceId', '=', workspace.id)
            )
            .execute()
        ])
        const recordedBytes = Number(recorded?.committedBytes ?? 0)
        const calculatedBytes = sumBy(objects, (object) => Number(object.byteSize))
        const corrected = recordedBytes !== calculatedBytes
        if (corrected && !options.dryRun) {
          await database
            .insertInto('workspaceStorageUsage')
            .values({ workspaceId: workspace.id, committedBytes: calculatedBytes })
            .onConflict((conflict) =>
              conflict.column('workspaceId').doUpdateSet({
                committedBytes: calculatedBytes,
                updatedAt: new Date()
              })
            )
            .execute()
        }
        results.push({ workspaceId: workspace.id, recordedBytes, calculatedBytes, corrected })
      }
      return results
    }
  }
}
