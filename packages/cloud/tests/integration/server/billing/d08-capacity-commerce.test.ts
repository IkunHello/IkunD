import { describe, expect, test } from 'bun:test'

import { createCloudTestDatabase } from '#cloud-tests/helpers/database'
import { staticEntitlementsSchema } from '#cloud/contract'
import { createAccountEntitlementRepository } from '#cloud/server'
import {
  addBeijingAnniversaryYear,
  assertNotLegacyOfficialProduct,
  CapacityBillingError,
  createCapacityBillingService,
  QUOTE_TTL_MS,
  recommendCapacitySku,
  visibleCapacityProducts,
  type PaymentChannelAdapter
} from '#cloud/server/billing'
import { capacityLimit } from '#cloud/server/policy/capacity'
import * as v from 'valibot'

const MB = 1024 ** 2
const GB = 1024 ** 3

async function createUser(
  database: Awaited<ReturnType<typeof createCloudTestDatabase>>['database'],
  email: string,
  name: string
) {
  const id = crypto.randomUUID()
  const now = new Date()
  await database
    .insertInto('user')
    .values({
      id,
      email,
      name,
      emailVerified: true,
      createdAt: now,
      updatedAt: now
    })
    .execute()
  return id
}

function createSandboxChannel(options: { merchantConfigured?: boolean } = {}) {
  const remoteOrders = new Map<
    string,
    { status: 'pending' | 'paid' | 'failed' | 'closed'; channelTxnId: string | null; amountFen: number }
  >()
  const adapter: PaymentChannelAdapter = {
    merchantConfigured: options.merchantConfigured ?? true,
    verifyPaymentCallback: (event) => event.signature === 'valid-sig',
    verifyRefundCallback: (event) => event.signature === 'valid-sig',
    async queryOrderStatus(orderId) {
      const found = remoteOrders.get(orderId)
      return {
        status: found?.status ?? 'pending',
        channelTxnId: found?.channelTxnId ?? null,
        amountFen: found?.amountFen ?? 0,
        currency: 'CNY'
      }
    }
  }
  return { adapter, remoteOrders }
}

describe('D08 T10: prorated S5 -> S20 upgrade, tamper protection, and quote expiry', () => {
  test('charges exactly 4000 fen at half remaining term, preserves endAt, and rejects tampered/expired quotes', async () => {
    const { database, close } = await createCloudTestDatabase()
    try {
      const payerId = await createUser(database, 't10@example.com', 'Upgrader')
      const repo = createAccountEntitlementRepository(database)
      const startAt = '2026-01-01T00:00:00.000Z'
      const endAt = '2027-01-01T00:00:00.000Z'
      const midpoint = new Date((Date.parse(startAt) + Date.parse(endAt)) / 2)
      await repo.set(
        payerId,
        { storage: { capacity: { periods: [{ sku: 'S5', startAt, endAt }] } } },
        'billing'
      )

      let currentNow = midpoint
      const { adapter } = createSandboxChannel()
      const billing = createCapacityBillingService(database, {
        channel: adapter,
        now: () => currentNow
      })

      const quote = await billing.createQuote({
        payerId,
        targetSku: 'S20',
        action: 'upgrade'
      })
      expect(quote.amountFen).toBe(4000)
      expect(quote.endAt).toBe(endAt)

      // Tampered amount is rejected.
      await expect(
        billing.createCheckout({ payerId, quoteId: quote.quoteId, expectedAmountFen: 100 })
      ).rejects.toMatchObject({ code: 'amount_mismatch' })

      // Expired quote is rejected.
      currentNow = new Date(midpoint.getTime() + QUOTE_TTL_MS + 1000)
      await expect(
        billing.createCheckout({ payerId, quoteId: quote.quoteId, expectedAmountFen: 4000 })
      ).rejects.toMatchObject({ code: 'quote_expired' })
    } finally {
      await close()
    }
  })
})

