export type Driver = {
  user_id: string;
  name: string;
  license_plate: string;
  vehicle_type: string;
  max_weight_kg: number;
  max_volume_m3: number;
  current_shift_status: 'OFFLINE' | 'ONLINE_READY' | 'BUSY';
};

export type Shift = {
  id: string;
  driver_id: string;
  start_time: string; // ISO String
  end_time: string | null; // ISO String or null if active
  status: 'OPEN' | 'PENDING_SETTLEMENT' | 'CLOSED';
  cod_collected: number;
  cod_submitted: number;
};

export type Route = {
  id: string;
  driver_id: string;
  route_date: string;
  total_distance_km: number;
  total_estimated_time_min: number;
  status: 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED';
  polyline: string; // Mocked for now
};

export type FeePayer = 'SENDER' | 'RECEIVER';

export type PickupTaskStatus =
  | 'ASSIGNED'
  | 'PICKING_UP'
  | 'PICKED_UP'
  | 'HANDOVER_PENDING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export type PickupTaskItem = {
  id: string;
  orderId: string;
  activeOrderId: string | null;
  driverId: string;
  targetHubId: string;
  status: PickupTaskStatus;
  pickupPhotoUrl: string | null;
  failureReason: string | null;
  assignedAt: string;
  startedAt: string | null;
  pickedUpAt: string | null;
  handedOverAt: string | null;
  completedAt: string | null;
  order: {
    id: string;
    code: string;
    status: string;
    pickupMethod: string;
    serviceType: string;
    feePayer: FeePayer;
    senderName: string | null;
    senderPhone: string | null;
    pickupAddress: string | null;
    pickupLatitude: number | null;
    pickupLongitude: number | null;
    receiverName: string;
    receiverPhone: string;
    deliveryAddress: string;
    itemName: string | null;
    weightKg: number;
    volumeM3?: number;
    codAmount: number;
    deliveryFee: number;
    insuranceFee: number;
    driverCollectAmount: number;
    notes: string | null;
  } | null;
  targetHub: {
    id: string;
    name: string;
    address: string;
    latitude: number;
    longitude: number;
  } | null;
};

export type Order = {
  id: string;
  code: string;
  receiver_name: string;
  receiver_phone: string;
  delivery_address: string;
  lat: number;
  lng: number;
  cod_amount: number;
  delivery_fee?: number;
  insurance_fee?: number;
  fee_payer?: FeePayer;
  driver_collect_amount?: number;
  cod_settlement_status?: string;
  shortfall_amount?: number;
  weight_kg?: number;
  volume_m3?: number;
  shop_name?: string | null;
  sender_name?: string | null;
  sender_phone?: string | null;
  pickup_address?: string | null;
  service_type?: string | null;
  pickup_method?: string | null;
  declared_value?: number;
  notes?: string | null;
  item_name?: string | null;
  status: 'PENDING' | 'DELIVERED' | 'FAILED' | 'RESCHEDULED' | 'IN_TRANSIT';
  rescheduled_date?: string | null;
  failure_reason?: string | null;
  confirmed_at?: string | null;
};

/**
 * Computes the exact cash amount the driver must collect at POD.
 * Trusts backend-provided `driver_collect_amount`; safely falls back to `cod_amount` (never NaN).
 */
export function getOrderDriverCollectAmount(
  order?: {
    cod_amount?: number | null;
    driver_collect_amount?: number | null;
  } | null,
): number {
  if (!order) return 0;
  const backendVal = Number(order.driver_collect_amount);
  if (
    order.driver_collect_amount !== undefined &&
    order.driver_collect_amount !== null &&
    Number.isFinite(backendVal) &&
    backendVal >= 0
  ) {
    return backendVal;
  }
  const fallbackCod = Number(order.cod_amount);
  return Number.isFinite(fallbackCod) && fallbackCod >= 0 ? fallbackCod : 0;
}

export type PickupActionType = 'START' | 'PICKED_UP' | 'HANDOVER_HUB' | 'FAIL';

/**
 * Canonical allowed Driver actions for each of the 7 frozen PickupTaskStatus states.
 */
