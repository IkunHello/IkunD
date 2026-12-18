import type {
  CapacityProduct,
  CapacityQuote,
  CapacityQuoteAction,
  CapacitySku,
  PaidCapacitySku,
  StaticEntitlements
} from '#cloud/contract'
import { annualStorage } from '#cloud/server/policy/capacity'

const BEIJING_OFFSET_MS = 8 * 60 * 60_000
export const QUOTE_TTL_MS = 15 * 60_000

export class CapacityBillingError extends Error {
  override readonly name = 'CapacityBillingError'

  constructor(
    readonly code:
      | 'invalid_request'
      | 'not_allowed'
      | 'upgrade_required'
      | 'quote_expired'
      | 'quote_changed'
      | 'amount_mismatch'
      | 'manual_quote_required'
      | 'checkout_disabled'
      | 'not_found'
      | 'forbidden'
      | 'invalid_signature',
    message: string
  ) {
    super(message)
  }
}

export const CAPACITY_CATALOG_VERSION = '2026-v1'
const EFFECTIVE_AT = '2026-01-01T00:00:00.000Z'

export const CAPACITY_PRODUCTS: Readonly<Record<CapacitySku, CapacityProduct>> = {
  FREE: {
    sku: 'FREE',
    version: CAPACITY_CATALOG_VERSION,
    limitBytes: annualStorage.FREE.bytes,
    annualFen: annualStorage.FREE.fen,
    currency: 'CNY',
    saleState: 'public',
    effectiveAt: EFFECTIVE_AT
  },
  S5: {
    sku: 'S5',
    version: CAPACITY_CATALOG_VERSION,
    limitBytes: annualStorage.S5.bytes,
    annualFen: annualStorage.S5.fen,
    currency: 'CNY',
    saleState: 'public',
    effectiveAt: EFFECTIVE_AT
  },
  S20: {
    sku: 'S20',
    version: CAPACITY_CATALOG_VERSION,
    limitBytes: annualStorage.S20.bytes,
    annualFen: annualStorage.S20.fen,
    currency: 'CNY',
    saleState: 'public',
    effectiveAt: EFFECTIVE_AT
  },
  S50: {
    sku: 'S50',
    version: CAPACITY_CATALOG_VERSION,
    limitBytes: annualStorage.S50.bytes,
    annualFen: annualStorage.S50.fen,
    currency: 'CNY',
    saleState: 'invite-only',
    effectiveAt: EFFECTIVE_AT
  }
}

const SKU_RANK: Record<CapacitySku, number> = {
  FREE: 0,
  S5: 1,
  S20: 2,
  S50: 3
}

