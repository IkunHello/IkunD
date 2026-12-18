import { expect, test } from 'bun:test'

import { contractClient } from '#cloud-tests/helpers/contract'
import { trashApp } from '#cloud-tests/helpers/trash'

test('preview binds the actor, current references and cleanup action', async () => {
  const c = await trashApp({ roles: { bob: 'viewer' } })
  try {
    const api = contractClient(c.app).documents
    const params = { workspaceId: c.workspaceId }
    const id = await c.create('Prototype')
    await c.withRevision(id, 'first')
    const list = (trash = false) =>
      api.storageFiles({ params, body: { sort: 'size', trash, preview: [id] } })
    const clean = (token: string, trash = false) =>
      api.storageClean({ params, body: { id, token, trash } })
    const breakdown = () => contractClient(c.app).workspaces.storageWorkspaces()
    expect((await breakdown()).workspaces).toContainEqual({
      id: c.workspaceId,
      name: 'Studio',
      committedBytes: 128,
      reservedBytes: 0
    })
    const first = (await list()).items[0]!
    expect(first.bytes).toBe(await c.usage())
    expect(first.releasable).toBe(first.bytes)
    c.as('bob')
    expect((await breakdown()).workspaces.some((row) => row.id === c.workspaceId)).toBe(false)
    expect((await list()).items[0]?.canClean).toBe(false)
    await expect(clean(first.token)).rejects.toThrow()
    c.as('alice')
    await c.withRevision(id, 'second')
    await expect(clean(first.token)).rejects.toThrow()
    const fresh = (await list()).items[0]!
    expect(fresh.bytes).toBeGreaterThan(first.bytes)
    expect(fresh.currentBytes).toBe(128)
    expect(fresh.bytes).toBe(256)
    await clean(fresh.token)
    expect(await c.usage()).toBe(fresh.bytes)
    await expect(clean(fresh.token, true)).rejects.toThrow()
    const purging = (await list(true)).items[0]!
    await clean(purging.token, true)
    expect(await c.usage()).toBe(0)
    expect(
      (await breakdown()).workspaces.find((row) => row.id === c.workspaceId)?.committedBytes
    ).toBe(0)
    await expect(clean(purging.token, true)).rejects.toThrow()
  } finally {
    await c.runtime.close()
  }
})

test('file listing filters, paginates equal sizes and excludes trash', async () => {
  const c = await trashApp()
  try {
    const api = contractClient(c.app).documents
    const params = { workspaceId: c.workspaceId }
    for (let i = 0; i < 31; i++) await c.create('Page ' + i)
    await c.remove(await c.create('Gone'))
    const body = { trash: false, sort: 'size' as const }
    const page = await api.storageFiles({ params, body })
    expect(page.items).toHaveLength(30)
    const last = await api.storageFiles({ params, body: { ...body, cursor: page.next! } })
    expect(last.items).toHaveLength(1)
    expect(new Set([...page.items, ...last.items].map((i) => i.id)).size).toBe(31)
    expect(
      (await api.storageFiles({ params, body: { ...body, search: 'Page 30', sort: 'updated' } }))
        .items
    ).toHaveLength(1)
  } finally {
    await c.runtime.close()
  }
})

test('shared revisions are visible in size but excluded from immediate release', async () => {
  const c = await trashApp()
  try {
    const api = contractClient(c.app).documents
    const params = { workspaceId: c.workspaceId }
    const id = await c.create('Original')
    const copy = await c.create('Copy')
    await c.withRevision(id)
    const db = c.runtime.database
    const original = await db
      .selectFrom('documentRevision')
      .select(['storageObjectId', 'createdBy'])
      .where('documentId', '=', id)
      .executeTakeFirstOrThrow()
    await db
      .insertInto('documentRevision')
      .values({ ...original, id: crypto.randomUUID(), documentId: copy })
      .execute()
    const preview = await api.storageFiles({
      params,
      body: { sort: 'size', trash: false, preview: [id, copy] }
    })
    expect(preview.items.map((row) => [row.bytes, row.releasable])).toEqual([
      [128, 0],
      [128, 0]
    ])
    c.as('carol')
    await expect(
      api.storageFiles({ params, body: { sort: 'size', trash: false } })
    ).rejects.toThrow()
  } finally {
    await c.runtime.close()
  }
})

