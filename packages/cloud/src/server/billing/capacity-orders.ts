import {
  staticEntitlementsSchema,
  type CapacityInvoice,
  type CapacityOrder,
  type CapacityQuote,
  type CapacityQuoteAction,
  type CapacityRefund,
  type PaidCapacitySku,
  type StaticEntitlements
} from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import { annualStorage, capacityLimit } from '#cloud/server/policy/capacity'
import { DEFAULT_GRACE_BUFFER_BYTES, GRACE_DURATION_MS } from '#cloud/server/quota/grace'
import type { Kysely } from 'kysely'
import * as v from 'valibot'

import {
  CapacityBillingError,
  quoteCapacityChange,
  type QuoteCapacityInput
} from './capacity-catalog'

export type PaymentCallbackEvent = {
  eventId: string
  orderId: string
  channelTxnId: string
  amountFen: number
  currency: 'CNY'
  status: 'paid' | 'failed'
  signature: string
  occurredAt?: string
}

export type RefundCallbackEvent = {
  eventId: string
  refundId: string
  channelRefundId: string
  status: 'succeeded' | 'failed'
  signature: string
  occurredAt?: string
}

export type PaymentChannelAdapter = {
  /** Whether real merchant credentials are configured; false forces browse-only mode. */
  merchantConfigured: boolean
  verifyPaymentCallback(event: PaymentCallbackEvent): boolean
  verifyRefundCallback(event: RefundCallbackEvent): boolean
  queryOrderStatus(orderId: string): Promise<{
    status: 'pending' | 'paid' | 'failed' | 'closed'
    channelTxnId: string | null
    amountFen: number
    currency: 'CNY'
  }>
}

export type CapacityBillingServiceOptions = {
  channel: PaymentChannelAdapter
  /** Independent toggle for accepting new checkouts; closing it keeps callbacks & queries working (T18). */
  isCheckoutEnabled?: () => boolean
  /** Optional whitelist check for S50 (50 GB). */
  isInvitedS50?: (userId: string) => boolean
  /** Optional hook called after an account's capacity entitlement changes. */
  onEntitlementChanged?: (userId: string) => Promise<void> | void
  now?: () => Date
}

type DowngradeIntention = {
  payerId: string
  targetSku: PaidCapacitySku
  effectiveAt: string
  createdAt: string
}

/**
 * Server-authoritative annual capacity commerce service (D08):
 * - Enforces quote expiry, amount integrity, entitlement revision binding, and S50 invite gate.
 * - Blocks new checkouts when merchant is unconfigured or checkout switch is off, while keeping
 *   in-flight order queries, payment callbacks, and entitlement grants operational (T18).
 * - Deduplicates repeated callbacks, ignores late failure after success, supports missed-callback
 *   recovery via server query (T11), and handles refund failure/success with grace protection (T12).
 */