function skuRank(sku: CapacitySku): number {
  return SKU_RANK[sku] ?? 0
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

/**
 * Adds one calendar anniversary year in Beijing time (UTC+8).
 * Feb 29 in a leap year maps to Feb 28 (end of February) in a non-leap year, preserving the
 * exact Beijing wall-clock time-of-day.
 */
export function addBeijingAnniversaryYear(isoTimestamp: string): string {
  const bjMs = Date.parse(isoTimestamp) + BEIJING_OFFSET_MS
  const bj = new Date(bjMs)
  const nextYear = bj.getUTCFullYear() + 1
  const month = bj.getUTCMonth() // 0-indexed
  let day = bj.getUTCDate()
  if (month === 1 && day === 29 && !isLeapYear(nextYear)) {
    day = 28
  }
  const nextBjMs = Date.UTC(
    nextYear,
    month,
    day,
    bj.getUTCHours(),
    bj.getUTCMinutes(),
    bj.getUTCSeconds(),
    bj.getUTCMilliseconds()
  )
  return new Date(nextBjMs - BEIJING_OFFSET_MS).toISOString()
}

/** Lists products visible to the user (50 GB is hidden unless explicitly invited). */
export function visibleCapacityProducts(options: { invitedS50?: boolean } = {}): CapacityProduct[] {
  return Object.values(CAPACITY_PRODUCTS).filter(
    (product) =>
      product.saleState === 'public' ||
      (product.sku === 'S50' && options.invitedS50 === true && product.saleState === 'invite-only')
  )
}

/**
 * Recommends the lowest sellable tier that fits `usedBytes + reservedBytes`, or null when the
 * user must free space or contact support (never promises recovery if no tier fits).
 */
export function recommendCapacitySku(
  usedPlusReservedBytes: number,
  options: { invitedS50?: boolean } = {}
): PaidCapacitySku | null {
  const candidates = visibleCapacityProducts(options)
    .filter((p): p is CapacityProduct & { sku: PaidCapacitySku } => p.sku !== 'FREE')
    .sort((a, b) => a.limitBytes - b.limitBytes)
  return candidates.find((p) => p.limitBytes >= usedPlusReservedBytes)?.sku ?? null
}

/**
 * Official Cloud only accepts annual capacity SKUs for new purchases; legacy seat plans and credit
 * packs are rejected with an explicit upgrade prompt (T15).
 */
export function assertNotLegacyOfficialProduct(payload: Record<string, unknown>): void {
  if ('creditPackId' in payload || 'seats' in payload || 'seatCount' in payload) {
    throw new CapacityBillingError(
      'upgrade_required',
      'Official Cloud now uses annual storage capacity plans; please upgrade your client.'
    )
  }
  if (typeof payload.planId === 'string' && !(payload.planId in CAPACITY_PRODUCTS)) {
    throw new CapacityBillingError(
      'upgrade_required',
      'Legacy seat-based plans are no longer sold on Official Cloud; please upgrade your client.'
    )
  }
}

export type QuoteCapacityInput = {
  payerId: string
  targetSku: PaidCapacitySku
  action: CapacityQuoteAction
  storage: StaticEntitlements['storage']
  entitlementRevision: number
  usedBytes: number
  invitedS50?: boolean
  now?: Date
}

/**
 * Computes a server-authoritative quote for purchase, early renewal, mid-term upgrade, or
 * scheduled downgrade. Amounts are in RMB fen with a single rounding step.
 */
export function quoteCapacityChange(input: QuoteCapacityInput): CapacityQuote {
  const now = input.now ?? new Date()
  const nowMs = now.getTime()
  const target = CAPACITY_PRODUCTS[input.targetSku]

  if (input.targetSku === 'S50' && !input.invitedS50) {
    throw new CapacityBillingError('not_allowed', '50 GB plan is currently invite-only')
  }
  if (target.saleState === 'disabled') {
    throw new CapacityBillingError('not_allowed', 'This plan is not currently available')
  }

  const periods = input.storage.capacity?.periods ?? []
  const activePeriods = periods
    .filter((p) => Date.parse(p.startAt) <= nowMs && nowMs < Date.parse(p.endAt))
    .sort((a, b) => skuRank(b.sku) - skuRank(a.sku))
  const futurePeriods = periods
    .filter((p) => Date.parse(p.startAt) > nowMs)
    .sort((a, b) => Date.parse(a.endAt) - Date.parse(b.endAt))
  const current = activePeriods[0] ?? null
  const currentSku: CapacitySku = current ? current.sku : 'FREE'
  const latestEndAt =
    futurePeriods.at(-1)?.endAt ?? current?.endAt ?? null

  const expiresAt = new Date(nowMs + QUOTE_TTL_MS).toISOString()

  if (input.action === 'purchase') {
    if (current) {
      throw new CapacityBillingError(
        'not_allowed',
        'Active plan exists; use renew, upgrade, or schedule-downgrade'
      )
    }
    const startAt = now.toISOString()
    const endAt = addBeijingAnniversaryYear(startAt)
    return {
      quoteId: crypto.randomUUID(),
      payerId: input.payerId,
      sku: input.targetSku,
      skuVersion: target.version,
      action: 'purchase',
      currentSku,
      currentEndAt: null,
      startAt,
      endAt,
      amountFen: target.annualFen,
      currency: 'CNY',
      entitlementRevision: input.entitlementRevision,
      expiresAt,
      excessAtNextPeriodBytes: Math.max(0, input.usedBytes - target.limitBytes)
    }
  }

  if (input.action === 'renew') {
    const baseStart = latestEndAt && Date.parse(latestEndAt) > nowMs ? latestEndAt : now.toISOString()
    const endAt = addBeijingAnniversaryYear(baseStart)
    return {
      quoteId: crypto.randomUUID(),
      payerId: input.payerId,
      sku: input.targetSku,
      skuVersion: target.version,
      action: 'renew',
      currentSku,
      currentEndAt: current?.endAt ?? null,
      startAt: baseStart,
      endAt,
      amountFen: target.annualFen,
      currency: 'CNY',
      entitlementRevision: input.entitlementRevision,
      expiresAt,
      excessAtNextPeriodBytes: Math.max(0, input.usedBytes - target.limitBytes)
    }
  }

  if (input.action === 'upgrade') {
    if (!current) {
      throw new CapacityBillingError('not_allowed', 'No active paid plan to upgrade from')
    }
    if (skuRank(input.targetSku) <= skuRank(current.sku)) {
      throw new CapacityBillingError('not_allowed', 'Target tier must be higher than current tier')
    }
    if (futurePeriods.length > 0) {
      throw new CapacityBillingError(
        'manual_quote_required',
        'Account has stacked future renewal periods; multi-period upgrade requires manual quote'
      )
    }
    const periodStartMs = Date.parse(current.startAt)
    const periodEndMs = Date.parse(current.endAt)
    const totalMs = periodEndMs - periodStartMs
    const remainingMs = Math.max(0, periodEndMs - nowMs)
    const diffFen = target.annualFen - CAPACITY_PRODUCTS[current.sku].annualFen
    const amountFen = totalMs > 0 ? Math.round((diffFen * remainingMs) / totalMs) : diffFen

    return {
      quoteId: crypto.randomUUID(),
      payerId: input.payerId,
      sku: input.targetSku,
      skuVersion: target.version,
      action: 'upgrade',
      currentSku,
      currentEndAt: current.endAt,
      startAt: now.toISOString(),
      endAt: current.endAt,
      amountFen,
      currency: 'CNY',
      entitlementRevision: input.entitlementRevision,
      expiresAt,
      excessAtNextPeriodBytes: Math.max(0, input.usedBytes - target.limitBytes)
    }
  }

  // schedule-downgrade: records intention only; unpaid reservation never creates a paid period.
  if (!current || skuRank(input.targetSku) >= skuRank(current.sku)) {
    throw new CapacityBillingError('not_allowed', 'Downgrade target must be lower than current tier')
  }
  const nextStart = latestEndAt ?? current.endAt
  const nextEnd = addBeijingAnniversaryYear(nextStart)
  return {
    quoteId: crypto.randomUUID(),
    payerId: input.payerId,
    sku: input.targetSku,
    skuVersion: target.version,
    action: 'schedule-downgrade',
    currentSku,
    currentEndAt: current.endAt,
    startAt: nextStart,
    endAt: nextEnd,
    amountFen: 0,
    currency: 'CNY',
    entitlementRevision: input.entitlementRevision,
    expiresAt,
    excessAtNextPeriodBytes: Math.max(0, input.usedBytes - target.limitBytes)
  }
}
