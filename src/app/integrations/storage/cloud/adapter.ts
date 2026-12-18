import {
  CloudAPIError,
  prepareCloudDocument,
  saveCloudDocument,
  type CloudAPIClient,
  downloadCloudDocument,
  readCloudRevisionRange
} from '@open-pencil/cloud/client'
import { CLOUD_DOCUMENT_NAME_MAX_LENGTH } from '@open-pencil/cloud/contract'
import { extractFigThumbnailFromReader, figArchiveKind } from '@open-pencil/fig'
import { errorMessage } from '@open-pencil/std/errors'

import { cloudServerHost } from '@/app/cloud/servers/address'
import { findCloudServer } from '@/app/cloud/servers/store'
import { cloudAPIClient, recheckedCloudConnection } from '@/app/cloud/sessions/connection'

import {
  StorageAccessRevokedError,
  StorageConnectionError,
  StorageDocumentInTrashError,
  StorageFileTooLargeError,
  StorageQuotaExceededError,
  StorageRevisionConflictError,
  StorageUnavailableError,
  type StorageQuotaShortfall
} from '../errors'
import { storageFetch } from '../s3/fetch'
import type { StorageAdapter, StorageProviderRuntime } from '../types'

function revisionConflict(error: unknown): boolean {
  return error instanceof CloudAPIError && error.code === 'revision_conflict'
}

function quotaExceeded(error: unknown): boolean {
  return error instanceof CloudAPIError && error.code === 'storage_quota_exceeded'
}

function accessRevoked(error: unknown): boolean {
  return (
    error instanceof CloudAPIError &&
    (error.code === 'forbidden' || error.code === 'not_found' || error.status === 403)
  )
}

function fileTooLarge(error: unknown): boolean {
  return error instanceof CloudAPIError && error.status === 413
}

async function resolveQuotaShortfall(
  cloud: CloudAPIClient,
  workspaceId: string,
  requiredBytes: number
): Promise<StorageQuotaShortfall> {
  const entitlements = await cloud.getWorkspaceEntitlements(workspaceId).catch(() => null)
  if (!entitlements || entitlements.limits.maximumStorageBytes === null) {
    return { requiredBytes, availableBytes: null, shortfallBytes: null }
  }
  const used = entitlements.usage.committedStorageBytes + entitlements.usage.reservedStorageBytes
  const availableBytes = Math.max(0, entitlements.limits.maximumStorageBytes - used)
  const shortfallBytes = Math.max(0, requiredBytes - availableBytes)
  return { requiredBytes, availableBytes, shortfallBytes }
}

/**
 * The name as Cloud accepts it: trimmed and cut to its limit, so a long name never fails every save.
 * The cut never splits a character in two.
 */
function cloudDocumentName(name: string): string {
  const trimmed = name.trim()
  const cut =
    trimmed.length > CLOUD_DOCUMENT_NAME_MAX_LENGTH
      ? trimmed
          .slice(0, CLOUD_DOCUMENT_NAME_MAX_LENGTH)
          .replace(/[\uD800-\uDBFF]$/, '')
          .trimEnd()
      : trimmed
  return cut || 'Untitled'
}

export type CloudStorageDependencies = {
  /** The signed-in API client for a server, or a `StorageUnavailableError`. */
  client(serverId: string): Promise<CloudAPIClient>
  /** Object-store transfers carry no Cloud session, so desktop can send them natively. */
  objectFetch(input: string, init: RequestInit): Promise<Response>
}

/** The API client of a signed-in server, asking it once more before giving up. */
async function signedInClient(serverId: string): Promise<CloudAPIClient> {
  const server = findCloudServer(serverId)
  if (!server) throw new StorageUnavailableError('This Cloud server was removed from the app')
  const connection = await recheckedCloudConnection(server)
  if (connection.state === 'unreachable') {
    throw new StorageConnectionError(
      'Cloud is temporarily unreachable; this device keeps the pending save'
    )
  }
  if (connection.state !== 'signed-in' || !connection.discovery) {
    throw new StorageUnavailableError(`Sign in to ${cloudServerHost(server.url)} to sync`)
  }
  return cloudAPIClient(server, connection.discovery)
}

const defaults: CloudStorageDependencies = {
  client: signedInClient,
  objectFetch: (input, init) => storageFetch(input, init)
}

/**
 * Documents in one workspace of a Cloud server: the storage profile is the server and the
 * container is the workspace. Every write names the revision it was edited from, and the server
 * refuses it when someone saved since.
 */