test('only old unversioned saves can be compacted and a new checkpoint cancels a preview', async () => {
  const c = await trashApp({ roles: { bob: 'editor' } })
  try {
    const api = contractClient(c.app).documents
    const db = c.runtime.database
    const params = { workspaceId: c.workspaceId }
    const id = await c.create('Canvas')
    for (const file of ['old', 'protected', 'current']) await c.withRevision(id, file)
    await db
      .updateTable('documentRevision')
      .set({ createdAt: new Date(Date.now() - 48 * 3600_000) })
      .where('documentId', '=', id)
      .execute()
    const body = { resource: 'revision' as const, sort: 'size' as const, trash: false }
    const list = await api.storageFiles({ params, body })
    expect(list.items.length).toBe(2)
    const [first, second] = (
      await api.storageFiles({ params, body: { ...body, preview: list.items.map((r) => r.id) } })
    ).items
    if (!first || !second) throw Error()
    const clean = (row: typeof first) =>
      api.storageClean({
        params,
        body: { id: row.id, trash: false, resource: 'revision', token: row.token }
      })
    c.as('bob')
    await expect(clean(first)).rejects.toThrow()
    c.as('alice')
    const revision = await db
      .selectFrom('documentRevision')
      .selectAll()
      .where('id', '=', second.id)
      .executeTakeFirstOrThrow()
    await db
      .insertInto('documentVersion')
      .values({
        id: crypto.randomUUID(),
        documentId: id,
        revisionId: revision.id,
        kind: 'named',
        name: 'keep',
        createdBy: revision.createdBy
      })
      .execute()
    await expect(clean(second)).rejects.toThrow()
    await clean(first)
    expect(await c.usage()).toBe(256)
    expect((await api.storageFiles({ params, body })).items).toEqual([])
    await expect(clean(first)).rejects.toThrow()
  } finally {
    await c.runtime.close()
  }
})

test('unused images require a quiet day and touching an image invalidates cleanup', async () => {
  const c = await trashApp()
  try {
    const db = c.runtime.database
    const api = contractClient(c.app).documents
    const workspaceId = c.workspaceId
    const params = { workspaceId }
    const id = crypto.randomUUID()
    const checksum = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
    const old = new Date(Date.now() - 48 * 3600_000)
    await db
      .insertInto('storageObject')
      .values({ id, objectKey: 'orphan', checksum, byteSize: 256, contentType: 'image/png' })
      .execute()
    await db
      .insertInto('workspaceImage')
      .values({ workspaceId, storageObjectId: id, checksum, touchedAt: new Date() })
      .execute()
    await db
      .insertInto('workspaceStorageUsage')
      .values({ workspaceId, committedBytes: 256 })
      .execute()
    const body = { trash: false, resource: 'image' as const, sort: 'size' as const, preview: [id] }
    const list = () => api.storageFiles({ params, body })
    expect((await list()).items).toEqual([])
    const touch = (touchedAt: Date) =>
      db
        .updateTable('workspaceImage')
        .set({ touchedAt })
        .where('workspaceId', '=', workspaceId)
        .execute()
    await touch(old)
    const item = (await list()).items[0]
    if (!item) throw Error()
    const clean = () =>
      api.storageClean({ params, body: { resource: 'image', id, trash: false, token: item.token } })
    await touch(new Date())
    await expect(clean()).rejects.toThrow()
    expect(await c.usage()).toBe(256)
    await touch(old)
    const documentId = await c.create('Cover')
    await c.withRevision(documentId)
    await db
      .updateTable('documentRevision')
      .set({ coverChecksum: checksum })
      .where('documentId', '=', documentId)
      .execute()
    expect((await list()).items).toEqual([])
    await expect(clean()).rejects.toThrow()
    expect(await c.usage()).toBe(384)
    await db
      .updateTable('documentRevision')
      .set({ coverChecksum: null })
      .where('documentId', '=', documentId)
      .execute()
    await clean()
    expect(await c.usage()).toBe(128)
    await expect(clean()).rejects.toThrow()
  } finally {
    await c.runtime.close()
  }
})
