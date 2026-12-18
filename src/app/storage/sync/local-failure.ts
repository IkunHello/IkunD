import { shallowRef } from 'vue'

/**
 * Open editor stores whose latest local persistence failed (for example, IndexedDB unavailable or
 * browser storage full). Kept in a leaf module so document IO, close protection, and Cloud UI can
 * share it without circular imports.
 */
export const localPersistenceFailedStores = shallowRef<ReadonlySet<object>>(new Set())

export function markLocalPersistenceFailed(store: object, failed: boolean): void {
  const current = localPersistenceFailedStores.value
  if (current.has(store) === failed) return
  const next = new Set(current)
  if (failed) next.add(store)
  else next.delete(store)
  localPersistenceFailedStores.value = next
}

export function hasLocalPersistenceFailed(store: object): boolean {
  return localPersistenceFailedStores.value.has(store)
}

export function hasAnyLocalPersistenceFailure(): boolean {
  return localPersistenceFailedStores.value.size > 0
}