export function createCloudStorageAdapter(
  runtime: StorageProviderRuntime,
  dependencies: CloudStorageDependencies = defaults
): StorageAdapter {
  const names = new Map<string, { local: string; remote: string }>()
  const serverId = runtime.profileId
  const client = () => dependencies.client(serverId)

  function workspaceId(): string {
    if (!runtime.containerId) throw new Error('A Cloud storage location names its workspace')
    return runtime.containerId
  }

  async function listed(id: string) {
    const documents = await (await client()).listDocuments(workspaceId())
    return documents.find((document) => document.id === id) ?? null
  }

  return {
    async testConnection() {
      try {
        const workspaces = await (await client()).listWorkspaces()
        const found = workspaces.workspaces.some((workspace) => workspace.id === workspaceId())
        return found
          ? { ok: true, message: 'Connected to IkunD.' }
          : { ok: false, message: 'This workspace is no longer available.' }
      } catch (error) {
        return { ok: false, message: errorMessage(error) }
      }
    },

    async listDocuments() {
      const documents = await (await client()).listDocuments(workspaceId())
      return documents.map((document) => ({
        id: document.id,
        name: document.name,
        kind: document.kind,
        updatedAt: document.updatedAt,
        metadataAuthoritative: true,
        revision: document.currentRevisionId,
        library: document.library ? { name: document.library.name } : null
      }))
    },

    async getDocument(id, onProgress, signal) {
      const download = await (await client()).getDocument(id)
      names.set(id, {
        local: download.document.name,
        remote: download.document.name
      })
      const bytes = await downloadCloudDocument(
        download,
        (input, init) => dependencies.objectFetch(input, init),
        { signal, onProgress }
      )
      return { bytes, revision: download.revisionId }
    },

    async putDocument(id, bytes, metadata, onProgress, options) {
      const cloud = await client()
      const baseRevision = options?.baseRevision ?? null
      const name = cloudDocumentName(metadata.name)
      // The file says whether it is a board, as its header does for Figma.
      const kind = figArchiveKind(bytes) ?? 'design'
      // Without a revision this is the first save; the document may not exist on the server yet.
      if (!baseRevision && !(await listed(id))) {
        await cloud.createDocument(workspaceId(), { id, name, kind }).catch(async (error: unknown) => {
          // Someone moved the file to Trash before its first save landed; saves wait for a restore.
          if (error instanceof CloudAPIError && error.code === 'document_in_trash') {
            throw new StorageDocumentInTrashError('This file is in Cloud Trash')
          }
          if (quotaExceeded(error)) {
            throw new StorageQuotaExceededError(
              'Cloud storage is full',
              await resolveQuotaShortfall(cloud, workspaceId(), bytes.byteLength)
            )
          }
          if (accessRevoked(error)) {
            throw new StorageAccessRevokedError('You no longer have permission to edit this file')
          }
          throw error
        })
      }
      // The workspace keeps images once; the stored file names them and uploads only those it lacks.
      const document = await prepareCloudDocument(bytes)
      let knownName =
        options?.baseName !== undefined
          ? { local: options.baseName, remote: options.baseName }
          : names.get(id)
      if (!knownName) {
        const initial = (await listed(id))?.name ?? name
        knownName = { local: initial, remote: initial }
        names.set(id, knownName)
      }
      try {
        const expectedName =
          name === knownName.local
            ? knownName.remote
            : ((await listed(id))?.name ?? knownName.remote)
        const committed = await saveCloudDocument({
          cloud,
          documentId: id,
          document,
          name: name === knownName.local ? undefined : name,
          expectedName,
          kind,
          baseRevision,
          cover: options?.cover,
          objectFetch: (input, init) => dependencies.objectFetch(input, init),
          onProgress
        })
        names.set(id, { local: name, remote: committed.name })
        return { revision: committed.currentRevisionId }
      } catch (error) {
        if (revisionConflict(error)) {
          throw new StorageRevisionConflictError((await listed(id))?.currentRevisionId ?? null)
        }
        if (error instanceof CloudAPIError && error.code === 'document_in_trash') {
          throw new StorageDocumentInTrashError('This file is in Cloud Trash')
        }
        if (quotaExceeded(error)) {
          throw new StorageQuotaExceededError(
            'Cloud storage is full',
            await resolveQuotaShortfall(cloud, workspaceId(), bytes.byteLength)
          )
        }
        if (fileTooLarge(error)) {
          const entitlements = await cloud
            .getWorkspaceEntitlements(workspaceId())
            .catch(() => null)
          throw new StorageFileTooLargeError(
            'This file exceeds the workspace file size limit',
            entitlements?.limits.maximumFileBytes ?? null,
            bytes.byteLength
          )
        }
        if (accessRevoked(error)) {
          throw new StorageAccessRevokedError('You no longer have permission to edit this file')
        }
        throw error
      }
    },

    async getThumbnail(id) {
      const download = await (await client()).getDocument(id)
      const objectFetch = (input: string, init: RequestInit) =>
        dependencies.objectFetch(input, init)
      return extractFigThumbnailFromReader({
        size: download.byteSize,
        read: (start, endExclusive) =>
          readCloudRevisionRange(download, objectFetch, start, endExclusive)
      })
    },

    async deleteDocument(id) {
      // Already gone, deleted by someone else or by a try whose answer was lost, is deleted.
      await (await client()).deleteDocument(id).catch((error: unknown) => {
        if (!(error instanceof CloudAPIError && error.code === 'not_found')) throw error
      })
    },

    async getDocumentMetadata(id) {
      const document = await listed(id)
      if (document && !names.has(id)) names.set(id, { local: document.name, remote: document.name })
      return document ? { name: document.name, updatedAt: document.updatedAt } : null
    },

    async getUsage() {
      return (await client()).getUsage(workspaceId())
    }
  }
}
