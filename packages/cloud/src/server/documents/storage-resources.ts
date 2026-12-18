import { unreferencedObject } from '#cloud/server/cleanup/objects'
import { compactable, REVISION_COMPACTION_GRACE_MS } from '#cloud/server/cleanup/revisions'
import type { CloudDatabase } from '#cloud/server/db'
import type { Kysely } from 'kysely'

import { DocumentConflictError, DocumentForbiddenError, DocumentNotFoundError } from './errors'
import { unusedWorkspaceImages, IMAGE_RELEASE_GRACE_MS } from './images'
import { workspaceRole } from './repository'

export type Resource = 'image' | 'revision'
type Filter = {
  resource?: Resource
  trash: boolean
  preview?: string[]
  search?: string
  cursor?: string
  sort: 'updated' | 'size'
}

export async function fingerprint(parts: unknown[]) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(parts))
  )
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function candidates(db: Kysely<CloudDatabase>, workspaceId: string, kind: Resource) {
  const now = Date.now()
  if (kind === 'image')
    return unusedWorkspaceImages(db, new Date(now - IMAGE_RELEASE_GRACE_MS))
      .where('workspaceImage.workspaceId', '=', workspaceId)
      .select([
        'storageObject.id as id',
        'storageObject.id as oid',
        'storageObject.contentType as label',
        'workspaceImage.touchedAt as stamp',
        'storageObject.byteSize as bytes'
      ])
  return compactable(db, new Date(now - REVISION_COMPACTION_GRACE_MS))
    .innerJoin('storageObject', 'storageObject.id', 'documentRevision.storageObjectId')
    .where('document.workspaceId', '=', workspaceId)
    .where('document.currentRevisionId', 'is not', null)
    .where('document.disabledAt', 'is', null)
    .where('document.cleanupClaimId', 'is', null)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('documentRevision as sibling')
            .select('sibling.id')
            .whereRef('sibling.storageObjectId', '=', 'storageObject.id')
            .whereRef('sibling.id', '!=', 'documentRevision.id')
        )
      )
    )
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('workspaceImage')
            .select('workspaceId')
            .whereRef('workspaceImage.storageObjectId', '=', 'storageObject.id')
        )
      )
    )
    .select([
      'documentRevision.id as id',
      'storageObject.id as oid',
      'document.name as label',
      'documentRevision.createdAt as stamp',
      'storageObject.byteSize as bytes'
    ])
}

export async function resourcePage(
  db: Kysely<CloudDatabase>,
  userId: string,
  workspaceId: string,
  input: Filter
) {
  const kind = input.resource
  if (!kind || input.trash || (await workspaceRole(db, userId, workspaceId)) !== 'admin')
    throw new DocumentForbiddenError()
  const key = input.sort === 'size' ? 'bytes' : 'stamp'
  let query = db
    .selectFrom(candidates(db, workspaceId, kind).as('candidate'))
    .selectAll()
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('documentRoomSnapshot')
            .select('documentId')
            .whereRef('snapshotObjectId', '=', 'candidate.oid')
        )
      )
    )
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('documentVersion')
            .select('id')
            .whereRef('libraryObjectId', '=', 'candidate.oid')
        )
      )
    )
  if (input.preview) query = query.where('id', 'in', input.preview)
  else {
    if (input.search)
      query = query.where('label', 'ilike', '%' + input.search.replace(/[\\%_]/g, '\\$&') + '%')
    if (input.cursor) {
      const [value, id] = input.cursor.split('|')
      if (!id || !value || !Number.isSafeInteger(Number(value))) throw new DocumentNotFoundError()
      const boundary = key === 'bytes' ? Number(value) : new Date(Number(value))
      query = query.where((eb) =>
        eb.or([eb(key, '<', boundary), eb.and([eb(key, '=', boundary), eb('id', '>', id)])])
      )
    }
  }
  const rows = await query.orderBy(key, 'desc').orderBy('id', 'asc').limit(31).execute()
  const page = rows.slice(0, 30)
  const last = page.at(-1)
  const next =
    last && rows.length > 30
      ? String(key === 'bytes' ? last.bytes : new Date(last.stamp).getTime()) + '|' + last.id
      : null
  const items = await Promise.all(
    page.map(async (row) => {
      const updated = new Date(row.stamp).toISOString()
      const bytes = Number(row.bytes)
      return {
        id: row.id,
        name: row.label + ' · ' + row.id.slice(0, 8),
        updated,
        bytes,
        releasable: bytes,
        canClean: true,
        token: input.preview
          ? await fingerprint([
              kind,
              userId,
              workspaceId,
              row.id,
              row.oid,
              row.label,
              updated,
              bytes
            ])
          : ''
      }
    })
  )
  return { items, next, imageBytes: 0, canManageResources: true }
}

export async function cleanResource(
  db: Kysely<CloudDatabase>,
  userId: string,
  workspaceId: string,
  input: { id: string; resource: Resource; trash: boolean; token: string }
) {
  await db.transaction().execute(async (tx) => {
    const member = await tx
      .selectFrom('workspaceMember')
      .select('role')
      .where('workspaceId', '=', workspaceId)
      .where('userId', '=', userId)
      .forUpdate()
      .executeTakeFirst()
    if (member?.role !== 'admin') throw new DocumentForbiddenError()
    const oid =
      input.resource === 'image'
        ? (
            await tx
              .selectFrom('workspaceImage')
              .select('storageObjectId')
              .where('workspaceId', '=', workspaceId)
              .where('storageObjectId', '=', input.id)
              .forUpdate()
              .executeTakeFirst()
          )?.storageObjectId
        : (
            await tx
              .selectFrom('documentRevision')
              .innerJoin('document', 'document.id', 'documentRevision.documentId')
              .select('documentRevision.storageObjectId')
              .where('documentRevision.id', '=', input.id)
              .where('document.workspaceId', '=', workspaceId)
              .forUpdate('document')
              .executeTakeFirst()
          )?.storageObjectId
    if (!oid) throw new DocumentNotFoundError()
    const entry = (
      await resourcePage(tx, userId, workspaceId, {
        resource: input.resource,
        trash: input.trash,
        sort: 'size',
        preview: [input.id]
      })
    ).items[0]
    if (!entry || entry.token !== input.token) throw new DocumentConflictError()
    const removed =
      input.resource === 'image'
        ? await tx
            .deleteFrom('workspaceImage')
            .where('workspaceId', '=', workspaceId)
            .where('storageObjectId', '=', oid)
            .executeTakeFirst()
        : await tx
            .deleteFrom('documentRevision')
            .where('id', '=', input.id)
            .where('storageObjectId', '=', oid)
            .executeTakeFirst()
    if (Number(removed.numDeletedRows) !== 1) throw new DocumentConflictError()
    // The object sweeper removes the physical bytes only after the transaction commits.
    const free = await tx
      .selectFrom('storageObject')
      .select('id')
      .where('id', '=', oid)
      .where(unreferencedObject)
      .executeTakeFirst()
    if (!free) throw new DocumentConflictError()
    const result = await tx
      .updateTable('workspaceStorageUsage')
      .set({
        committedBytes: (eb) => eb('committedBytes', '-', entry.bytes),
        updatedAt: new Date()
      })
      .where('workspaceId', '=', workspaceId)
      .where('committedBytes', '>=', entry.bytes)
      .executeTakeFirst()
    if (Number(result.numUpdatedRows) !== 1) throw new DocumentConflictError()
  })
}
