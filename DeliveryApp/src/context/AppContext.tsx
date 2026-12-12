import React, { createContext, useContext, useState, ReactNode, useEffect, useCallback, useMemo } from 'react';
import { Driver, Shift, Route, Stop, PickupTaskItem } from '../types/mobile';
import { MOCK_DRIVER } from '../data/mockDriverData';
import {
  fetchDriverRoute,
  fetchShiftSummaryApi,
  fetchDriverPickupsApi,
  resolveMediaUrl,
} from '../lib/api';
import { DriverCodSummary, normalizeDriverCodSummary } from '../utils/codUtils';
import { useAuth } from './AuthContext';

// Default fallback driver ID from init.sql seed data (Ngô Văn Tài)
const ACTIVE_DRIVER_ID = 'u0000000-0000-0000-0000-000000000101';

type AppContextType = {
  driver: Driver;
  shift: Shift | null;
  shiftSummary: DriverCodSummary | null;
  route: Route | null;
  stops: Stop[];
  pickupTasks: PickupTaskItem[];
  activePickupCount: number;
  polylineCoords: [number, number][];
  isLoadingRoute: boolean;
  isLoadingPickups: boolean;
  refreshRoute: (overrideDriverId?: string) => Promise<void>;
  refreshPickups: () => Promise<void>;
  refreshShift: () => Promise<void>;
  setDriver: React.Dispatch<React.SetStateAction<Driver>>;
  setShift: React.Dispatch<React.SetStateAction<Shift | null>>;
  setStops: React.Dispatch<React.SetStateAction<Stop[]>>;
  updateStopStatus: (stopId: string, status: Stop['status'], codCollected?: number) => void;
  markStopArrived: (stopId: string) => void;
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider = ({ children }: { children: ReactNode }) => {
  const { user, token } = useAuth();
  const [driver, setDriver] = useState<Driver>(MOCK_DRIVER);
  const [shift, setShift] = useState<Shift | null>(null);
  const [shiftSummary, setShiftSummary] = useState<DriverCodSummary | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [stops, setStops] = useState<Stop[]>([]);
  const [pickupTasks, setPickupTasks] = useState<PickupTaskItem[]>([]);
  const [activePickupCount, setActivePickupCount] = useState(0);
  const [polylineCoords, setPolylineCoords] = useState<[number, number][]>([]);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [isLoadingPickups, setIsLoadingPickups] = useState(false);

  const refreshRoute = useCallback(async (overrideDriverId?: string) => {
    if (!overrideDriverId && (!token || !user?.id)) {
      setRoute(null);
      setStops([]);
      setPolylineCoords([]);
      return;
    }
    const driverId = overrideDriverId || user?.id || ACTIVE_DRIVER_ID;
    setIsLoadingRoute(true);
    try {
      const data = await fetchDriverRoute(driverId, token || undefined);
      if (data && data.success && data.route) {
        const routeData = data.route;
        const rawStops = Array.isArray(data.stops) ? data.stops : [];
        const mappedStops: Stop[] = rawStops.map((s, idx) => {
          const rawOrder = s?.order;
          const pod = s?.pod;
          const rescheduledDate =
            s?.rescheduledDate || rawOrder?.rescheduledDate || pod?.rescheduledDate || null;
          const failureReason =
            s?.failureReason || rawOrder?.failureReason || pod?.failureReason || null;
          const confirmedAt =
            s?.confirmedAt || rawOrder?.confirmedAt || pod?.confirmedAt || null;

          const rawStatus = rawOrder?.status;
          const stopStatus = (s?.status || 'PENDING') as Stop['status'];
          let finalOrderStatus: Stop['order']['status'] = 'PENDING';
          if ((stopStatus === 'PENDING' || stopStatus === 'ARRIVED') && !rescheduledDate) {
            finalOrderStatus = stopStatus === 'ARRIVED' ? 'IN_TRANSIT' : 'PENDING';
          } else if (stopStatus === 'COMPLETED' || rawStatus === 'DELIVERED') {
            finalOrderStatus = 'DELIVERED';
          } else if (stopStatus === 'FAILED' || rawStatus === 'FAILED') {
            finalOrderStatus = 'FAILED';
          } else if (rawStatus === 'RESCHEDULED' || (stopStatus === 'SKIPPED' && rescheduledDate)) {
            finalOrderStatus = 'RESCHEDULED';
          }

          const rawLat = Number(rawOrder?.lat ?? (rawOrder as any)?.latitude);
          const rawLng = Number(rawOrder?.lng ?? (rawOrder as any)?.longitude);

          return {
            id: s?.id || `stop-${idx}`,
            route_id: s?.routeId || routeData.id,
            order_id: s?.orderId || '',
            sequence_no: typeof s?.sequenceNo === 'number' ? s.sequenceNo : idx + 1,
            arrived_at: s?.arrivedAt || null,
            status: stopStatus,
            rescheduled_date: rescheduledDate,
            failure_reason: failureReason,
            confirmed_at: confirmedAt,
            pod: pod
              ? {
                  stop_id: pod.stopId || s?.id || '',
                  photo_url: resolveMediaUrl(pod.photoUrl),
                  cod_collected: Number(pod.codCollected) || 0,
                  failure_reason: pod.failureReason || null,
                  rescheduled_date: pod.rescheduledDate || null,
                  confirmed_at: pod.confirmedAt || '',
                }
              : null,
            order: {
              id: rawOrder?.id || s?.orderId || '',
              code: rawOrder?.code || `ORD-${idx + 1}`,
              receiver_name: rawOrder?.receiverName || 'Khách hàng',
              receiver_phone: rawOrder?.receiverPhone || '',
              delivery_address: rawOrder?.deliveryAddress || 'Địa chỉ giao hàng',
              lat: Number.isFinite(rawLat) && rawLat !== 0 ? rawLat : 0,
              lng: Number.isFinite(rawLng) && rawLng !== 0 ? rawLng : 0,
              cod_amount: Number(rawOrder?.codAmount) || 0,
              delivery_fee:
                rawOrder?.deliveryFee !== undefined && rawOrder?.deliveryFee !== null
                  ? Number(rawOrder.deliveryFee)
                  : undefined,
              insurance_fee:
                rawOrder?.insuranceFee !== undefined && rawOrder?.insuranceFee !== null
                  ? Number(rawOrder.insuranceFee)
                  : undefined,
              fee_payer: rawOrder?.feePayer,
              driver_collect_amount:
                rawOrder?.driverCollectAmount !== undefined &&
                rawOrder?.driverCollectAmount !== null
                  ? Number(rawOrder.driverCollectAmount)
                  : Number(rawOrder?.codAmount) || 0,
              cod_settlement_status: rawOrder?.codSettlementStatus,
              shortfall_amount:
                rawOrder?.shortfallAmount !== undefined && rawOrder?.shortfallAmount !== null
                  ? Number(rawOrder.shortfallAmount)
                  : 0,
              weight_kg: Number((rawOrder as any)?.weightKg) || undefined,
              volume_m3: Number((rawOrder as any)?.volumeM3) || undefined,
              shop_name:
                (rawOrder as any)?.senderName?.trim() ||
                rawOrder?.customer?.fullName?.trim() ||
                null,
              sender_name:
                (rawOrder as any)?.senderName?.trim() ||
                rawOrder?.customer?.fullName?.trim() ||
                null,
              sender_phone:
                (rawOrder as any)?.senderPhone?.trim() ||
                (rawOrder?.customer as any)?.phone?.trim() ||
                null,
              pickup_address: (rawOrder as any)?.pickupAddress?.trim() || null,
              service_type: (rawOrder as any)?.serviceType || null,
              pickup_method: (rawOrder as any)?.pickupMethod || null,
              declared_value:
                (rawOrder as any)?.declaredValue !== undefined &&
                (rawOrder as any)?.declaredValue !== null
                  ? Number((rawOrder as any).declaredValue)
                  : undefined,
              notes: (rawOrder as any)?.notes?.trim() || null,
              item_name: rawOrder?.itemName?.trim() || null,
              status: finalOrderStatus,
              rescheduled_date: rescheduledDate,
              failure_reason: failureReason,
              confirmed_at: confirmedAt,
            },
          };
        });

        let parsedPolyline: [number, number][] = [];
        if (Array.isArray(data.route.polyline)) {
          parsedPolyline = data.route.polyline as [number, number][];
        } else if (typeof data.route.polyline === 'string') {
          try {
            parsedPolyline = JSON.parse(data.route.polyline);
          } catch {
            parsedPolyline = [];
          }
        }

        const mappedRoute: Route = {
          id: data.route.id,
          driver_id: data.route.driverId,
          route_date: data.route.routeDate || new Date().toISOString().split('T')[0],
          total_distance_km: Number(data.route.totalDistanceKm) || 0,
          total_estimated_time_min: Number(data.route.totalEstimatedTimeMin) || 0,
          status: (data.route.status === 'IN_PROGRESS' ? 'IN_PROGRESS'
            : data.route.status === 'COMPLETED' ? 'COMPLETED'
            : 'ASSIGNED') as Route['status'],
          polyline: JSON.stringify(parsedPolyline),
        };

        const sortedStops = [...mappedStops].sort((a, b) => a.sequence_no - b.sequence_no);

        setRoute(mappedRoute);
        setStops(sortedStops);
        setPolylineCoords(parsedPolyline);
      } else {
        setRoute(null);
        setStops([]);
        setPolylineCoords([]);
      }
    } catch (err) {
      console.warn('[AppContext] refreshRoute failed:', err);
    } finally {
      setIsLoadingRoute(false);
    }
  }, [user?.id, token]);

  const refreshPickups = useCallback(async () => {
    if (!token) {
      setPickupTasks([]);
      setActivePickupCount(0);
      return;
    }
    setIsLoadingPickups(true);
    try {
      const res = await fetchDriverPickupsApi(token);
      if (res && res.success && Array.isArray(res.data)) {
        setPickupTasks(res.data);
        setActivePickupCount(Number(res.activeCount) || 0);
      } else {
        setPickupTasks([]);
        setActivePickupCount(0);
      }
    } catch (err) {
      console.warn('[AppContext] refreshPickups failed:', err);
    } finally {
      setIsLoadingPickups(false);
    }
  }, [token]);

  // Fetch route and active shift when user or token changes
  const refreshShift = useCallback(async () => {
    if (!token) {
      setShift(null);
      setShiftSummary(null);
      return;
    }
    try {
      const summary = await fetchShiftSummaryApi(token);
      const normalized = normalizeDriverCodSummary(summary);
      setShiftSummary(normalized);
      if (summary?.activeShift) {
        setShift({
          id: summary.activeShift.id,
          driver_id: summary.activeShift.driverId,
          start_time: summary.activeShift.startTime,
          end_time: summary.activeShift.endTime,
          status: summary.activeShift.status as Shift['status'],
          cod_collected: normalized.collectedCodAmount,
          cod_submitted: normalized.submittedCodAmount,
        });
      } else {
        setShift(null);
      }
    } catch (err) {
      console.warn('[AppContext] refreshShift failed:', err);
    }
  }, [token]);

  useEffect(() => {
    refreshRoute();
    refreshPickups();
    refreshShift();
  }, [refreshRoute, refreshPickups, refreshShift]);

  const updateStopStatus = useCallback(
    (stopId: string, status: Stop['status'], codCollected?: number) => {
      setStops((prevStops) =>
        prevStops.map((stop) => {
          if (stop.id === stopId) {
            const updatedStop = { ...stop, status };
            if (status === 'COMPLETED') {
              updatedStop.order = { ...stop.order, status: 'DELIVERED' };
            } else if (status === 'FAILED') {
              updatedStop.order = { ...stop.order, status: 'FAILED' };
            }
            return updatedStop;
          }
          return stop;
        }),
      );
      if (codCollected) {
        setShift((prevShift) => {
          if (!prevShift) return prevShift;
          return {
            ...prevShift,
            cod_collected: prevShift.cod_collected + codCollected,
          };
        });
      }
    },
    [],
  );

  const markStopArrived = useCallback((stopId: string) => {
    setStops((prevStops) =>
      prevStops.map((stop) =>
        stop.id === stopId
          ? {
              ...stop,
              arrived_at: new Date().toISOString(),
              status: 'ARRIVED',
              rescheduled_date: null,
              order: stop.order
                ? {
                    ...stop.order,
                    status: 'IN_TRANSIT',
                    rescheduled_date: null,
                  }
                : stop.order,
            }
          : stop,
      ),
    );
  }, []);

  const contextValue = useMemo<AppContextType>(
    () => ({
      driver,
      shift,
      shiftSummary,
      route,
      stops,
      pickupTasks,
      activePickupCount,
      polylineCoords,
      isLoadingRoute,
      isLoadingPickups,
      refreshRoute,
      refreshPickups,
      refreshShift,
      setDriver,
      setShift,
      setStops,
      updateStopStatus,
      markStopArrived,
    }),
    [
      driver,
      shift,
      shiftSummary,
      route,
      stops,
      pickupTasks,
      activePickupCount,
      polylineCoords,
      isLoadingRoute,
      isLoadingPickups,
      refreshRoute,
      refreshPickups,
      refreshShift,
      updateStopStatus,
      markStopArrived,
    ],
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
};

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
};
