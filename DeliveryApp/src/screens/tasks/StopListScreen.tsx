/**
 * StopListScreen — Frame 17: Stop List Screen (KLTN-78, KLTN-79)
 *
 * Features:
 * - Danh sách card đơn hàng xếp theo thứ tự sequenceNo 1 -> N (sort bản sao, không mutate)
 * - Trạng thái trực quan: Icon + Text + Màu sắc (🟢 Đã giao, 🟠 Chờ giao, 🔵 Đã đến nơi, 🔴 Giao thất bại, ⚪ Bỏ qua)
 * - Tích hợp nút Gọi điện nhanh cho khách (Linking tel:) với validate số & fallback
 * - Tích hợp nút Chỉ đường mở Google Maps ngoài (URL encoded an toàn, native intent + browser fallback)
 * - Thẻ tóm tắt tiến độ giao (Tổng, Chờ giao, Đã xong)
 * - Kéo xuống để làm mới (Pull-to-refresh) & Trạng thái trống (Empty State)
 * - Chuyển sang StopDetail (Task 7.4) khi chạm vào card
 * - Task 9.2: Kết nối Socket.io + theo dõi GPS khi route đang IN_PROGRESS
 */
import React, { useMemo, useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Linking,
  Alert,
  RefreshControl,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Phone,
  Navigation,
  ChevronRight,
  Clock,
  AlertCircle,
  MapPin,
  Banknote,
  Package,
  RotateCcw,
  RefreshCw,
} from 'lucide-react-native';
import { CompositeNavigationProp, useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { COLORS, SIZES, TYPOGRAPHY, COMMON_STYLES } from '../../theme/theme';
import { useAppContext } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import {
  Stop,
  isNavigationDisabled,
  getFutureRescheduleTime,
  getOrderDriverCollectAmount,
} from '../../types/mobile';
import { getCodSettlementStatusMeta, formatVnd } from '../../utils/codUtils';
import { TaskStackParamList } from '../../navigation/TaskStackNavigator';
import { MainTabParamList } from '../../navigation/MainTabNavigator';
import { getQueue } from '../../lib/offlineQueue';
import { PickupTaskListView } from '../../components/tasks/PickupTaskListView';
// Task 9.2: Realtime tracking
import { connectSocket, isSocketConnected } from '../../lib/socketClient';
import { startTracking, stopTracking } from '../../services/LocationService';

type StopListNavProp = CompositeNavigationProp<
  NativeStackNavigationProp<TaskStackParamList, 'StopList'>,
  BottomTabNavigationProp<MainTabParamList>
>;

const formatShortLockTime = (epochMs: number) => {
  const d = new Date(epochMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} ${dd}/${mo}`;
};

const formatCod = (amount?: number) => {
  if (!amount || amount <= 0) return '0 ₫';
  return `${amount.toLocaleString('vi-VN')} ₫`;
};

const formatRescheduleDate = (dateStr?: string | null) => {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    const hours = d.getHours();
    const mins = String(d.getMinutes()).padStart(2, '0');
    if (hours === 0 && mins === '00') {
      return `${day}/${month}/${year}`;
    }
    return `${String(hours).padStart(2, '0')}:${mins} - ${day}/${month}/${year}`;
  } catch {
    return String(dateStr);
  }
};

const getStatusBadge = (item: Stop, futureLockMs: number | null) => {
  const rawRescheduleDate =
    item.rescheduled_date || item.order?.rescheduled_date || item.pod?.rescheduled_date;
  const isRescheduled =
    Boolean(rawRescheduleDate) ||
    (item.status === 'SKIPPED' && !!(item.failure_reason || item.order?.failure_reason));

  if (futureLockMs !== null) {
    return {
      label: `Hẹn giao: ${formatShortLockTime(futureLockMs)}`,
      color: '#D97706',
      bgColor: '#FFFBEB',
      borderColor: '#FDE68A',
      dotColor: '#D97706',
      accentColor: '#D97706',
    };
  }

  if (isRescheduled && item.status !== 'PENDING' && item.status !== 'ARRIVED') {
    return {
      label: 'Hẹn giao lại',
      color: '#D97706',
      bgColor: '#FFFBEB',
      borderColor: '#FDE68A',
      dotColor: '#D97706',
      accentColor: '#D97706',
    };
  }

  switch (item.status) {
    case 'COMPLETED':
      return {
        label: 'Đã giao',
        color: '#059669',
        bgColor: '#ECFDF5',
        borderColor: '#A7F3D0',
        dotColor: '#059669',
        accentColor: '#059669',
      };
    case 'ARRIVED':
      return {
        label: 'Đã đến nơi',
        color: '#2563EB',
        bgColor: '#EFF6FF',
        borderColor: '#BFDBFE',
        dotColor: '#2563EB',
        accentColor: '#2563EB',
      };
    case 'PENDING':
      return {
        label: 'Chờ giao',
        color: '#D97706',
        bgColor: '#FFFBEB',
        borderColor: '#FDE68A',
        dotColor: '#D97706',
        accentColor: item.order?.cod_amount > 0 ? '#D92D20' : '#0F172A',
      };
    case 'FAILED':
      return {
        label: 'Giao thất bại',
        color: '#DC2626',
        bgColor: '#FEF2F2',
        borderColor: '#FECACA',
        dotColor: '#DC2626',
        accentColor: '#DC2626',
      };
    case 'SKIPPED':
      return {
        label: 'Đã bỏ qua',
        color: '#475569',
        bgColor: '#F1F5F9',
        borderColor: '#E2E8F0',
        dotColor: '#94A3B8',
        accentColor: '#94A3B8',
      };
    default:
      return {
        label: 'Chờ giao',
        color: '#D97706',
        bgColor: '#FFFBEB',
        borderColor: '#FDE68A',
        dotColor: '#D97706',
        accentColor: '#0F172A',
      };
  }
};

interface StopListCardProps {
  item: Stop;
  isPendingSync: boolean;
  futureLockMs: number | null;
  isNavDisabled: boolean;
  onPressStop: (stopId: string) => void;
  onCallCustomer: (phone?: string | null, receiverName?: string) => void;
  onNavigateStop: (
    lat?: number | null,
    lng?: number | null,
    address?: string,
    customerName?: string,
    stopId?: string,
    customerPhone?: string,
    orderCode?: string,
  ) => void;
}

const StopListCard = React.memo(function StopListCard({
  item,
  isPendingSync,
  futureLockMs,
  isNavDisabled,
  onPressStop,
  onCallCustomer,
  onNavigateStop,
}: StopListCardProps) {
    const isCompleted = item.status === 'COMPLETED';
    const isFailed = item.status === 'FAILED';
    const rawRescheduleDate =
      item.rescheduled_date || item.order?.rescheduled_date || item.pod?.rescheduled_date;
    const isRescheduled =
      Boolean(rawRescheduleDate) ||
      (item.status === 'SKIPPED' && !!(item.failure_reason || item.order?.failure_reason));
    const isDone = isCompleted || isFailed || futureLockMs !== null;
    const badge = getStatusBadge(item, futureLockMs);
    const collectAmount = getOrderDriverCollectAmount(item.order);
    const hasCod = collectAmount > 0;
    const rescheduleDateText = formatRescheduleDate(rawRescheduleDate);
    const rescheduleReason = item.failure_reason || item.order?.failure_reason;

    return (
      <TouchableOpacity
        style={[
          styles.card,
          { borderLeftColor: badge.accentColor },
          isDone && styles.cardCompleted,
        ]}
        activeOpacity={0.85}
        onPress={() => onPressStop(item.id)}
      >
        {/* ── Card Top: Sequence + Code + Status Badge ── */}
        <View style={styles.cardHeaderRow}>
          <View
            style={[
              styles.sequenceBadge,
              item.status === 'ARRIVED' && styles.sequenceBadgeArrived,
              isCompleted && styles.sequenceBadgeSuccess,
              isFailed && styles.sequenceBadgeFailed,
              isRescheduled && styles.sequenceBadgeRescheduled,
            ]}
          >
            <Text style={styles.sequenceText}>#{item.sequence_no}</Text>
          </View>

          <View style={styles.orderCodeWrapper}>
            <Text style={styles.orderCodeText} numberOfLines={1}>
              {item.order.code || `Đơn hàng #${item.sequence_no}`}
            </Text>
          </View>

          {isPendingSync ? (
            <View style={styles.pendingSyncBadge}>
              <View style={[styles.badgeDot, { backgroundColor: '#D97706' }]} />
              <Text style={styles.pendingSyncText}>Chờ đồng bộ</Text>
            </View>
          ) : (
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: badge.bgColor,
                  borderColor: badge.borderColor,
                },
              ]}
            >
              <View style={[styles.badgeDot, { backgroundColor: badge.dotColor }]} />
              <Text style={[styles.statusBadgeText, { color: badge.color }]}>{badge.label}</Text>
            </View>
          )}
        </View>

        {/* ── Customer Info ── */}
        <View style={styles.cardBody}>
          <View style={styles.customerRow}>
            <Text style={styles.receiverName} numberOfLines={1}>
              {item.order.receiver_name || 'Khách hàng'}
            </Text>
            {item.order.receiver_phone ? (
              <Text style={styles.receiverPhone}>{item.order.receiver_phone}</Text>
            ) : null}
          </View>

          <View style={styles.addressRow}>
            <MapPin color={COLORS.textSecondary} size={15} style={styles.addressIcon} />
            <Text style={styles.addressText} numberOfLines={2}>
              {item.order.delivery_address || 'Địa chỉ chưa cập nhật'}
            </Text>
          </View>

          {isRescheduled ? (
            <View style={styles.rescheduledNoticeBox}>
              <View style={styles.rescheduledNoticeHeader}>
                <Clock color="#D97706" size={13} style={{ marginRight: 6 }} />
                <Text style={styles.rescheduledNoticeTitle}>
                  {rescheduleDateText ? `Hẹn giao lại: ${rescheduleDateText}` : 'Đã hẹn ngày giao lại'}
                </Text>
              </View>
              {rescheduleReason ? (
                <Text style={styles.rescheduledNoticeReason} numberOfLines={2}>
                  Lý do: {rescheduleReason}
                </Text>
              ) : null}
            </View>
          ) : isFailed && rescheduleReason ? (
            <View style={styles.failedNoticeBox}>
              <View style={styles.failedNoticeHeader}>
                <AlertCircle color="#DC2626" size={13} style={{ marginRight: 6 }} />
                <Text style={styles.failedNoticeTitle} numberOfLines={2}>
                  Lý do thất bại: {rescheduleReason}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.metaRow}>
            <View style={styles.metaBadgeGroup}>
              {hasCod ? (
                <View style={styles.codBadge}>
                  <Banknote color="#D92D20" size={14} />
                  <Text style={styles.codBadgeText}>
                    {item.order.fee_payer === 'RECEIVER' ? 'Cần thu' : 'Thu COD'}:{' '}
                    {formatCod(collectAmount)}
                  </Text>
                </View>
              ) : (
                <View style={styles.noCodBadge}>
                  <Text style={styles.noCodBadgeText}>Không thu tiền (0 ₫)</Text>
                </View>
              )}
              {(() => {
                const codMeta = getCodSettlementStatusMeta(item.order.cod_settlement_status);
                const shortfallAmt = Number(item.order.shortfall_amount) || 0;
                if (!codMeta && shortfallAmt <= 0) return null;
                if (codMeta?.isShortfall || shortfallAmt > 0) {
                  return (
                    <View style={styles.shortfallPill} testID={`stop-shortfall-badge-${item.id}`}>
                      <Text style={styles.shortfallPillText}>
                        {shortfallAmt > 0
                          ? `Thiếu COD -${formatVnd(shortfallAmt)}`
                          : 'SHORTFALL_PENDING_REVIEW'}
                      </Text>
                    </View>
                  );
                }
                return null;
              })()}
            </View>

            <View style={styles.viewDetailIndicator}>
              <Text style={styles.viewDetailText}>Chi tiết</Text>
              <ChevronRight color={COLORS.inactive} size={16} />
            </View>
          </View>
        </View>

        {/* ── Quick Actions Footer (KLTN-79) ── */}
        <View style={styles.actionFooter}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => onCallCustomer(item.order.receiver_phone, item.order.receiver_name)}
            activeOpacity={0.7}
          >
            <View style={[styles.actionIconCircle, { backgroundColor: '#F1F5F9' }]}>
              <Phone color="#0F172A" size={15} />
            </View>
            <Text style={[styles.actionBtnText, { color: '#0F172A' }]}>Gọi khách</Text>
          </TouchableOpacity>

          <View style={styles.actionDivider} />

          <TouchableOpacity
            style={[
              styles.actionBtn,
              isNavDisabled && futureLockMs === null && styles.actionBtnDisabled,
            ]}
            disabled={isNavDisabled}
            onPress={() =>
              onNavigateStop(
                item.order.lat,
                item.order.lng,
                item.order.delivery_address,
                item.order.receiver_name,
                item.id,
                item.order.receiver_phone,
                item.order.code,
              )
            }
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.actionIconCircle,
                {
                  backgroundColor:
                    futureLockMs !== null ? '#FFFBEB' : isNavDisabled ? '#F1F5F9' : '#EFF6FF',
                },
              ]}
            >
              {futureLockMs !== null ? (
                <Clock color="#D97706" size={15} />
              ) : (
                <Navigation color={isNavDisabled ? '#94A3B8' : '#2563EB'} size={15} />
              )}
            </View>
            <Text
              style={[
                styles.actionBtnText,
                {
                  color: futureLockMs !== null ? '#B45309' : isNavDisabled ? '#94A3B8' : '#2563EB',
                  fontVariant: ['tabular-nums'],
                },
              ]}
              numberOfLines={1}
            >
              {futureLockMs !== null ? `Hẹn giao: ${formatShortLockTime(futureLockMs)}` : 'Chỉ đường'}
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
});

