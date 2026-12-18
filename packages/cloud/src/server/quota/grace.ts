import { staticEntitlementsSchema, type StaticEntitlements } from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import { annualStorage, capacityLimit } from '#cloud/server/policy/capacity'
import type { Kysely } from 'kysely'
import * as v from 'valibot'

export const GRACE_DURATION_MS = 30 * 24 * 60 * 60_000
export const DEFAULT_GRACE_BUFFER_BYTES = 10 * 1024 * 1024

export type CapacityGraceStatus = 'normal' | 'grace' | 'read-only'

export type CapacityGraceState = {
  status: CapacityGraceStatus
  limitBytes: number
  usedBytes: number
  excessBytes: number
  expiredAt: string | null
  graceEndsAt: string | null
  bufferLimitBytes: number
  bufferUsedBytes: number
  bufferRemainingBytes: number
}

export type EvaluateGraceOptions = {
  /** Cumulative edit buffer allowed for existing documents during 30-day grace; 0 disables buffer. */
  bufferLimitBytes?: number
  /** Grace duration in ms; defaults to 30 days. */
  graceDurationMs?: number
}

function latestExpiryTimestamp(
  storage: StaticEntitlements['storage'],
  nowMs: number
): number | null {
  const candidates: number[] = []
  const capacity = storage.capacity
  if (!capacity) return null
  if (capacity.grace?.expiredAt) candidates.push(Date.parse(capacity.grace.expiredAt))
  for (const period of capacity.periods) {
    const end = Date.parse(period.endAt)
    if (end <= nowMs) candidates.push(end)
  }
  if (capacity.protection?.until) {
    const until = Date.parse(capacity.protection.until)
    if (until <= nowMs) candidates.push(until)
  }
  if (candidates.length === 0) return null
  return Math.max(...candidates)
}

/**
 * Evaluates whether an account is within its allowance (`normal`), within its 30-day post-expiry
 * grace window (`grace`), or past the 30-day cutoff (`read-only`).
 */
export function evaluateCapacityGraceState(
  storage: StaticEntitlements['storage'],
  usedBytes: number,
  nowMs: number,
  options: EvaluateGraceOptions = {}
): CapacityGraceState {
  const limitBytes = capacityLimit(storage, nowMs) ?? annualStorage.FREE.bytes
  const configuredBuffer = options.bufferLimitBytes ?? DEFAULT_GRACE_BUFFER_BYTES
  const graceDurationMs = options.graceDurationMs ?? GRACE_DURATION_MS

  if (usedBytes <= limitBytes) {
    return {
      status: 'normal',
      limitBytes,
      usedBytes,
      excessBytes: 0,
      expiredAt: null,
      graceEndsAt: null,
      bufferLimitBytes: configuredBuffer,
      bufferUsedBytes: 0,
      bufferRemainingBytes: configuredBuffer
    }
  }

  const expiredMs = latestExpiryTimestamp(storage, nowMs)
  const excessBytes = usedBytes - limitBytes
  if (expiredMs === null) {
    return {
      status: 'read-only',
      limitBytes,
      usedBytes,
      excessBytes,
      expiredAt: null,
      graceEndsAt: null,
      bufferLimitBytes: 0,
      bufferUsedBytes: 0,
      bufferRemainingBytes: 0
    }
  }

  const graceEndsMs = storage.capacity?.grace?.endsAt
    ? Date.parse(storage.capacity.grace.endsAt)
    : expiredMs + graceDurationMs
  const bufferLimitBytes = storage.capacity?.grace?.bufferLimitBytes ?? configuredBuffer
  const bufferUsedBytes = storage.capacity?.grace?.bufferUsedBytes ?? 0

  if (nowMs < graceEndsMs) {
    return {
      status: 'grace',
      limitBytes,
      usedBytes,
      excessBytes,
      expiredAt: new Date(expiredMs).toISOString(),
      graceEndsAt: new Date(graceEndsMs).toISOString(),
      bufferLimitBytes,
      bufferUsedBytes,
      bufferRemainingBytes: Math.max(0, bufferLimitBytes - bufferUsedBytes)
    }
  }

  return {
    status: 'read-only',
    limitBytes,
    usedBytes,
    excessBytes,
    expiredAt: new Date(expiredMs).toISOString(),
    graceEndsAt: new Date(graceEndsMs).toISOString(),
    bufferLimitBytes,
    bufferUsedBytes,
    bufferRemainingBytes: 0
  }
}

