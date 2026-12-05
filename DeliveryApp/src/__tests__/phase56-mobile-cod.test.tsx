import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { getOrderDriverCollectAmount } from '../types/mobile';
import {
  buildPodCompletionMessage,
  formatCodDiscrepancy,
  getCodSettlementStatusMeta,
  normalizeDriverCodSummary,
  validateEndShiftSubmission,
  type DriverCodSummary,
} from '../utils/codUtils';
import { HomeScreen } from '../screens/tabs/HomeScreen';
import { EndShiftModal } from '../screens/modals/EndShiftModal';
import { ShiftHistoryScreen } from '../screens/tasks/ShiftHistoryScreen';
import { ToastProvider } from '../context/ToastContext';
import * as api from '../lib/api';

// ─── Shared Mocks for Component Behavior Tests ────────────────────────────────

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockRefreshShift = jest.fn(() => Promise.resolve());
const mockRefreshRoute = jest.fn(() => Promise.resolve());
const mockSetDriver = jest.fn();
const mockSetShift = jest.fn();
const mockRefreshDriverProfile = jest.fn(() => Promise.resolve());

let mockShiftSummary: DriverCodSummary | null = null;
let mockStops: any[] = [];
let mockShift: any = null;

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    setParams: jest.fn(),
  }),
  useFocusEffect: (cb: () => void) => {
    const ReactRef = require('react');
    ReactRef.useEffect(() => {
      cb();
    }, [cb]);
  },
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactRef = require('react');
  return {
    SafeAreaView: ({ children }: any) => ReactRef.createElement('SafeAreaView', null, children),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('../services/LocationService', () => ({
  stopTracking: jest.fn(() => Promise.resolve()),
}));

jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    token: 'driver-jwt-token',
    user: { id: 'driver-1', fullName: 'Ngô Văn Tài' },
    driverProfile: {
      userId: 'driver-1',
      licensePlate: '51A-12345',
      vehicleType: 'MOTORBIKE',
      currentShiftStatus: 'ONLINE_READY',
    },
    isLoadingDriver: false,
    toggleShiftStatus: jest.fn(() => Promise.resolve()),
    refreshDriverProfile: mockRefreshDriverProfile,
    logout: jest.fn(() => Promise.resolve()),
  }),
}));

jest.mock('../context/AppContext', () => ({
  useAppContext: () => ({
    driver: { user_id: 'driver-1', name: 'Ngô Văn Tài', current_shift_status: 'ONLINE_READY' },
    shift: mockShift,
    shiftSummary: mockShiftSummary,
    route: null,
    stops: mockStops,
    pickupTasks: [],
    activePickupCount: 0,
    polylineCoords: [],
    isLoadingRoute: false,
    isLoadingPickups: false,
    refreshRoute: mockRefreshRoute,
    refreshPickups: jest.fn(() => Promise.resolve()),
    refreshShift: mockRefreshShift,
    setDriver: mockSetDriver,
    setShift: mockSetShift,
    setStops: jest.fn(),
    updateStopStatus: jest.fn(),
    markStopArrived: jest.fn(),
  }),
}));

jest.mock('../lib/api', () => ({
  fetchDriverEarningsApi: jest.fn(() => Promise.resolve({ success: true, data: null })),
  fetchShiftSummaryApi: jest.fn(),
  closeShiftApi: jest.fn(),
  fetchShiftHistoryApi: jest.fn(),
  isApiError: jest.fn((err: any) => Boolean(err?.isApiError)),
}));