export function createCapacityBillingService(
  database: Kysely<CloudDatabase>,
  options: CapacityBillingServiceOptions
) {
  const quotes = new Map<string, CapacityQuote>()
  const orders = new Map<string, CapacityOrder>()
  const orderByQuote = new Map<string, string>()
  const processedPaymentEvents = new Set<string>()
  const processedRefundEvents = new Set<string>()
  const refunds = new Map<string, CapacityRefund>()
  const invoices = new Map<string, CapacityInvoice>()
  const downgradeIntentions = new Map<string, DowngradeIntention>()

  const clock = () => options.now?.() ?? new Date()
  const checkoutEnabled = () => options.isCheckoutEnabled?.() ?? true

  async function readOwnerStorageState(userId: string): Promise<{
    stored: StaticEntitlements
    revision: number
    usedBytes: number
    hasRow: boolean
  }> {
    const [row, usageRows] = await Promise.all([
      database
        .selectFrom('accountEntitlement')
        .selectAll()
        .where('userId', '=', userId)
        .executeTakeFirst(),
      database
        .selectFrom('workspace')
        .innerJoin('workspaceStorageUsage', 'workspaceStorageUsage.workspaceId', 'workspace.id')
        .select((eb) =>
          eb.fn.coalesce(eb.fn.sum('workspaceStorageUsage.committedBytes'), eb.val(0)).as('bytes')
        )
        .where('workspace.ownerId', '=', userId)
        .executeTakeFirst()
    ])
    return {
      stored: row
        ? v.parse(staticEntitlementsSchema, row.values)
        : v.parse(staticEntitlementsSchema, {}),
      revision: row?.revision ?? 0,
      usedBytes: Number(usageRows?.bytes ?? 0),
      hasRow: row !== undefined
    }
  }

  async function grantPaidOrderEntitlement(order: CapacityOrder, now: Date): Promise<void> {
    if (order.action === 'schedule-downgrade') return
    if (order.entitlementState === 'active') return

    await database.transaction().execute(async (tx) => {
      const row = await tx
        .selectFrom('accountEntitlement')
        .selectAll()
        .where('userId', '=', order.payerId)
        .forUpdate()
        .executeTakeFirst()
      const stored = row
        ? v.parse(staticEntitlementsSchema, row.values)
        : v.parse(staticEntitlementsSchema, {})
      const existingPeriods = stored.storage.capacity?.periods ?? []
      const alreadyGranted = existingPeriods.some(
        (p) => p.sku === order.sku && p.startAt === order.startAt && p.endAt === order.endAt
      )
      const nextPeriods = alreadyGranted
        ? existingPeriods
        : [...existingPeriods, { sku: order.sku, startAt: order.startAt, endAt: order.endAt }]

      const nextValues: StaticEntitlements = {
        ...stored,
        storage: {
          ...stored.storage,
          capacity: {
            ...(stored.storage.capacity ?? { periods: [] }),
            periods: nextPeriods,
            // Clear grace if user just paid for a new/upgraded period.
            grace: undefined
          }
        }
      }
      if (row) {
        await tx
          .updateTable('accountEntitlement')
          .set({
            values: nextValues,
            source: 'billing',
            revision: (eb) => eb('accountEntitlement.revision', '+', 1),
            updatedAt: now
          })
          .where('userId', '=', order.payerId)
          .execute()
      } else {
        await tx
          .insertInto('accountEntitlement')
          .values({ userId: order.payerId, values: nextValues, source: 'billing' })
          .execute()
      }
    })

    order.entitlementState = 'active'
    await options.onEntitlementChanged?.(order.payerId)
  }

  async function revokePaidOrderEntitlement(order: CapacityOrder, now: Date): Promise<void> {
    if (order.entitlementState === 'revoked') return

    await database.transaction().execute(async (tx) => {
      const row = await tx
        .selectFrom('accountEntitlement')
        .selectAll()
        .where('userId', '=', order.payerId)
        .forUpdate()
        .executeTakeFirst()
      if (!row) return
      const stored = v.parse(staticEntitlementsSchema, row.values)
      const existingPeriods = stored.storage.capacity?.periods ?? []
      let removed = false
      const nextPeriods = existingPeriods.filter((p) => {
        if (!removed && p.sku === order.sku && p.startAt === order.startAt && p.endAt === order.endAt) {
          removed = true
          return false
        }
        return true
      })

      const usageRow = await tx
        .selectFrom('workspace')
        .innerJoin('workspaceStorageUsage', 'workspaceStorageUsage.workspaceId', 'workspace.id')
        .select((eb) =>
          eb.fn.coalesce(eb.fn.sum('workspaceStorageUsage.committedBytes'), eb.val(0)).as('bytes')
        )
        .where('workspace.ownerId', '=', order.payerId)
        .executeTakeFirst()
      const usedBytes = Number(usageRow?.bytes ?? 0)
      const nextStorage: StaticEntitlements['storage'] = {
        ...stored.storage,
        capacity: {
          ...(stored.storage.capacity ?? { periods: [] }),
          periods: nextPeriods
        }
      }
      const nextLimit = capacityLimit(nextStorage, now.getTime()) ?? annualStorage.FREE.bytes
      // T12: If usage exceeds the new limit after refund, enter 30-day grace protection without deleting files.
      if (usedBytes > nextLimit && nextStorage.capacity) {
        nextStorage.capacity.grace = {
          expiredAt: now.toISOString(),
          endsAt: new Date(now.getTime() + GRACE_DURATION_MS).toISOString(),
          bufferLimitBytes: DEFAULT_GRACE_BUFFER_BYTES,
          bufferUsedBytes: 0
        }
      }

      await tx
        .updateTable('accountEntitlement')
        .set({
          values: { ...stored, storage: nextStorage },
          source: 'billing-refund',
          revision: (eb) => eb('accountEntitlement.revision', '+', 1),
          updatedAt: now
        })
        .where('userId', '=', order.payerId)
        .execute()
    })

    order.entitlementState = 'revoked'
    await options.onEntitlementChanged?.(order.payerId)
  }

  return {
    async createQuote(input: {
      payerId: string
      targetSku: PaidCapacitySku
      action: CapacityQuoteAction
    }): Promise<CapacityQuote> {
      const { stored, revision, usedBytes } = await readOwnerStorageState(input.payerId)
      const quoteInput: QuoteCapacityInput = {
        payerId: input.payerId,
        targetSku: input.targetSku,
        action: input.action,
        storage: stored.storage,
        entitlementRevision: revision,
        usedBytes,
        invitedS50: options.isInvitedS50?.(input.payerId) ?? false,
        now: clock()
      }
      const quote = quoteCapacityChange(quoteInput)
      quotes.set(quote.quoteId, quote)
      return quote
    },

    /**
     * Records an unpaid downgrade intention for next period without creating any paid entitlement (T17).
     */
    async scheduleDowngrade(payerId: string, quoteId: string): Promise<DowngradeIntention> {
      const quote = quotes.get(quoteId)
      if (!quote || quote.payerId !== payerId) {
        throw new CapacityBillingError('not_found', 'Quote not found')
      }
      if (quote.action !== 'schedule-downgrade') {
        throw new CapacityBillingError('invalid_request', 'Quote is not a downgrade reservation')
      }
      const now = clock()
      if (now.getTime() >= Date.parse(quote.expiresAt)) {
        throw new CapacityBillingError('quote_expired', 'Quote has expired')
      }
      const intention: DowngradeIntention = {
        payerId,
        targetSku: quote.sku,
        effectiveAt: quote.startAt,
        createdAt: now.toISOString()
      }
      downgradeIntentions.set(payerId, intention)
      return intention
    },

    getDowngradeIntention(payerId: string): DowngradeIntention | null {
      return downgradeIntentions.get(payerId) ?? null
    },

    async createCheckout(input: {
      payerId: string
      quoteId: string
      /** Optional client-echoed amount to catch tampering (T10). */
      expectedAmountFen?: number
    }): Promise<CapacityOrder> {
      if (!options.channel.merchantConfigured || !checkoutEnabled()) {
        throw new CapacityBillingError(
          'checkout_disabled',
          'Payment checkout is currently unavailable; browse-only mode is active'
        )
      }
      const quote = quotes.get(input.quoteId)
      if (!quote || quote.payerId !== input.payerId) {
        throw new CapacityBillingError('not_found', 'Quote not found')
      }
      if (quote.action === 'schedule-downgrade') {
        throw new CapacityBillingError('invalid_request', 'Use scheduleDowngrade for downgrades')
      }
      // Idempotent on quoteId: repeated clicks return the existing order.
      const existingOrderId = orderByQuote.get(quote.quoteId)
      if (existingOrderId) {
        const existing = orders.get(existingOrderId)
        if (existing) return existing
      }
      const now = clock()
      if (now.getTime() >= Date.parse(quote.expiresAt)) {
        throw new CapacityBillingError('quote_expired', 'Quote has expired; request a fresh quote')
      }
      if (input.expectedAmountFen !== undefined && input.expectedAmountFen !== quote.amountFen) {
        throw new CapacityBillingError('amount_mismatch', 'Submitted amount does not match quote')
      }
      const { revision } = await readOwnerStorageState(input.payerId)
      if (revision !== quote.entitlementRevision) {
        throw new CapacityBillingError(
          'quote_changed',
          'Account entitlements changed since quote was created'
        )
      }

      const order: CapacityOrder = {
        orderId: crypto.randomUUID(),
        quoteId: quote.quoteId,
        payerId: input.payerId,
        sku: quote.sku,
        skuVersion: quote.skuVersion,
        action: quote.action,
        amountFen: quote.amountFen,
        currency: 'CNY',
        paymentState: 'pending',
        entitlementState: 'pending',
        channelTxnId: null,
        startAt: quote.startAt,
        endAt: quote.endAt,
        createdAt: now.toISOString(),
        paidAt: null
      }
      orders.set(order.orderId, order)
      orderByQuote.set(quote.quoteId, order.orderId)
      return order
    },

    /**
     * Processes a verified server-to-server payment webhook. Works even when new checkouts are
     * disabled (T18). Duplicate success callbacks are idempotent; late failure never overwrites paid (T11).
     */
    async handlePaymentCallback(event: PaymentCallbackEvent): Promise<{
      order: CapacityOrder
      alreadyProcessed: boolean
    }> {
      if (!options.channel.verifyPaymentCallback(event)) {
        throw new CapacityBillingError('invalid_signature', 'Invalid payment callback signature')
      }
      const order = orders.get(event.orderId)
      if (!order) throw new CapacityBillingError('not_found', 'Order not found')

      if (processedPaymentEvents.has(event.eventId)) {
        return { order, alreadyProcessed: true }
      }
      if (event.amountFen !== order.amountFen || event.currency !== order.currency) {
        throw new CapacityBillingError('amount_mismatch', 'Callback amount does not match order')
      }

      processedPaymentEvents.add(event.eventId)

      // Late failure message must NEVER overwrite an already paid order (T11).
      if (event.status === 'failed') {
        if (order.paymentState === 'paid') return { order, alreadyProcessed: true }
        order.paymentState = 'closed'
        return { order, alreadyProcessed: false }
      }

      // Duplicate success callback (e.g. 5x with different eventIds) grants entitlement only once.
      if (order.paymentState === 'paid') {
        return { order, alreadyProcessed: true }
      }

      const now = event.occurredAt ? new Date(event.occurredAt) : clock()
      order.paymentState = 'paid'
      order.channelTxnId = event.channelTxnId
      order.paidAt = now.toISOString()
      await grantPaidOrderEntitlement(order, now)
      return { order, alreadyProcessed: false }
    },

    /**
     * Queries the payment channel directly to recover from missed callbacks (T11) and works even
     * while new checkouts are closed (T18). Frontend return URL alone never grants entitlements.
     */
    async queryAndReconcileOrder(payerId: string, orderId: string): Promise<CapacityOrder> {
      const order = orders.get(orderId)
      if (!order) throw new CapacityBillingError('not_found', 'Order not found')
      if (order.payerId !== payerId) {
        throw new CapacityBillingError('forbidden', 'Only the payer may query this order')
      }
      if (order.paymentState === 'paid' && order.entitlementState === 'active') return order

      const remote = await options.channel.queryOrderStatus(orderId)
      if (
        remote.status === 'paid' &&
        remote.amountFen === order.amountFen &&
        remote.currency === order.currency
      ) {
        const now = clock()
        order.paymentState = 'paid'
        order.channelTxnId = remote.channelTxnId
        order.paidAt = now.toISOString()
        await grantPaidOrderEntitlement(order, now)
      } else if (remote.status === 'closed' || remote.status === 'failed') {
        if (order.paymentState !== 'paid') order.paymentState = 'closed'
      }
      return order
    },

    getOrder(payerId: string, orderId: string): CapacityOrder {
      const order = orders.get(orderId)
      if (!order) throw new CapacityBillingError('not_found', 'Order not found')
      if (order.payerId !== payerId) {
        throw new CapacityBillingError('forbidden', 'Only the payer may view this order')
      }
      return order
    },

    listOrders(payerId: string): CapacityOrder[] {
      return [...orders.values()]
        .filter((o) => o.payerId === payerId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },

    requestRefund(input: { payerId: string; orderId: string; reason: string }): CapacityRefund {
      const order = orders.get(input.orderId)
      if (!order) throw new CapacityBillingError('not_found', 'Order not found')
      if (order.payerId !== input.payerId) {
        throw new CapacityBillingError('forbidden', 'Only the payer may request a refund')
      }
      if (order.paymentState !== 'paid') {
        throw new CapacityBillingError('not_allowed', 'Only paid orders may be refunded')
      }
      const refund: CapacityRefund = {
        refundId: crypto.randomUUID(),
        orderId: order.orderId,
        payerId: input.payerId,
        reason: input.reason,
        state: 'requested',
        channelRefundId: null,
        createdAt: clock().toISOString(),
        completedAt: null
      }
      refunds.set(refund.refundId, refund)
      return refund
    },

    /**
     * Handles refund channel outcome (T12): failed refund keeps original entitlement active;
     * succeeded refund revokes entitlement once and triggers grace protection if over free limit.
     */
    async handleRefundCallback(event: RefundCallbackEvent): Promise<{
      refund: CapacityRefund
      order: CapacityOrder
      alreadyProcessed: boolean
    }> {
      if (!options.channel.verifyRefundCallback(event)) {
        throw new CapacityBillingError('invalid_signature', 'Invalid refund callback signature')
      }
      const refund = refunds.get(event.refundId)
      if (!refund) throw new CapacityBillingError('not_found', 'Refund not found')
      const order = orders.get(refund.orderId)
      if (!order) throw new CapacityBillingError('not_found', 'Order not found')

      if (processedRefundEvents.has(event.eventId)) {
        return { refund, order, alreadyProcessed: true }
      }
      processedRefundEvents.add(event.eventId)

      if (event.status === 'failed') {
        if (refund.state === 'succeeded') return { refund, order, alreadyProcessed: true }
        refund.state = 'failed'
        return { refund, order, alreadyProcessed: false }
      }

      if (refund.state === 'succeeded') {
        return { refund, order, alreadyProcessed: true }
      }

      const now = event.occurredAt ? new Date(event.occurredAt) : clock()
      refund.state = 'succeeded'
      refund.channelRefundId = event.channelRefundId
      refund.completedAt = now.toISOString()
      await revokePaidOrderEntitlement(order, now)
      return { refund, order, alreadyProcessed: false }
    },

    requestInvoice(input: {
      payerId: string
      orderId: string
      title: string
      taxId?: string | null
      email: string
    }): CapacityInvoice {
      const order = orders.get(input.orderId)
      if (!order) throw new CapacityBillingError('not_found', 'Order not found')
      if (order.payerId !== input.payerId) {
        throw new CapacityBillingError('forbidden', 'Only the payer may request an invoice')
      }
      if (order.paymentState !== 'paid') {
        throw new CapacityBillingError('not_allowed', 'Invoices can only be requested for paid orders')
      }
      const invoice: CapacityInvoice = {
        invoiceId: crypto.randomUUID(),
        orderId: order.orderId,
        payerId: input.payerId,
        title: input.title,
        taxId: input.taxId ?? null,
        email: input.email,
        state: 'requested',
        createdAt: clock().toISOString()
      }
      invoices.set(invoice.invoiceId, invoice)
      return invoice
    }
  }
}

export type CapacityBillingService = ReturnType<typeof createCapacityBillingService>
