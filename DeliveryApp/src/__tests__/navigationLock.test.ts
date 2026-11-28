import { isNavigationDisabled, getFutureRescheduleTime, Stop } from '../types/mobile';

describe('isNavigationDisabled logic', () => {
  const baseStop: Stop = {
    id: 'stop-1',
    route_id: 'route-1',
    order_id: 'order-1',
    sequence_no: 1,
    arrived_at: null,
    status: 'PENDING',
    order: {
      id: 'order-1',
      code: 'ORD-001',
      receiver_name: 'Nguyen Van A',
      receiver_phone: '0901234567',
      delivery_address: '123 Nguyen Trai, Q1',
      lat: 10.762622,
      lng: 106.660172,
      cod_amount: 150000,
      status: 'PENDING',
    },
  };

  it('Case 1: Active pending/arrived stops enable navigation even if order carries stale historical status', () => {
    const pendingStop = { ...baseStop, status: 'PENDING' as const };
    expect(isNavigationDisabled(pendingStop)).toBe(false);

    const arrivedStop = { ...baseStop, status: 'ARRIVED' as const };
    expect(isNavigationDisabled(arrivedStop)).toBe(false);

    // Regression: Stop #11 (stop.status = PENDING, stale order.status = DELIVERED / FAILED / RESCHEDULED without date)
    const pendingWithStaleDeliveredOrder = {
      ...baseStop,
      status: 'PENDING' as const,
      order: { ...baseStop.order, status: 'DELIVERED' as const },
    };
    expect(isNavigationDisabled(pendingWithStaleDeliveredOrder)).toBe(false);

    const pendingWithStaleRescheduledOrder = {
      ...baseStop,
      status: 'PENDING' as const,
      order: { ...baseStop.order, status: 'RESCHEDULED' as const, rescheduled_date: null },
    };
    expect(isNavigationDisabled(pendingWithStaleRescheduledOrder)).toBe(false);
  });

  it('Case 2: Completed stops (COMPLETED) always disable navigation', () => {
    const completedStop = { ...baseStop, status: 'COMPLETED' as const };
    expect(isNavigationDisabled(completedStop)).toBe(true);
  });

  it('Case 3: Failed stops without reschedule always disable navigation', () => {
    const failedStop = {
      ...baseStop,
      status: 'FAILED' as const,
      order: { ...baseStop.order, status: 'FAILED' as const },
      failure_reason: 'Khach khong nghe may 3 lan',
    };
    expect(isNavigationDisabled(failedStop)).toBe(true);
  });

  it('Case 4: Rescheduled stops lock before scheduled time and unlock once time arrives', () => {
    const now = new Date('2026-11-16T10:00:00.000Z').getTime();

    // 4a. Future scheduled time -> DISABLE (true) & returns future timestamp
    const futureDate = '2026-11-16T15:30:00.000Z';
    const futureRescheduledStop = {
      ...baseStop,
      status: 'SKIPPED' as const,
      rescheduled_date: futureDate,
      failure_reason: 'Khach hen chieu giao sau 15h',
      order: {
        ...baseStop.order,
        status: 'RESCHEDULED' as const,
        rescheduled_date: futureDate,
      },
    };
    expect(isNavigationDisabled(futureRescheduledStop, now)).toBe(true);
    expect(getFutureRescheduleTime(futureRescheduledStop, now)).toBe(
      new Date(futureDate).getTime(),
    );

    // 4b. Past scheduled time -> UNLOCK (false)
    const pastDate = '2026-11-16T09:00:00.000Z';
    const pastRescheduledStop = {
      ...baseStop,
      status: 'SKIPPED' as const,
      rescheduled_date: pastDate,
      failure_reason: 'Khach hen sang som giao lai',
      order: {
        ...baseStop.order,
        status: 'RESCHEDULED' as const,
        rescheduled_date: pastDate,
      },
    };
    expect(isNavigationDisabled(pastRescheduledStop, now)).toBe(false);
    expect(getFutureRescheduleTime(pastRescheduledStop, now)).toBeNull();

    // 4c. Exact scheduled time (now == rescheduleTime) -> UNLOCK (false)
    const exactDate = '2026-11-16T10:00:00.000Z';
    const exactRescheduledStop = {
      ...baseStop,
      status: 'SKIPPED' as const,
      rescheduled_date: exactDate,
      order: {
        ...baseStop.order,
        status: 'RESCHEDULED' as const,
        rescheduled_date: exactDate,
      },
    };
    expect(isNavigationDisabled(exactRescheduledStop, now)).toBe(false);
    expect(getFutureRescheduleTime(exactRescheduledStop, now)).toBeNull();
  });
});