describe('Phase 5.6 — Mobile COD Accounting, EndShift Submission & Shortfall Visibility', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockShiftSummary = null;
    mockStops = [];
    mockShift = {
      id: 'shift-real-1',
      driver_id: 'driver-1',
      start_time: '2026-12-05T01:00:00.000Z',
      end_time: null,
      status: 'OPEN',
      cod_collected: 500000,
      cod_submitted: 0,
    };
  });

  // 1 & 2. COD Summary displays all 6 Backend fields and NEVER sums s.order.cod_amount
  test('1-2. HomeScreen displays all 6 authoritative Backend COD Summary fields and ignores inflated stop cod_amount', async () => {
    mockShiftSummary = {
      expectedCodAmount: 530000,
      collectedCodAmount: 500000,
      submittedCodAmount: 450000,
      discrepancyAmount: 50000,
      podShortfallAmount: 30000,
      shortfallOrdersCount: 1,
      pendingCodAmount: 50000,
      assignedOrdersCount: 2,
      deliveredOrdersCount: 2,
      failedOrdersCount: 0,
    };

    // Intentionally put mismatched cod_amount (999,000) on completed stops to prove HomeScreen does NOT sum order.cod_amount
    mockStops = [
      {
        id: 'stop-1',
        status: 'COMPLETED',
        order: { id: 'o-1', code: 'ORD-1', cod_amount: 999000 },
      },
    ];

    const screen = await render(
      <ToastProvider>
        <HomeScreen />
      </ToastProvider>,
    );

    expect(screen.getByTestId('cod-summary-expected').props.children).toBe('530.000 ₫');
    expect(screen.getByTestId('cod-summary-collected').props.children).toBe('500.000 ₫');
    expect(screen.getByTestId('cod-summary-submitted').props.children).toBe('450.000 ₫');
    expect(screen.getByTestId('cod-summary-discrepancy').props.children).toBe('Thiếu -₫50.000');
    expect(screen.getByTestId('cod-summary-pod-shortfall').props.children).toBe('-30.000 ₫');
    expect(screen.getByTestId('cod-summary-shortfall-count').props.children).toBe('1 đơn');
    expect(screen.getByTestId('home-shortfall-warning')).toBeTruthy();
    expect(screen.queryByText(/999\.000/)).toBeNull();
  });

  // 3 & 4. Driver collect amount for SENDER vs RECEIVER
  test('3-4. getOrderDriverCollectAmount returns exact amount for SENDER and RECEIVER orders', () => {
    // SENDER pays shipping: driverCollectAmount === codAmount
    expect(
      getOrderDriverCollectAmount({
        cod_amount: 250000,
        driver_collect_amount: 250000,
      }),
    ).toBe(250000);

    // RECEIVER pays shipping: driverCollectAmount === codAmount + deliveryFee + insuranceFee
    expect(
      getOrderDriverCollectAmount({
        cod_amount: 300000,
        driver_collect_amount: 330000,
      }),
    ).toBe(330000);

    // Zero-COD prepaid SENDER order: driverCollectAmount === 0
    expect(
      getOrderDriverCollectAmount({
        cod_amount: 0,
        driver_collect_amount: 0,
      }),
    ).toBe(0);
  });

  // 5. EndShift blocks submission when discrepancy !== 0 and reason is missing/too short
  test('5. EndShiftModal blocks submission when shiftDiscrepancy != 0 and reason is empty or too short', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (api.fetchShiftSummaryApi as jest.Mock).mockResolvedValue({
      shiftStatus: 'ONLINE_READY',
      activeShift: {
        id: 'shift-real-1',
        driverId: 'driver-1',
        startTime: '2026-12-05T01:00:00.000Z',
        endTime: null,
        status: 'OPEN',
        startingCashCod: 0,
        codCollected: 500000,
        codSubmitted: 0,
      },
      assignedOrdersCount: 2,
      deliveredOrdersCount: 2,
      failedOrdersCount: 0,
      pendingCodAmount: 500000,
      expectedCodAmount: 530000,
      collectedCodAmount: 500000,
      submittedCodAmount: 0,
      discrepancyAmount: 500000,
      podShortfallAmount: 30000,
      shortfallOrdersCount: 1,
    });

    const screen = await render(
      <ToastProvider>
        <EndShiftModal />
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('endshift-expected-cod').props.children).toBe('530.000 ₫');
      expect(screen.getByTestId('endshift-collected-cod').props.children).toBe('500.000 ₫');
      expect(screen.getByTestId('endshift-shortfall-banner')).toBeTruthy();
    });

    // Enter deficient submitted amount (450,000 vs 500,000 collected => deficit 50,000) without notes
    await fireEvent.changeText(screen.getByTestId('input-cod-submitted'), '450000');
    expect(screen.getByTestId('endshift-discrepancy-badge')).toBeTruthy();
    expect(screen.getAllByText(/Thiếu -₫50\.000/).length).toBeGreaterThanOrEqual(1);

    await fireEvent.press(screen.getByTestId('btn-confirm-close-shift'));

    expect(screen.getByTestId('endshift-validation-error')).toBeTruthy();
    expect(api.closeShiftApi).not.toHaveBeenCalled();

    // Enter too-short reason (< 5 chars) -> still blocked
    await fireEvent.changeText(screen.getByTestId('input-shift-notes'), '123');
    await fireEvent.press(screen.getByTestId('btn-confirm-close-shift'));
    expect(api.closeShiftApi).not.toHaveBeenCalled();

    alertSpy.mockRestore();
  });

  // 6. EndShift allows submission when discrepancy === 0 without requiring notes
  test('6. EndShiftModal submits directly when shiftDiscrepancy === 0 even without notes', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (api.fetchShiftSummaryApi as jest.Mock).mockResolvedValue({
      shiftStatus: 'ONLINE_READY',
      activeShift: {
        id: 'shift-real-1',
        driverId: 'driver-1',
        startTime: '2026-12-05T01:00:00.000Z',
        endTime: null,
        status: 'OPEN',
        startingCashCod: 0,
        codCollected: 500000,
        codSubmitted: 0,
      },
      assignedOrdersCount: 2,
      deliveredOrdersCount: 2,
      failedOrdersCount: 0,
      pendingCodAmount: 500000,
      expectedCodAmount: 500000,
      collectedCodAmount: 500000,
      submittedCodAmount: 0,
      discrepancyAmount: 500000,
      podShortfallAmount: 0,
      shortfallOrdersCount: 0,
    });
    (api.closeShiftApi as jest.Mock).mockResolvedValue({
      success: true,
      message: 'Đóng ca thành công',
      shift: { id: 'shift-real-1', driverId: 'driver-1', status: 'PENDING_SETTLEMENT' },
      summary: { codCollected: 500000, codSubmitted: 500000, codDifference: 0 },
    });

    const screen = await render(
      <ToastProvider>
        <EndShiftModal />
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('endshift-collected-cod').props.children).toBe('500.000 ₫');
    });

    await fireEvent.changeText(screen.getByTestId('input-cod-submitted'), '500000');
    await fireEvent.press(screen.getByTestId('btn-confirm-close-shift'));

    await waitFor(() => {
      expect(api.closeShiftApi).toHaveBeenCalledTimes(1);
      expect(api.closeShiftApi).toHaveBeenCalledWith('shift-real-1', 500000, '', 'driver-jwt-token');
    });

    alertSpy.mockRestore();
  });

  // 7. EndShift double-submit protection
  test('7. EndShiftModal prevents double-submit while closeShiftApi is in-flight', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let resolveClose: ((v: any) => void) | null = null;
    (api.fetchShiftSummaryApi as jest.Mock).mockResolvedValue({
      shiftStatus: 'ONLINE_READY',
      activeShift: {
        id: 'shift-real-1',
        driverId: 'driver-1',
        startTime: '2026-12-05T01:00:00.000Z',
        endTime: null,
        status: 'OPEN',
        startingCashCod: 0,
        codCollected: 200000,
        codSubmitted: 0,
      },
      assignedOrdersCount: 1,
      deliveredOrdersCount: 1,
      failedOrdersCount: 0,
      pendingCodAmount: 200000,
      expectedCodAmount: 200000,
      collectedCodAmount: 200000,
      submittedCodAmount: 0,
      discrepancyAmount: 200000,
      podShortfallAmount: 0,
      shortfallOrdersCount: 0,
    });
    (api.closeShiftApi as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveClose = resolve;
        }),
    );

    const screen = await render(
      <ToastProvider>
        <EndShiftModal />
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('endshift-collected-cod').props.children).toBe('200.000 ₫');
    });

    await fireEvent.changeText(screen.getByTestId('input-cod-submitted'), '200000');
    const submitBtn = screen.getByTestId('btn-confirm-close-shift');

    // Press twice rapidly while request is pending
    await fireEvent.press(submitBtn);
    await fireEvent.press(submitBtn);

    expect(api.closeShiftApi).toHaveBeenCalledTimes(1);

    resolveClose!({
      success: true,
      message: 'OK',
      shift: { id: 'shift-real-1', driverId: 'driver-1', status: 'PENDING_SETTLEMENT' },
      summary: { codCollected: 200000, codSubmitted: 200000, codDifference: 0 },
    });

    await waitFor(() => {
      expect(mockRefreshShift).toHaveBeenCalled();
    });

    alertSpy.mockRestore();
  });

  // 8. Discrepancy sign convention across formatCodDiscrepancy & ShiftHistoryScreen
  test('8. Discrepancy sign convention renders Thiếu -₫X for codDifference > 0 and Dư +₫X for codDifference < 0', async () => {
    const deficit = formatCodDiscrepancy(50000);
    expect(deficit.kind).toBe('DEFICIT');
    expect(deficit.label).toBe('Thiếu -₫50.000');
    expect(deficit.color).toBe('#DC2626');

    const surplus = formatCodDiscrepancy(-20000);
    expect(surplus.kind).toBe('SURPLUS');
    expect(surplus.label).toBe('Dư +₫20.000');
    expect(surplus.color).toBe('#2563EB');

    const match = formatCodDiscrepancy(0);
    expect(match.kind).toBe('MATCH');
    expect(match.label).toBe('0 ₫ (Khớp)');

    // Verify ShiftHistoryScreen renders consistent sign labels
    (api.fetchShiftHistoryApi as jest.Mock).mockResolvedValue({
      success: true,
      total: 2,
      page: 1,
      items: [
        {
          id: 'sh-1',
          startTime: '2026-12-05T01:00:00.000Z',
          endTime: '2026-12-05T08:00:00.000Z',
          status: 'PENDING_SETTLEMENT',
          startingCashCod: 0,
          codCollected: 500000,
          codSubmitted: 450000,
          codDifference: 50000,
          reconciledAt: null,
          createdAt: '2026-12-05T01:00:00.000Z',
        },
        {
          id: 'sh-2',
          startTime: '2026-12-04T01:00:00.000Z',
          endTime: '2026-12-04T08:00:00.000Z',
          status: 'CLOSED',
          startingCashCod: 0,
          codCollected: 300000,
          codSubmitted: 320000,
          codDifference: -20000,
          reconciledAt: '2026-12-04T09:00:00.000Z',
          createdAt: '2026-12-04T01:00:00.000Z',
        },
      ],
    });

    const historyScreen = await render(<ShiftHistoryScreen />);
    await waitFor(() => {
      expect(historyScreen.getByText('Thiếu -₫50.000')).toBeTruthy();
      expect(historyScreen.getByText('Dư +₫20.000')).toBeTruthy();
    });
  });

  // 9 & 10. Shortfall badge metadata, validation helper & POD completion shortfall alert
  test('9-10. POD Shortfall alert clearly explains SHORTFALL_PENDING_REVIEW and settlement status metadata', () => {
    const sfMeta = getCodSettlementStatusMeta('SHORTFALL_PENDING_REVIEW');
    expect(sfMeta?.isShortfall).toBe(true);
    expect(sfMeta?.label).toContain('Thiếu COD');

    const shortfallNotice = buildPodCompletionMessage({
      orderCode: 'ORD-SF-01',
      collectedAmount: 300000,
      expectedAmount: 330000,
      codSettlementStatus: 'SHORTFALL_PENDING_REVIEW',
      shortfallAmount: 30000,
    });
    expect(shortfallNotice.isShortfall).toBe(true);
    expect(shortfallNotice.alertTitle).toContain('thiếu COD');
    expect(shortfallNotice.alertMessage).toContain('SHORTFALL_PENDING_REVIEW');
    expect(shortfallNotice.alertMessage).toContain('30.000 ₫');

    const fullNotice = buildPodCompletionMessage({
      orderCode: 'ORD-OK-01',
      collectedAmount: 330000,
      expectedAmount: 330000,
      codSettlementStatus: 'COLLECTED_BY_DRIVER',
      shortfallAmount: 0,
    });
    expect(fullNotice.isShortfall).toBe(false);
    expect(fullNotice.alertMessage).not.toContain('SHORTFALL_PENDING_REVIEW');

    // Pure validation & normalization checks
    expect(
      validateEndShiftSubmission({ hasEnteredCod: true, shiftDiscrepancy: 0, notes: '' }).valid,
    ).toBe(true);
    expect(
      validateEndShiftSubmission({ hasEnteredCod: true, shiftDiscrepancy: 50000, notes: '' }).valid,
    ).toBe(false);
    expect(
      validateEndShiftSubmission({
        hasEnteredCod: true,
        shiftDiscrepancy: 50000,
        notes: 'Khách thiếu tiền lẻ đã báo thủ quỹ',
      }).valid,
    ).toBe(true);

    const normalized = normalizeDriverCodSummary({
      shiftStatus: 'ONLINE_READY',
      activeShift: null,
      assignedOrdersCount: 3,
      deliveredOrdersCount: 2,
      failedOrdersCount: 1,
      pendingCodAmount: 500000,
      expectedCodAmount: 530000,
      collectedCodAmount: 500000,
      submittedCodAmount: 0,
      discrepancyAmount: 500000,
      podShortfallAmount: 30000,
      shortfallOrdersCount: 1,
    });
    expect(normalized.expectedCodAmount).toBe(530000);
    expect(normalized.collectedCodAmount).toBe(500000);
    expect(normalized.podShortfallAmount).toBe(30000);
    expect(normalized.shortfallOrdersCount).toBe(1);
  });
});
