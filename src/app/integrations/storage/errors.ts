/** A write based on a revision the provider has since replaced, as when someone else saved. */
export class StorageRevisionConflictError extends Error {
  override readonly name = 'StorageRevisionConflictError'

  constructor(
    /** The provider's current revision, when it reports one. */
    readonly currentRevision: string | null
  ) {
    super('The stored document changed since this copy was opened')
  }
}

/**
 * The provider cannot be reached with what this device has now, such as a signed-out Cloud
 * account. Work waits until the person fixes it rather than counting as failed attempts.
 */
export class StorageUnavailableError extends Error {
  override readonly name = 'StorageUnavailableError'
}

/**
 * The provider holds the document in its Trash, so it takes no saves. Work waits until the person
 * restores it and tries again, rather than counting as failed attempts.
 */
export class StorageDocumentInTrashError extends Error {
  override readonly name = 'StorageDocumentInTrashError'
}

/** A temporary server outage; retry automatically without requiring new credentials. */
export class StorageConnectionError extends Error {
  override readonly name = 'StorageConnectionError'
}

export type StorageQuotaShortfall = {
  requiredBytes: number
  availableBytes: number | null
  shortfallBytes: number | null
}

/**
 * The workspace owner's storage allowance cannot take this save. Work stays safely on this device
 * and waits for the person to free space, expand capacity, or export a local copy.
 */
export class StorageQuotaExceededError extends Error {
  override readonly name = 'StorageQuotaExceededError'

  constructor(
    message = 'Storage space is full',
    readonly shortfall: StorageQuotaShortfall | null = null
  ) {
    super(message)
  }
}

/** A single file exceeds the provider's maximum file size limit. */
export class StorageFileTooLargeError extends Error {
  override readonly name = 'StorageFileTooLargeError'

  constructor(
    message = 'File exceeds the maximum upload size',
    readonly limitBytes: number | null = null,
    readonly requiredBytes: number | null = null
  ) {
    super(message)
  }
}

/**
 * This account no longer has permission to write to the document (for example, removed from the
 * workspace or downgraded to viewer). Sync stops without auto-uploading elsewhere.
 */
export class StorageAccessRevokedError extends Error {
  override readonly name = 'StorageAccessRevokedError'
}
