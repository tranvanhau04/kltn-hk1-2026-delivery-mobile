import {
  ApiDriverEarningsResponse,
  ApiEarningsOrderBreakdown,
  ApiEarningsPeriod,
} from '../lib/api';

export type EarningsPeriodKey = 'day' | 'week' | 'month';

export function roundToThousandVnd(amount?: number | null): number {
  if (!amount || isNaN(amount)) return 0;
  return Math.round(amount / 1000) * 1000;
}

/**
 * Extracts the best available completion/delivery timestamp (in epoch ms)
 * from an order breakdown item (`deliveredAt` -> `completedAt` -> `updatedAt` -> `createdAt`).
 */
export function getOrderTimestampMs(order: ApiEarningsOrderBreakdown): number | null {
  const rawOrder = order as ApiEarningsOrderBreakdown & {
    deliveredAt?: string | null;
    updatedAt?: string | null;
    createdAt?: string | null;
  };
  const rawDate =
    rawOrder.deliveredAt ||
    rawOrder.completedAt ||
    rawOrder.updatedAt ||
    rawOrder.createdAt;

  if (!rawDate) return null;
  const ms = new Date(rawDate).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Computes exact start and end timestamps in the device's local timezone
 * for 'day' (Today 00:00-23:59), 'week' (Mon 00:00 - Sun 23:59), and 'month' (1st - last day).
 */
export function getLocalPeriodBounds(
  period: EarningsPeriodKey,
  refDate: Date = new Date(),
): { startMs: number; endMs: number } {
  const y = refDate.getFullYear();
  const m = refDate.getMonth();
  const d = refDate.getDate();

  if (period === 'day') {
    const start = new Date(y, m, d, 0, 0, 0, 0);
    const end = new Date(y, m, d, 23, 59, 59, 999);
    return { startMs: start.getTime(), endMs: end.getTime() };
  }

  if (period === 'week') {
    const dayOfWeek = refDate.getDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const start = new Date(y, m, d - diffToMonday, 0, 0, 0, 0);
    const end = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + 6,
      23,
      59,
      59,
      999,
    );
    return { startMs: start.getTime(), endMs: end.getTime() };
  }

  const start = new Date(y, m, 1, 0, 0, 0, 0);
  const end = new Date(y, m + 1, 0, 23, 59, 59, 999);
  return { startMs: start.getTime(), endMs: end.getTime() };
}

/**
 * Deduplicates all order breakdown entries across day/week/month by `order.id` (fallback `order.code`),
 * filters strictly by the selected period's local start/end bounds, and recalculates
 * Gross (100%), Platform Commission (15%), Net (85%), and Delivered Count dynamically.
 */
export function computePeriodEarnings(
  earningsData: ApiDriverEarningsResponse['data'] | null | undefined,
  period: EarningsPeriodKey,
  refDate: Date = new Date(),
): ApiEarningsPeriod {
  if (!earningsData) {
    return {
      deliveredOrdersCount: 0,
      grossEarnings: 0,
      commissionRate: 15,
      platformFee: 0,
      netEarnings: 0,
      ordersBreakdown: [],
    };
  }

  const combinedRaw: ApiEarningsOrderBreakdown[] = [
    ...(earningsData.day?.ordersBreakdown ?? []),
    ...(earningsData.week?.ordersBreakdown ?? []),
    ...(earningsData.month?.ordersBreakdown ?? []),
  ];

  // 1. Deduplicate by order.id (or order.code) keeping the latest timestamp entry
  const dedupedMap = new Map<string, ApiEarningsOrderBreakdown>();
  for (const item of combinedRaw) {
    if (!item) continue;
    const key = String(item.id || item.code || '').trim();
    if (!key) continue;

    const existing = dedupedMap.get(key);
    if (!existing) {
      dedupedMap.set(key, item);
    } else {
      const existingTs = getOrderTimestampMs(existing) ?? 0;
      const candidateTs = getOrderTimestampMs(item) ?? 0;
      if (candidateTs >= existingTs) {
        dedupedMap.set(key, item);
      }
    }
  }

  // 2. Filter strictly within the selected period's local timezone start/end bounds
  const { startMs, endMs } = getLocalPeriodBounds(period, refDate);
  const filteredOrders = Array.from(dedupedMap.values())
    .filter((order) => {
      const ts = getOrderTimestampMs(order);
      return ts !== null && ts >= startMs && ts <= endMs;
    })
    .sort((a, b) => (getOrderTimestampMs(b) ?? 0) - (getOrderTimestampMs(a) ?? 0));

  // 3. Dynamically recalculate 100% gross, 15% commission, and 85% net
  const deliveredOrdersCount = filteredOrders.length;
  const grossEarnings = filteredOrders.reduce(
    (sum, order) => sum + roundToThousandVnd(order.grossFee),
    0,
  );
  const platformFee = roundToThousandVnd(grossEarnings * 0.15);
  const netEarnings = grossEarnings - platformFee;

  return {
    deliveredOrdersCount,
    grossEarnings,
    commissionRate: 15,
    platformFee,
    netEarnings,
    ordersBreakdown: filteredOrders,
  };
}
