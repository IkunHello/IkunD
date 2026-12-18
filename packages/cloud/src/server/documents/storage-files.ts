import { workspaceRoleCan } from '#cloud/server/auth/access-control'
import { documentObjectsForPage } from '#cloud/server/cleanup/documents'
import type { CloudDatabase } from '#cloud/server/db'
import type { Kysely } from 'kysely'

import { resolveDocumentAccess, trashedDocumentAllows } from './access'
import { DocumentNotFoundError } from './errors'
import { workspaceRole } from './repository'
import { fingerprint, resourcePage, type Resource } from './storage-resources'

type Filter = {
  resource?: Resource
  trash: boolean
  sort: 'size' | 'updated'
  cursor?: string
  search?: string
  preview?: string[]
}

export async function storageFiles(
  db: Kysely<CloudDatabase>,
  userId: string,
  workspaceId: string,
  input: Filter,
  cutoff: Date
) {
  if (input.resource) return resourcePage(db, userId, workspaceId, input)
  const role = await workspaceRole(db, userId, workspaceId)
  if (!role) throw new DocumentNotFoundError()
  const empty = { items: [], next: null, imageBytes: 0 }
  if (input.trash && !workspaceRoleCan(role, { document: ['delete'] })) return empty
  let eligible = db
    .selectFrom('document')
    .select(['id', 'createdBy', 'name', 'updatedAt', 'deletedAt', 'currentRevisionId'])
    .where('workspaceId', '=', workspaceId)
    .where('disabledAt', 'is', null)
    .where('cleanupClaimId', 'is', null)
    .where('purgedAt', 'is', null)
  eligible = input.trash
    ? eligible.where('deletedAt', '>', cutoff)
    : eligible.where('deletedAt', 'is', null)
  if (input.preview) eligible = eligible.where('id', 'in', input.preview)
  else if (input.search)
    eligible = eligible.where('name', 'ilike', '%' + input.search.replace(/[\\%_]/g, '\\$&') + '%')
  const ids = eligible.clearSelect().select('id')
  const refs = db
    .selectFrom('documentRevision')
    .select(['documentId', 'storageObjectId as oid'])
    .where('documentId', 'in', ids)
    .union(
      db
        .selectFrom('documentVersion')
        .select(['documentId', 'libraryObjectId as oid'])
        .where('documentId', 'in', ids)
        .where('libraryObjectId', 'is not', null)
        .$narrowType<{ oid: string }>()
    )
  const totals = db
    .selectFrom(refs.as('refs'))
    .innerJoin('storageObject', 'storageObject.id', 'refs.oid')
    .select(['refs.documentId', (eb) => eb.fn.sum('storageObject.byteSize').as('bytes')])
    .groupBy('refs.documentId')
  const ranked = db
    .selectFrom(eligible.as('d'))
    .leftJoin(totals.as('t'), 't.documentId', 'd.id')
    .leftJoin('documentRevision as active', 'active.id', 'd.currentRevisionId')
    .leftJoin('storageObject as snapshot', 'snapshot.id', 'active.storageObjectId')
    .select('snapshot.byteSize as currentBytes')
    .selectAll('d')
    .select((eb) => eb.fn.coalesce('t.bytes', eb.val(0)).as('bytes'))
  const key = input.sort === 'size' ? 'bytes' : 'updatedAt'
  let query = db
    .selectFrom(ranked.as('ranked'))
    .selectAll()
    .orderBy(key, 'desc')
    .orderBy('id', 'asc')
  if (input.cursor && !input.preview) {
    const [value, id] = input.cursor.split('|')
    if (!value || !id || !Number.isSafeInteger(Number(value))) throw new DocumentNotFoundError()
    const boundary = key === 'bytes' ? Number(value) : new Date(Number(value))
    query = query.where((eb) =>
      eb.or([eb(key, '<', boundary), eb.and([eb(key, '=', boundary), eb('id', '>', id)])])
    )
  }
  const rows = await query.limit(31).execute()
  const page = rows.slice(0, 30)
  const groups = new Map<string, { id: string; byteSize: number }[]>()
  for (const object of await documentObjectsForPage(
    db,
    page.map((row) => row.id)
  )) {
    const group = groups.get(object.documentId) ?? []
    group.push(object)
    groups.set(object.documentId, group)
  }
  const editable = workspaceRoleCan(role, { document: ['delete', 'edit'] })
  const admin = workspaceRoleCan(role, { document: ['purge'] })
  const items = await Promise.all(
    page.map(async (row) => {
      let canClean = editable && (!input.trash || admin || row.createdBy === userId)
      if (input.preview && canClean) {
        const access = input.trash ? null : await resolveDocumentAccess(db, userId, row.id)
        canClean = input.trash
          ? await trashedDocumentAllows(db, userId, row.id, 'purge')
          : !!access?.canDelete && access.permission === 'edit'
      }
      const objects = groups.get(row.id) ?? []
      const releasable = objects.reduce((sum, item) => sum + item.byteSize, 0)
      const updated = new Date(row.updatedAt).toISOString()
      const token =
        input.preview && canClean
          ? await fingerprint([
              userId,
              workspaceId,
              row.id,
              input.trash,
              row.name,
              updated,
              row.deletedAt,
              row.currentRevisionId,
              String(row.bytes),
              objects.map((o) => o.id).sort()
            ])
          : ''
      return {
        id: row.id,
        name: row.name,
        updated,
        bytes: Number(row.bytes),
        currentBytes: Number(row.currentBytes ?? 0),
        releasable,
        canClean,
        token
      }
    })
  )
  const last = page.at(-1)
  const next =
    last && rows.length > 30
      ? String(key === 'bytes' ? last.bytes : new Date(last.updatedAt).getTime()) + '|' + last.id
      : null
  const images = input.preview
    ? null
    : await db
        .selectFrom('workspaceImage')
        .innerJoin('storageObject', 'storageObject.id', 'workspaceImage.storageObjectId')
        .where('workspaceImage.workspaceId', '=', workspaceId)
        .select((eb) => eb.fn.sum('storageObject.byteSize').as('bytes'))
        .executeTakeFirst()
  return {
    items,
    next,
    canManageResources: role === 'admin',
    imageBytes: Number(images?.bytes ?? 0)
  }
}