export function getPickupTaskAvailableActions(status: PickupTaskStatus): PickupActionType[] {
  switch (status) {
    case 'ASSIGNED':
      return ['START', 'FAIL'];
    case 'PICKING_UP':
      return ['PICKED_UP', 'FAIL'];
    case 'PICKED_UP':
      return ['HANDOVER_HUB'];
    case 'HANDOVER_PENDING':
    case 'COMPLETED':
    case 'FAILED':
    case 'CANCELLED':
    default:
      return [];
  }
}

export type Stop = {
  id: string;
  route_id: string;
  order_id: string;
  sequence_no: number;
  arrived_at: string | null; // ISO String
  status: 'PENDING' | 'ARRIVED' | 'COMPLETED' | 'FAILED' | 'SKIPPED';
  order: Order; // Populated for convenience in mock state
  rescheduled_date?: string | null;
  failure_reason?: string | null;
  confirmed_at?: string | null;
  pod?: ProofOfDelivery | null;
};

export type ProofOfDelivery = {
  stop_id: string;
  photo_url: string | null;
  cod_collected: number;
  failure_reason: string | null;
  rescheduled_date: string | null;
  confirmed_at: string;
};

export type StopLockCandidate = {
  status?: string;
  rescheduled_date?: string | null;
  failure_reason?: string | null;
  order?: {
    status?: string;
    rescheduled_date?: string | null;
    failure_reason?: string | null;
  } | null;
  pod?: {
    rescheduled_date?: string | null;
  } | null;
};

/**
 * Returns the future scheduled timestamp (ms) if a stop has a valid `rescheduled_date`
 * in the future (`now < rescheduleTime`), or `null` otherwise.
 */
export function getFutureRescheduleTime(
  stop: StopLockCandidate,
  now: number = Date.now(),
): number | null {
  if (stop.status === 'ARRIVED' || stop.status === 'COMPLETED') {
    return null;
  }

  const rawRescheduleDate =
    stop.rescheduled_date || stop.order?.rescheduled_date || stop.pod?.rescheduled_date;

  if (!rawRescheduleDate) {
    return null;
  }

  const rescheduleTime = new Date(rawRescheduleDate).getTime();
  if (!Number.isFinite(rescheduleTime)) {
    return null;
  }

  return now < rescheduleTime ? rescheduleTime : null;
}

/**
 * Kiểm tra điều kiện khóa tính năng dẫn đường (Chỉ đường / Bắt đầu di chuyển).
 *
 * 1. Đã đến nơi (ARRIVED): MỞ KHÓA (false).
 * 2. Đã giao thành công (stop.status === 'COMPLETED'): LUÔN DISABLE (true).
 * 3. Có lịch hẹn giao lại cụ thể (`rescheduled_date`):
 *    - CHƯA ĐẾN giờ hẹn (now < rescheduleTime): DISABLE (true).
 *    - ĐÃ ĐẾN hoặc QUA giờ hẹn (now >= rescheduleTime): MỞ KHÓA LẠI (false).
 * 4. Điểm dừng đang chờ giao trên tuyến hiện tại (stop.status === 'PENDING' không có giờ hẹn tương lai):
 *    - LUÔN MỞ KHÓA (false) kể cả khi `order.status` còn lưu trạng thái lịch sử cũ.
 * 5. Giao thất bại hoặc bỏ qua trên tuyến hiện tại (FAILED / SKIPPED không đến giờ hẹn): DISABLE (true).
 */
export function isNavigationDisabled(
  stop: StopLockCandidate,
  now: number = Date.now(),
): boolean {
  if (stop.status === 'ARRIVED') {
    return false;
  }

  if (stop.status === 'COMPLETED') {
    return true;
  }

  const rawRescheduleDate =
    stop.rescheduled_date || stop.order?.rescheduled_date || stop.pod?.rescheduled_date;

  if (rawRescheduleDate) {
    const rescheduleTime = new Date(rawRescheduleDate).getTime();
    if (Number.isFinite(rescheduleTime)) {
      return now < rescheduleTime;
    }
  }

  // Active pending stop on the current route (with no future reschedule lock) is always navigable
  if (stop.status === 'PENDING') {
    return false;
  }

  if (stop.status === 'FAILED' || stop.status === 'SKIPPED') {
    return true;
  }

  // Fallback when stop.status is not provided
  if (!stop.status) {
    if (stop.order?.status === 'DELIVERED' || stop.order?.status === 'FAILED') {
      return true;
    }
  }

  return false;
}