export const StopListScreen = () => {
  const {
    stops,
    route,
    isLoadingRoute,
    refreshRoute,
    pickupTasks,
    activePickupCount,
    isLoadingPickups,
    refreshPickups,
  } = useAppContext();
  const { accessToken } = useAuth();
  const navigation = useNavigation<StopListNavProp>();
  const [activeTaskMode, setActiveTaskMode] = useState<'delivery' | 'pickup'>('delivery');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pendingSyncStopIds, setPendingSyncStopIds] = useState<Set<string>>(new Set());
  const [currentTime, setCurrentTime] = useState(Date.now());

  const hasRescheduledStops = useMemo(
    () =>
      stops.some((s) =>
        Boolean(s.rescheduled_date || s.order?.rescheduled_date || s.pod?.rescheduled_date),
      ),
    [stops],
  );

  // Tự động kiểm tra thời gian thực mỗi 10s (chỉ khi có đơn hẹn giờ) để mở lại nút khi chạm mốc giờ hẹn
  useEffect(() => {
    if (!hasRescheduledStops) return;
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 10000);
    return () => clearInterval(timer);
  }, [hasRescheduledStops]);

  // Tải danh sách các điểm dừng đang có tác vụ chờ đồng bộ ngoại tuyến
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      getQueue().then((queue) => {
        if (!isMounted) return;
        const ids = new Set(
          queue.filter((a) => a.status === 'PENDING').map((a) => a.stopId),
        );
        setPendingSyncStopIds(ids);
      });
      return () => {
        isMounted = false;
      };
    }, []),
  );

  // ─── Task 9.2: Kết nối Socket.io + GPS khi route IN_PROGRESS ─────────────────
  useEffect(() => {
    // Chỉ bật tracking khi có route đang chạy và có token xác thực
    if (route?.status !== 'IN_PROGRESS' || !accessToken) {
      return;
    }

    const shiftId: string | undefined = undefined; // Server tự tìm ca mở của driver

    // 1. Kết nối socket (nếu chưa kết nối)
    if (!isSocketConnected()) {
      connectSocket(accessToken);
    }

    // 2. Bắt đầu theo dõi GPS và emit qua socket
    startTracking(shiftId).then((result) => {
      if (result === 'permission_denied') {
        console.warn('[StopListScreen] GPS permission denied — realtime tracking disabled.');
      } else {
        console.log(`[StopListScreen] GPS tracking started (result: ${result})`);
      }
    });

    // 3. Cleanup khi component unmount hoặc route thay đổi (không còn IN_PROGRESS)
    return () => {
      stopTracking();
      console.log('[StopListScreen] GPS tracking stopped (cleanup).');
    };
  }, [route?.status, route?.id, accessToken]);

  // ─── 1. Sắp xếp bản sao dữ liệu theo sequence_no tăng dần (1 -> N) ───────────
  const sortedStops = useMemo(() => {
    return [...stops].sort((a, b) => a.sequence_no - b.sequence_no);
  }, [stops]);

  // Bộ lọc trạng thái: 'ALL' | 'PENDING' | 'COMPLETED'
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED'>('ALL');

  // Thống kê nhanh tiến độ (luôn tính trên toàn bộ mảng gốc sortedStops của tuyến)
  const stats = useMemo(() => {
    const total = sortedStops.length;
    const completed = sortedStops.filter((s) => s.status === 'COMPLETED').length;
    const failed = sortedStops.filter((s) => s.status === 'FAILED').length;
    const pending = total - completed - failed;
    return { total, completed, failed, pending };
  }, [sortedStops]);

  // Danh sách điểm dừng sau khi áp dụng bộ lọc trạng thái
  const displayedStops = useMemo(() => {
    if (statusFilter === 'COMPLETED') {
      return sortedStops.filter((s) => s.status === 'COMPLETED');
    }
    if (statusFilter === 'PENDING') {
      return sortedStops.filter((s) => s.status !== 'COMPLETED' && s.status !== 'FAILED');
    }
    return sortedStops;
  }, [sortedStops, statusFilter]);

  // ─── 2. Kéo để làm mới dữ liệu ──────────────────────────────────────────────
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    setStatusFilter('ALL');
    try {
      await Promise.all([refreshRoute(), refreshPickups()]);
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshRoute, refreshPickups]);

  // ─── 3. Gọi điện nhanh cho khách hàng (KLTN-79) ─────────────────────────────
  const handleCallCustomer = useCallback(async (phone?: string | null, receiverName?: string) => {
    if (!phone || !phone.trim()) {
      Alert.alert(
        'Không có số điện thoại',
        `Đơn hàng của khách "${receiverName || 'này'}" không có số điện thoại liên lạc.`,
        [{ text: 'Đã hiểu' }]
      );
      return;
    }

    // Làm sạch số điện thoại (chỉ giữ số và dấu +)
    const cleanPhone = phone.replace(/[^0-9+]/g, '');
    if (!cleanPhone) {
      Alert.alert(
        'Số điện thoại không hợp lệ',
        `Số điện thoại "${phone}" không thể thực hiện cuộc gọi.`,
        [{ text: 'Đóng' }]
      );
      return;
    }

    const telUrl = `tel:${cleanPhone}`;

    try {
      const canOpen = await Linking.canOpenURL(telUrl);
      if (canOpen) {
        await Linking.openURL(telUrl);
      } else {
        Alert.alert(
          'Không thể gọi điện',
          `Thiết bị này không hỗ trợ gọi trực tiếp đến số ${cleanPhone}. Bạn có thể gọi thủ công.`,
          [{ text: 'Đóng' }]
        );
      }
    } catch {
      Alert.alert('Lỗi', 'Không thể khởi chạy ứng dụng gọi điện trên thiết bị.');
    }
  }, []);

  // ─── 4. Điều hướng trực tiếp trong app (In-App Live Navigation 3D + Address Fallback) ─────
  const handleStartInAppNavigation = useCallback(
    (
      lat?: number | null,
      lng?: number | null,
      address?: string,
      customerName?: string,
      stopId?: string,
      customerPhone?: string,
      orderCode?: string,
    ) => {
      const nLat = Number(lat);
      const nLng = Number(lng);
      const hasValidCoords =
        lat != null &&
        lng != null &&
        Number.isFinite(nLat) &&
        Number.isFinite(nLng) &&
        !(nLat === 0 && nLng === 0) &&
        nLat !== 0 &&
        nLng !== 0;

      if (!hasValidCoords) {
        // Fallback: mở bản đồ chỉ đường theo chuỗi địa chỉ nếu đơn chưa có lat/lng
        if (address && address.trim().length > 0) {
          const encodedAddr = encodeURIComponent(address.trim());
          const mapUrl = Platform.select({
            ios: `maps:0,0?q=${encodedAddr}`,
            android: `geo:0,0?q=${encodedAddr}`,
            default: `https://www.google.com/maps/dir/?api=1&destination=${encodedAddr}`,
          });
          Linking.openURL(mapUrl!).catch(() => {
            Linking.openURL(
              `https://www.google.com/maps/dir/?api=1&destination=${encodedAddr}`,
            ).catch(() => {
              Alert.alert('Lỗi', 'Không thể mở ứng dụng bản đồ chỉ đường.');
            });
          });
          return;
        }

        Alert.alert(
          'Không có tọa độ GPS',
          `Địa chỉ "${address || 'này'}" chưa có tọa độ định vị chính xác để chỉ đường.`,
          [{ text: 'Đã hiểu' }],
        );
        return;
      }

      navigation.navigate('LiveNavigationScreen', {
        destination: {
          latitude: nLat,
          longitude: nLng,
        },
        address: address || '',
        customerName: customerName || 'Khách hàng',
        customerPhone,
        orderCode,
        stopId,
      });
    },
    [navigation],
  );

  const handlePressStop = useCallback(
    (stopId: string) => {
      navigation.navigate('StopDetail', { stopId });
    },
    [navigation],
  );

  const handlePressPickup = useCallback(
    (taskId: string) => {
      navigation.navigate('PickupDetail', { taskId });
    },
    [navigation],
  );

  const handleNavigatePickup = useCallback(
    (
      lat?: number | null,
      lng?: number | null,
      address?: string | null,
      name?: string | null,
      phone?: string | null,
      orderCode?: string | null,
    ) => {
      handleStartInAppNavigation(
        lat,
        lng,
        address || undefined,
        name || 'Shop',
        undefined,
        phone || undefined,
        orderCode || undefined,
      );
    },
    [handleStartInAppNavigation],
  );

  const extractStopKey = useCallback((item: Stop) => item.id, []);

  const renderStopItem = useCallback(
    ({ item }: { item: Stop }) => (
      <StopListCard
        item={item}
        isPendingSync={pendingSyncStopIds.has(item.id)}
        futureLockMs={getFutureRescheduleTime(item, currentTime)}
        isNavDisabled={isNavigationDisabled(item, currentTime)}
        onPressStop={handlePressStop}
        onCallCustomer={handleCallCustomer}
        onNavigateStop={handleStartInAppNavigation}
      />
    ),
    [
      pendingSyncStopIds,
      currentTime,
      handlePressStop,
      handleCallCustomer,
      handleStartInAppNavigation,
    ],
  );

  return (
    <SafeAreaView style={COMMON_STYLES.container} edges={['top']}>
      {/* ─── Header ────────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <View style={{ flex: 1 }}>
            <Text style={TYPOGRAPHY.header}>
              {activeTaskMode === 'pickup' ? 'Nhiệm vụ lấy hàng' : 'Danh sách điểm dừng'}
            </Text>
            <Text style={styles.headerSubtitle}>
              {activeTaskMode === 'pickup'
                ? `${activePickupCount} nhiệm vụ lấy hàng đang xử lý`
                : route?.route_date
                ? `Tuyến ngày: ${route.route_date}`
                : 'Lộ trình giao hàng hôm nay'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              style={styles.historyIconBtn}
              onPress={() => navigation.navigate('HistorySync')}
              activeOpacity={0.7}
            >
              <RotateCcw color={COLORS.primary} size={16} style={{ marginRight: 4 }} />
              <Text style={styles.historyBtnText}>Đồng bộ</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.refreshIconBtn}
              onPress={handleRefresh}
              disabled={isRefreshing || isLoadingRoute || isLoadingPickups}
              activeOpacity={0.7}
            >
              <RefreshCw
                color={COLORS.primary}
                size={20}
                style={isRefreshing ? { transform: [{ rotate: '45deg' }] } : undefined}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* ─── Phase 4 Segmented Mode Switch: Giao hàng | Lấy hàng ─────────── */}
        <View style={styles.modeSwitchRow}>
          <TouchableOpacity
            style={[
              styles.modeSwitchBtn,
              activeTaskMode === 'delivery' && styles.modeSwitchBtnActive,
            ]}
            onPress={() => setActiveTaskMode('delivery')}
            activeOpacity={0.75}
          >
            <Text
              style={[
                styles.modeSwitchText,
                activeTaskMode === 'delivery' && styles.modeSwitchTextActive,
              ]}
            >
              Giao hàng ({stats.total})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.modeSwitchBtn,
              activeTaskMode === 'pickup' && styles.modeSwitchBtnActive,
            ]}
            onPress={() => {
              setActiveTaskMode('pickup');
              refreshPickups();
            }}
            activeOpacity={0.75}
          >
            <Text
              style={[
                styles.modeSwitchText,
                activeTaskMode === 'pickup' && styles.modeSwitchTextActive,
              ]}
            >
              Lấy hàng ({activePickupCount > 0 ? activePickupCount : pickupTasks.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* ─── Stats Overview Bar (Delivery Mode) ─────────────────────────── */}
        {activeTaskMode === 'delivery' && (
        <View style={styles.statsBar}>
          <TouchableOpacity
            style={[
              styles.statPill,
              statusFilter === 'ALL' && styles.statPillActiveAll,
            ]}
            activeOpacity={0.7}
            onPress={() => setStatusFilter('ALL')}
          >
            <Text
              style={[
                styles.statPillLabel,
                statusFilter === 'ALL' && styles.statPillActiveTextAll,
              ]}
            >
              Tổng điểm:
            </Text>
            <Text
              style={[
                styles.statPillValue,
                statusFilter === 'ALL' && styles.statPillActiveValueAll,
              ]}
            >
              {stats.total}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.statPill,
              styles.statPillPendingBase,
              statusFilter === 'PENDING' && styles.statPillActivePending,
            ]}
            activeOpacity={0.7}
            onPress={() => setStatusFilter((prev) => (prev === 'PENDING' ? 'ALL' : 'PENDING'))}
          >
            <Text
              style={[
                styles.statPillLabel,
                { color: '#D97706' },
                statusFilter === 'PENDING' && styles.statPillActiveTextPending,
              ]}
            >
              Chờ giao:
            </Text>
            <Text
              style={[
                styles.statPillValue,
                { color: '#D97706' },
                statusFilter === 'PENDING' && styles.statPillActiveValuePending,
              ]}
            >
              {stats.pending}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.statPill,
              styles.statPillCompletedBase,
              statusFilter === 'COMPLETED' && styles.statPillActiveCompleted,
            ]}
            activeOpacity={0.7}
            onPress={() => setStatusFilter((prev) => (prev === 'COMPLETED' ? 'ALL' : 'COMPLETED'))}
          >
            <Text
              style={[
                styles.statPillLabel,
                { color: '#059669' },
                statusFilter === 'COMPLETED' && styles.statPillActiveTextCompleted,
              ]}
            >
              Đã xong:
            </Text>
            <Text
              style={[
                styles.statPillValue,
                { color: '#059669' },
                statusFilter === 'COMPLETED' && styles.statPillActiveValueCompleted,
              ]}
            >
              {stats.completed}
            </Text>
          </TouchableOpacity>
        </View>
        )}
      </View>

      {/* ─── Content: Pickup Mode vs Delivery Mode ─────────────────────────── */}
      {activeTaskMode === 'pickup' ? (
        <PickupTaskListView
          tasks={pickupTasks}
          isLoading={isLoadingPickups}
          isRefreshing={isRefreshing}
          onRefresh={handleRefresh}
          onPressTask={handlePressPickup}
          onCallShop={(phone, name) => handleCallCustomer(phone, name || 'Shop')}
          onNavigatePickup={handleNavigatePickup}
        />
      ) : isLoadingRoute && sortedStops.length === 0 ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={[TYPOGRAPHY.bodySecondary, { marginTop: 12 }]}>
            Đang tải danh sách điểm dừng...
          </Text>
        </View>
      ) : sortedStops.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Package color={COLORS.inactive} size={40} />
          </View>
          <Text style={[TYPOGRAPHY.title, { marginTop: 16 }]}>Chưa có điểm dừng nào</Text>
          <Text style={[TYPOGRAPHY.bodySecondary, styles.emptyText]}>
            Hiện tại bạn chưa được phân công chuyến hàng nào hôm nay hoặc tuyến chưa bắt đầu.
          </Text>
          <TouchableOpacity style={styles.reloadButton} onPress={handleRefresh}>
            <RefreshCw color="#FFF" size={16} />
            <Text style={styles.reloadButtonText}>Làm mới tuyến</Text>
          </TouchableOpacity>
        </View>
      ) : displayedStops.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Package color={COLORS.inactive} size={40} />
          </View>
          <Text style={[TYPOGRAPHY.title, { marginTop: 16 }]}>Không có điểm dừng phù hợp</Text>
          <Text style={[TYPOGRAPHY.bodySecondary, styles.emptyText]}>
            {statusFilter === 'COMPLETED'
              ? 'Chưa có điểm dừng nào được hoàn thành trong ca này.'
              : 'Tất cả các điểm dừng trong ca đều đã hoàn thành.'}
          </Text>
          <TouchableOpacity style={styles.reloadButton} onPress={() => setStatusFilter('ALL')}>
            <Text style={styles.reloadButtonText}>Xem tất cả điểm dừng</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={displayedStops}
          keyExtractor={extractStopKey}
          renderItem={renderStopItem}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={true}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
        />
      )}
    </SafeAreaView>
  );
};