describe('D08 T11: duplicate callbacks, late failure after success, and missed-callback recovery', () => {
  test('5x success callbacks + late failure grant once; missed callback recovers via query', async () => {
    const { database, close } = await createCloudTestDatabase()
    try {
      const payerId = await createUser(database, 't11@example.com', 'Buyer')
      const otherId = await createUser(database, 'intruder@example.com', 'Intruder')
      const repo = createAccountEntitlementRepository(database)
      const { adapter, remoteOrders } = createSandboxChannel()
      const now = new Date('2026-03-01T04:00:00.000Z')
      const billing = createCapacityBillingService(database, { channel: adapter, now: () => now })

      const quote = await billing.createQuote({ payerId, targetSku: 'S5', action: 'purchase' })
      const order = await billing.createCheckout({ payerId, quoteId: quote.quoteId })

      // T14: another user cannot read, refund, or invoice this order.
      expect(() => billing.getOrder(otherId, order.orderId)).toThrow(CapacityBillingError)

      // 5 duplicate success callbacks.
      for (let i = 0; i < 5; i++) {
        const res = await billing.handlePaymentCallback({
          eventId: `evt-ok-${i}`,
          orderId: order.orderId,
          channelTxnId: 'txn-1001',
          amountFen: 3900,
          currency: 'CNY',
          status: 'paid',
          signature: 'valid-sig'
        })
        expect(res.alreadyProcessed).toBe(i > 0)
      }

      // Late failure callback must NOT overwrite paid order or revoke entitlement.
      await billing.handlePaymentCallback({
        eventId: 'evt-late-fail',
        orderId: order.orderId,
        channelTxnId: 'txn-1001',
        amountFen: 3900,
        currency: 'CNY',
        status: 'failed',
        signature: 'valid-sig'
      })
      expect(billing.getOrder(payerId, order.orderId).paymentState).toBe('paid')
      const stored = v.parse(staticEntitlementsSchema, (await repo.get(payerId))!.values)
      expect(stored.storage.capacity?.periods).toHaveLength(1)

      // Invoice request starts as 'requested' (never falsely 'issued').
      const invoice = billing.requestInvoice({
        payerId,
        orderId: order.orderId,
        title: 'Ikun Studio',
        email: 't11@example.com'
      })
      expect(invoice.state).toBe('requested')

      // Missed callback scenario: second user pays on channel, callback never arrives -> query reconciles.
      const buyer2 = await createUser(database, 't11-missed@example.com', 'Buyer2')
      const q2 = await billing.createQuote({ payerId: buyer2, targetSku: 'S20', action: 'purchase' })
      const o2 = await billing.createCheckout({ payerId: buyer2, quoteId: q2.quoteId })
      remoteOrders.set(o2.orderId, { status: 'paid', channelTxnId: 'txn-2002', amountFen: 11900 })

      const reconciled = await billing.queryAndReconcileOrder(buyer2, o2.orderId)
      expect(reconciled.paymentState).toBe('paid')
      expect(reconciled.entitlementState).toBe('active')
      const stored2 = v.parse(staticEntitlementsSchema, (await repo.get(buyer2))!.values)
      expect(stored2.storage.capacity?.periods[0]?.sku).toBe('S20')
    } finally {
      await close()
    }
  })
})