export type GraceBufferAttempt = {
  /** Only edits to documents created before expiry may consume grace buffer. */
  isExistingDocument: boolean
  /** Net positive byte increase of this save. */
  netDeltaBytes: number
  /** Current total committed bytes across the owner's workspaces. */
  usedBytes: number
  now?: Date
  bufferLimitBytes?: number
  graceDurationMs?: number
}

export type GraceBufferResult = {
  allowed: boolean
  reason?: 'new-resource-blocked' | 'buffer-exhausted' | 'grace-expired'
  state: CapacityGraceState
}

/**
 * Atomically checks and consumes the 30-day grace edit buffer for an existing document edit.
 * - Within limit (`usedBytes <= limitBytes`): allowed immediately and clears any stale grace record.
 * - During 30-day grace: blocks new documents/imports/assets; allows existing document edits up to
 *   the cumulative `bufferLimitBytes` (default 10 MB) and persists `bufferUsedBytes`.
 * - Past 30-day cutoff: denies writes (`grace-expired`).
 */
export async function consumeGraceEditBuffer(
  database: Kysely<CloudDatabase>,
  userId: string,
  input: GraceBufferAttempt
): Promise<GraceBufferResult> {
  const nowMs = (input.now ?? new Date()).getTime()
  return database.transaction().execute(async (tx) => {
    const row = await tx
      .selectFrom('accountEntitlement')
      .selectAll()
      .where('userId', '=', userId)
      .forUpdate()
      .executeTakeFirst()
    const stored = row
      ? v.parse(staticEntitlementsSchema, row.values)
      : v.parse(staticEntitlementsSchema, {})

    const state = evaluateCapacityGraceState(stored.storage, input.usedBytes, nowMs, {
      bufferLimitBytes: input.bufferLimitBytes,
      graceDurationMs: input.graceDurationMs
    })

    if (state.status === 'normal') {
      // Usage dropped back within limit -> clear any stale grace record so the pool is fully normal.
      if (row && stored.storage.capacity?.grace) {
        const { grace: _cleared, ...restCapacity } = stored.storage.capacity
        await tx
          .updateTable('accountEntitlement')
          .set({
            values: {
              ...stored,
              storage: { ...stored.storage, capacity: restCapacity }
            },
            revision: (expression) => expression('accountEntitlement.revision', '+', 1),
            updatedAt: new Date(nowMs)
          })
          .where('userId', '=', userId)
          .execute()
      }
      return { allowed: true, state }
    }

    if (state.status === 'read-only') {
      return { allowed: false, reason: 'grace-expired', state }
    }

    // Status === 'grace'
    if (!input.isExistingDocument) {
      return { allowed: false, reason: 'new-resource-blocked', state }
    }

    const delta = Math.max(0, input.netDeltaBytes)
    if (delta > state.bufferRemainingBytes) {
      return { allowed: false, reason: 'buffer-exhausted', state }
    }

    const nextUsed = state.bufferUsedBytes + delta
    const nextGrace = {
      expiredAt: state.expiredAt!,
      endsAt: state.graceEndsAt!,
      bufferLimitBytes: state.bufferLimitBytes,
      bufferUsedBytes: nextUsed
    }

    if (row && stored.storage.capacity) {
      await tx
        .updateTable('accountEntitlement')
        .set({
          values: {
            ...stored,
            storage: {
              ...stored.storage,
              capacity: { ...stored.storage.capacity, grace: nextGrace }
            }
          },
          revision: (expression) => expression('accountEntitlement.revision', '+', 1),
          updatedAt: new Date(nowMs)
        })
        .where('userId', '=', userId)
        .execute()
    }

    return {
      allowed: true,
      state: {
        ...state,
        bufferUsedBytes: nextUsed,
        bufferRemainingBytes: Math.max(0, state.bufferLimitBytes - nextUsed)
      }
    }
  })
}