// ─── Styles ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  header: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SIZES.padding_md,
    paddingTop: SIZES.padding_md,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 3,
    marginBottom: 10,
    gap: 4,
  },
  modeSwitchBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSwitchBtnActive: {
    backgroundColor: COLORS.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  modeSwitchText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  modeSwitchTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  historyIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  historyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  refreshIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statsBar: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  statPill: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F8FAFC',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statPillPendingBase: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  statPillCompletedBase: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  statPillActiveAll: {
    borderColor: '#0F172A',
    backgroundColor: '#F1F5F9',
  },
  statPillActivePending: {
    borderColor: '#D97706',
    backgroundColor: '#FEF3C7',
  },
  statPillActiveCompleted: {
    borderColor: '#059669',
    backgroundColor: '#D1FAE5',
  },
  statPillActiveTextAll: {
    color: '#0F172A',
    fontWeight: '700',
  },
  statPillActiveValueAll: {
    color: '#0F172A',
    fontWeight: '800',
  },
  statPillActiveTextPending: {
    color: '#92400E',
    fontWeight: '700',
  },
  statPillActiveValuePending: {
    color: '#92400E',
    fontWeight: '800',
  },
  statPillActiveTextCompleted: {
    color: '#065F46',
    fontWeight: '700',
  },
  statPillActiveValueCompleted: {
    color: '#065F46',
    fontWeight: '800',
  },
  statPillLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  statPillValue: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  listContent: {
    padding: SIZES.padding_md,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 3,
    borderLeftColor: '#0F172A',
    marginBottom: 12,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  cardCompleted: {
    opacity: 0.9,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sequenceBadge: {
    backgroundColor: '#0F172A',
    minWidth: 28,
    height: 26,
    borderRadius: 6,
    paddingHorizontal: 7,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  sequenceBadgeArrived: {
    backgroundColor: '#2563EB',
  },
  sequenceBadgeSuccess: {
    backgroundColor: '#059669',
  },
  sequenceBadgeFailed: {
    backgroundColor: '#DC2626',
  },
  sequenceBadgeRescheduled: {
    backgroundColor: '#D97706',
  },
  sequenceText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  orderCodeWrapper: {
    flex: 1,
  },
  orderCodeText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  pendingSyncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pendingSyncText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97706',
  },
  rescheduledNoticeBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
    marginBottom: 4,
  },
  rescheduledNoticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rescheduledNoticeTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
    fontVariant: ['tabular-nums'],
  },
  rescheduledNoticeReason: {
    fontSize: 12,
    color: '#92400E',
    marginTop: 3,
  },
  failedNoticeBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
    marginBottom: 4,
  },
  failedNoticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  failedNoticeTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#DC2626',
  },
  cardBody: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
  },
  customerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 8,
  },
  receiverName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flex: 1,
  },
  receiverPhone: {
    fontSize: 13,
    color: '#0F172A',
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  addressIcon: {
    marginRight: 6,
    marginTop: 2,
  },
  addressText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  codBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  codBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#D92D20',
    fontVariant: ['tabular-nums'],
  },
  noCodBadge: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  noCodBadgeText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  viewDetailIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewDetailText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  actionFooter: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingVertical: 10,
  },
  actionBtnDisabled: {
    opacity: 0.5,
  },
  actionIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  actionDivider: {
    width: 1,
    backgroundColor: '#F1F5F9',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  reloadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 8,
    marginTop: 20,
  },
  reloadButtonText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 14,
  },
  metaBadgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
    paddingRight: 8,
  },
  shortfallPill: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  shortfallPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
    fontVariant: ['tabular-nums'],
  },
});
