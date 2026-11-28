import { computePeriodEarnings } from '../utils/earnings';
import { ApiDriverEarningsResponse } from '../lib/api';

describe('computePeriodEarnings deduplication & local period filtering', () => {
  // Reference date: Friday, 2026-11-27 11:30:00 local time
  const refDate = new Date(2026, 10, 27, 11, 30, 0, 0);

  const todayOrder = {
    id: 'ord-20261127-0001',
    code: 'ORD-20261127-0001',
    completedAt: new Date(2026, 10, 27, 9, 15, 0).toISOString(),
    weightKg: 3,
    codAmount: 200000,
    deliveryAddress: '12 Nguyen Van Bao, Go Vap',
    grossFee: 30000,
    commissionRate: 15,
    platformFee: 5000,
    netIncome: 25000,
  };

  const thisWeekOrder = {
    id: 'ord-20261124-0002',
    code: 'ORD-20261124-0002',
    completedAt: new Date(2026, 10, 24, 14, 0, 0).toISOString(), // Tuesday same week
    weightKg: 5,
    codAmount: 0,
    deliveryAddress: '45 Le Duc Tho, Go Vap',
    grossFee: 40000,
    commissionRate: 15,
    platformFee: 6000,
    netIncome: 34000,
  };

  const thisMonthEarlierOrder = {
    id: 'ord-20261105-0003',
    code: 'ORD-20261105-0003',
    completedAt: new Date(2026, 10, 5, 16, 20, 0).toISOString(), // Nov 5 (same month, earlier week)
    weightKg: 2,
    codAmount: 150000,
    deliveryAddress: '88 Quang Trung, Go Vap',
    grossFee: 25000,
    commissionRate: 15,
    platformFee: 4000,
    netIncome: 21000,
  };

  const staleOctoberDuplicateOrder = {
    id: 'ord-20261017-0461',
    code: 'ORD-20261017-0461',
    completedAt: new Date(2026, 9, 17, 10, 0, 0).toISOString(), // Oct 17 (previous month)
    weightKg: 4,
    codAmount: 500000,
    deliveryAddress: '120 Phan Van Tri, Go Vap',
    grossFee: 35000,
    commissionRate: 15,
    platformFee: 5000,
    netIncome: 30000,
  };

  const mockApiData: ApiDriverEarningsResponse['data'] = {
    day: {
      deliveredOrdersCount: 3,
      grossEarnings: 100000,
      commissionRate: 15,
      platformFee: 15000,
      netEarnings: 85000,
      // Simulate backend returning duplicate IDs and stale October fallback items
      ordersBreakdown: [todayOrder, todayOrder, staleOctoberDuplicateOrder],
    },
    week: {
      deliveredOrdersCount: 4,
      grossEarnings: 140000,
      commissionRate: 15,
      platformFee: 21000,
      netEarnings: 119000,
      ordersBreakdown: [todayOrder, thisWeekOrder, staleOctoberDuplicateOrder, staleOctoberDuplicateOrder],
    },
    month: {
      deliveredOrdersCount: 6,
      grossEarnings: 195000,
      commissionRate: 15,
      platformFee: 29000,
      netEarnings: 166000,
      ordersBreakdown: [
        todayOrder,
        todayOrder,
        thisWeekOrder,
        thisMonthEarlierOrder,
        staleOctoberDuplicateOrder,
        staleOctoberDuplicateOrder,
      ],
    },
  };

  it('deduplicates orders without double-counting and filters accurately by day, week, and month', () => {
    const dayResult = computePeriodEarnings(mockApiData, 'day', refDate);
    expect(dayResult.deliveredOrdersCount).toBe(1);
    expect(dayResult.ordersBreakdown.map((o) => o.id)).toEqual(['ord-20261127-0001']);
    expect(dayResult.grossEarnings).toBe(30000);
    expect(dayResult.platformFee).toBe(5000); // roundToThousand(4500) -> 5000
    expect(dayResult.netEarnings).toBe(25000);

    const weekResult = computePeriodEarnings(mockApiData, 'week', refDate);
    expect(weekResult.deliveredOrdersCount).toBe(2);
    expect(weekResult.ordersBreakdown.map((o) => o.id)).toEqual([
      'ord-20261127-0001',
      'ord-20261124-0002',
    ]);
    expect(weekResult.grossEarnings).toBe(70000);
    expect(weekResult.platformFee).toBe(11000); // roundToThousand(10500) -> 11000
    expect(weekResult.netEarnings).toBe(59000);

    const monthResult = computePeriodEarnings(mockApiData, 'month', refDate);
    expect(monthResult.deliveredOrdersCount).toBe(3);
    expect(monthResult.ordersBreakdown.map((o) => o.id)).toEqual([
      'ord-20261127-0001',
      'ord-20261124-0002',
      'ord-20261105-0003',
    ]);
    expect(monthResult.grossEarnings).toBe(95000);
    expect(monthResult.platformFee).toBe(14000); // roundToThousand(14250) -> 14000
    expect(monthResult.netEarnings).toBe(81000);
  });
});
