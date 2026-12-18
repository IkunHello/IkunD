import type { StaticEntitlements } from '#cloud/contract'

const MB = 1024 ** 2
const GB = 1024 ** 3
export const annualStorage = {
  FREE: { bytes: 500 * MB, fen: 0 },
  S5: { bytes: 5 * GB, fen: 3900 },
  S20: { bytes: 20 * GB, fen: 11900 },
  S50: { bytes: 50 * GB, fen: 29900 }
} as const

/** Only explicitly enrolled accounts use capacity periods. Existing grants remain floors. */
export function capacityLimit(
  storage: StaticEntitlements['storage'],
  now: number
): number | undefined {
  if (!storage.capacity) return storage.maximumBytes
  const { periods, protection } = storage.capacity
  let limit = Math.max(annualStorage.FREE.bytes, storage.maximumBytes ?? 0)
  if (protection && (protection.until === null || now < Date.parse(protection.until))) {
    limit = Math.max(limit, protection.bytes)
  }
  for (const period of periods) {
    if (Date.parse(period.startAt) <= now && now < Date.parse(period.endAt)) {
      limit = Math.max(limit, annualStorage[period.sku].bytes)
    }
  }
  return limit
}