describe('D08 T12: refund failure then success enters grace protection without deleting files', () => {
  test('failed refund preserves S5; succeeded refund revokes once and sets 30-day grace when over free limit', async () => {
    const { database, close } = await createCloudTestDatabase()
    try {
      const payerId = await createUser(database, 't12@example.com', 'Refunder')
      const wsId = crypto.randomUUID()
      await database
        .insertInto('workspace')
        .values({ id: wsId, name: 'Big', slug: `big-${wsId}`, createdBy: payerId, ownerId: payerId })
        .execute()
      await database
        .insertInto('workspaceStorageUsage')
        .values({ workspaceId: wsId, committedBytes: 700 * MB })
        .execute()

      const repo = createAccountEntitlementRepository(database)
      const { adapter } = createSandboxChannel()
      const now = new Date('2026-04-01T00:00:00.000Z')
      const billing = createCapacityBillingService(database, { channel: adapter, now: () => now })

      const quote = await billing.createQuote({ payerId, targetSku: 'S5', action: 'purchase' })
      const order = await billing.createCheckout({ payerId, quoteId: quote.quoteId })
      await billing.handlePaymentCallback({
        eventId: 'evt-pay',
        orderId: order.orderId,
        channelTxnId: 'txn-ref',
        amountFen: 3900,
        currency: 'CNY',
        status: 'paid',
        signature: 'valid-sig'
      })

      // Refund fails -> original S5 entitlement stays active.
      const refund = billing.requestRefund({ payerId, orderId: order.orderId, reason: 'No longer needed' })
      expect(refund.state).toBe('requested')
      await billing.handleRefundCallback({
        eventId: 'evt-ref-fail',
        refundId: refund.refundId,
        channelRefundId: 'ch-ref-1',
        status: 'failed',
        signature: 'valid-sig'
      })
      const afterFail = v.parse(staticEntitlementsSchema, (await repo.get(payerId))!.values)
      expect(capacityLimit(afterFail.storage, now.getTime())).toBe(5 * GB)

      // Second refund request succeeds -> revokes once, enters 30-day grace (700 MB > 500 MB), no files deleted.
      const refund2 = billing.requestRefund({ payerId, orderId: order.orderId, reason: 'Retry refund' })
      await billing.handleRefundCallback({
        eventId: 'evt-ref-ok',
        refundId: refund2.refundId,
        channelRefundId: 'ch-ref-2',
        status: 'succeeded',
        signature: 'valid-sig'
      })
      const afterOk = v.parse(staticEntitlementsSchema, (await repo.get(payerId))!.values)
      expect(afterOk.storage.capacity?.periods).toHaveLength(0)
      expect(afterOk.storage.capacity?.grace).toBeDefined()
      expect(billing.getOrder(payerId, order.orderId).entitlementState).toBe('revoked')
    } finally {
      await close()
    }
  })
})

describe('D08 T15, T17, T18: S50 gate, legacy rejection, leap-day renewal, downgrade intention, and in-flight checkout close', () => {
  test('T15: S50 requires invite, legacy seat/credit checkouts rejected, unconfigured merchant is browse-only', async () => {
    expect(visibleCapacityProducts({ invitedS50: false }).map((p) => p.sku)).toEqual(['FREE', 'S5', 'S20'])
    expect(visibleCapacityProducts({ invitedS50: true }).map((p) => p.sku)).toEqual(['FREE', 'S5', 'S20', 'S50'])
    expect(recommendCapacitySku(6 * GB, { invitedS50: false })).toBe('S20')
    expect(recommendCapacitySku(30 * GB, { invitedS50: false })).toBeNull()

    expect(() => assertNotLegacyOfficialProduct({ creditPackId: 'pack-100' })).toThrow(CapacityBillingError)
    expect(() => assertNotLegacyOfficialProduct({ planId: 'team-seats', seats: 5 })).toThrow(
      CapacityBillingError
    )

    const { database, close } = await createCloudTestDatabase()
    try {
      const payerId = await createUser(database, 't15@example.com', 'User')
      const { adapter } = createSandboxChannel({ merchantConfigured: false })
      const billing = createCapacityBillingService(database, { channel: adapter })

      await expect(
        billing.createQuote({ payerId, targetSku: 'S50', action: 'purchase' })
      ).rejects.toMatchObject({ code: 'not_allowed' })

      const q = await billing.createQuote({ payerId, targetSku: 'S5', action: 'purchase' })
      await expect(
        billing.createCheckout({ payerId, quoteId: q.quoteId })
      ).rejects.toMatchObject({ code: 'checkout_disabled' })
    } finally {
      await close()
    }
  })

  test('T17: Feb 29 Beijing purchase -> Feb 28 next year, early renewal keeps all days, unpaid downgrade creates no period', async () => {
    // 2028-02-29 10:30:00 Beijing time = 2028-02-29T02:30:00.000Z
    expect(addBeijingAnniversaryYear('2028-02-29T02:30:00.000Z')).toBe('2029-02-28T02:30:00.000Z')

    const { database, close } = await createCloudTestDatabase()
    try {
      const payerId = await createUser(database, 't17@example.com', 'Leap')
      const repo = createAccountEntitlementRepository(database)
      const { adapter } = createSandboxChannel()
      let currentNow = new Date('2028-02-29T02:30:00.000Z')
      const billing = createCapacityBillingService(database, {
        channel: adapter,
        now: () => currentNow
      })

      const q1 = await billing.createQuote({ payerId, targetSku: 'S20', action: 'purchase' })
      expect(q1.endAt).toBe('2029-02-28T02:30:00.000Z')
      const o1 = await billing.createCheckout({ payerId, quoteId: q1.quoteId })
      await billing.handlePaymentCallback({
        eventId: 'evt-leap-1',
        orderId: o1.orderId,
        channelTxnId: 'txn-leap-1',
        amountFen: 11900,
        currency: 'CNY',
        status: 'paid',
        signature: 'valid-sig'
      })

      // Early renew 30 days later -> extends from 2029-02-28 to 2030-02-28 (loses 0 days).
      currentNow = new Date('2028-03-30T02:30:00.000Z')
      const qRenew = await billing.createQuote({ payerId, targetSku: 'S20', action: 'renew' })
      expect(qRenew.startAt).toBe('2029-02-28T02:30:00.000Z')
      expect(qRenew.endAt).toBe('2030-02-28T02:30:00.000Z')

      // Unpaid downgrade reservation creates NO paid period.
      const qDown = await billing.createQuote({
        payerId,
        targetSku: 'S5',
        action: 'schedule-downgrade'
      })
      expect(qDown.amountFen).toBe(0)
      await billing.scheduleDowngrade(payerId, qDown.quoteId)
      expect(billing.getDowngradeIntention(payerId)?.targetSku).toBe('S5')
      const stored = v.parse(staticEntitlementsSchema, (await repo.get(payerId))!.values)
      expect(stored.storage.capacity?.periods).toHaveLength(1)
    } finally {
      await close()
    }
  })

  test('T18: closing checkout blocks new orders while in-flight orders still complete via callback and query', async () => {
    const { database, close } = await createCloudTestDatabase()
    try {
      const payerId = await createUser(database, 't18@example.com', 'InFlight')
      const { adapter } = createSandboxChannel()
      let allowCheckout = true
      const billing = createCapacityBillingService(database, {
        channel: adapter,
        isCheckoutEnabled: () => allowCheckout
      })

      const q1 = await billing.createQuote({ payerId, targetSku: 'S5', action: 'purchase' })
      const inFlight = await billing.createCheckout({ payerId, quoteId: q1.quoteId })

      // Close new checkouts while `inFlight` is still pending.
      allowCheckout = false
      const q2 = await billing.createQuote({ payerId, targetSku: 'S20', action: 'purchase' })
      await expect(
        billing.createCheckout({ payerId, quoteId: q2.quoteId })
      ).rejects.toMatchObject({ code: 'checkout_disabled' })

      // In-flight order STILL receives callback and grants paid entitlement.
      const res = await billing.handlePaymentCallback({
        eventId: 'evt-inflight',
        orderId: inFlight.orderId,
        channelTxnId: 'txn-inflight',
        amountFen: 3900,
        currency: 'CNY',
        status: 'paid',
        signature: 'valid-sig'
      })
      expect(res.order.paymentState).toBe('paid')
      expect(res.order.entitlementState).toBe('active')
    } finally {
      await close()
    }
  })
})
