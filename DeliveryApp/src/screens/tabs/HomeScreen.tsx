/**
 * HomeScreen — Frame 16: Home / Shift Status Screen
 *
 * Features:
 * - Driver greeting + vehicle info (from AuthContext driverProfile)
 * - Big toggle switch: ONLINE_READY ↔ OFFLINE (synced with backend)
 * - 3 summary cards: Đơn gán, Đã giao, COD đang giữ
 * - Route summary: total distance & estimated time
 *
 * Shift toggle uses optimistic update with rollback on API failure.
 */
import React, { useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Package,
  CheckCircle2,
  Banknote,
  Route,
  Clock,
  Truck,
  Power,
  LogOut,
  TrendingUp,
  ChevronRight,
  AlertTriangle,
} from 'lucide-react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { COLORS, SIZES, TYPOGRAPHY, COMMON_STYLES } from '../../theme/theme';
import { useAuth } from '../../context/AuthContext';
import { useAppContext } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { RootStackParamList } from '../../navigation/RootNavigator';
import { fetchDriverEarningsApi, ApiEarningsPeriod } from '../../lib/api';
import { computePeriodEarnings } from '../../utils/earnings';
import { formatCodDiscrepancy, formatVnd } from '../../utils/codUtils';

// ─── Vehicle Type Formatter ──────────────────────────────────────────────────
const formatVehicleType = (type?: string): string => {
  if (!type) return 'Phương tiện giao hàng';
  const upper = type.toUpperCase();
  if (upper.includes('VAN_500') || upper.includes('VAN 500')) return 'Xe tải Van (500kg)';
  if (upper.includes('VAN_1000') || upper.includes('VAN 1000')) return 'Xe tải Van (1.000kg)';
  if (upper.includes('VAN')) return 'Xe tải Van';
  if (upper.includes('MOTORBIKE') || upper.includes('BIKE')) return 'Xe máy - Giao hàng';
  if (upper.includes('TRUCK')) return 'Xe tải thùng';
  return type;
};

// ─── Summary Card Component ────────────────────────────────────────────────────
type SummaryCardProps = {
  icon: React.ReactNode;
  label: string;
  value: string;
  color: string;
  bgColor: string;
  caption?: string;
};

const SummaryCard = ({ icon, label, value, color, bgColor, caption }: SummaryCardProps) => (
  <View style={styles.summaryCard}>
    <View style={styles.summaryTopRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <View style={[styles.summaryIcon, { backgroundColor: bgColor }]}>{icon}</View>
    </View>
    <Text style={[styles.summaryValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>
      {value}
    </Text>
    {caption ? <Text style={styles.summaryCaption}>{caption}</Text> : null}
  </View>
);

// ─── Main HomeScreen ───────────────────────────────────────────────────────────
export const HomeScreen = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, driverProfile, isLoadingDriver, toggleShiftStatus, refreshDriverProfile, logout, token } = useAuth();
  const { route, stops, shift, shiftSummary, isLoadingRoute, refreshRoute, refreshShift } = useAppContext();
  const toast = useToast();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [todayEarnings, setTodayEarnings] = useState<ApiEarningsPeriod | null>(null);
  const [isLoadingEarnings, setIsLoadingEarnings] = useState(false);

  const loadEarnings = useCallback(async () => {
    if (!token) return;
    try {
      setIsLoadingEarnings(true);
      const res = await fetchDriverEarningsApi(token);
      if (res && res.success && res.data) {
        setTodayEarnings(computePeriodEarnings(res.data, 'day'));
      }
    } catch (err) {
      console.warn('[HomeScreen] loadEarnings failed:', err);
    } finally {
      setIsLoadingEarnings(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      loadEarnings();
      if (typeof refreshShift === 'function') {
        refreshShift();
      }
    }, [loadEarnings, refreshShift]),
  );

  const isBusy = driverProfile?.currentShiftStatus === 'BUSY' || driverProfile?.currentShiftStatus === 'ON_DUTY';
  const isReady = driverProfile?.currentShiftStatus === 'ONLINE_READY';
  const isShiftOpen = isReady || isBusy;

  // ─── Authoritative stats from Backend shift summary (NEVER sum order.cod_amount on client) ───
  const stats = useMemo(() => {
    const assigned =
      shiftSummary?.assignedOrdersCount ??
      (stops.length || (route as any)?.stops?.length || 0);
    const delivered =
      shiftSummary?.deliveredOrdersCount ??
      stops.filter((s) => s.status === 'COMPLETED').length;
    const expectedCod = shiftSummary?.expectedCodAmount ?? 0;
    const collectedCod = shiftSummary?.collectedCodAmount ?? shift?.cod_collected ?? 0;
    const submittedCod = shiftSummary?.submittedCodAmount ?? shift?.cod_submitted ?? 0;
    const discrepancy = shiftSummary?.discrepancyAmount ?? collectedCod - submittedCod;
    const podShortfall = shiftSummary?.podShortfallAmount ?? 0;
    const shortfallOrdersCount = shiftSummary?.shortfallOrdersCount ?? 0;
    return {
      assigned,
      delivered,
      codHeld: collectedCod,
      expectedCod,
      collectedCod,
      submittedCod,
      discrepancy,
      podShortfall,
      shortfallOrdersCount,
    };
  }, [shiftSummary, stops, route, shift?.cod_collected, shift?.cod_submitted]);

  const discrepancyDisplay = useMemo(
    () => formatCodDiscrepancy(stats.discrepancy),
    [stats.discrepancy],
  );

  // ─── Pull-to-refresh handler ─────────────────────────────────────────────
  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        refreshRoute(),
        refreshShift(),
        refreshDriverProfile(),
        loadEarnings(),
      ]);
    } catch (err) {
      console.warn('[HomeScreen] Refresh error:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshRoute, refreshShift, refreshDriverProfile, loadEarnings]);

  // ─── Handle shift toggle ─────────────────────────────────────────────────
  const handleToggleShift = async () => {
    if (isShiftOpen || shift?.status === 'OPEN') {
      // Cho phép mở modal Chốt ca & Đối soát COD cả khi đang ONLINE_READY hoặc BUSY/ON_DUTY
      navigation.navigate('EndShiftModal');
      return;
    }

    // Khi ca đang tắt (OFFLINE) và muốn bật lên (ONLINE_READY)
    try {
      await toggleShiftStatus();
      await refreshShift();
      toast.success('Bắt đầu ca làm việc', 'Trạng thái: Sẵn sàng nhận đơn giao hàng.');
    } catch (err: any) {
      toast.error('Lỗi bật ca', err?.message || 'Không thể bắt đầu ca làm việc, vui lòng thử lại.');
    }
  };

  // ─── Handle logout ────────────────────────────────────────────────────────
  const handleLogout = () => {
    Alert.alert(
      'Đăng xuất tài khoản',
      'Bạn có chắc chắn muốn đăng xuất khỏi ứng dụng không?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đăng xuất',
          style: 'destructive',
          onPress: async () => {
            try {
              await logout();
            } catch {
              toast.error('Lỗi đăng xuất', 'Không thể đăng xuất, vui lòng thử lại.');
            }
          },
        },
      ]
    );
  };

  // ─── Format COD amount ────────────────────────────────────────────────────
  const formatCod = (amount: number) => {
    if (amount >= 1_000_000) {
      const millions = amount / 1_000_000;
      // Hiển thị 2 số thập phân rõ ràng (ví dụ 1.39M, 1.89M) khớp chuẩn với bên AccountScreen
      return `${Number(millions.toFixed(2))}M`;
    }
    if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)}K`;
    return amount.toLocaleString('vi-VN');
  };

  // ─── Format time ──────────────────────────────────────────────────────────
  const formatTime = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return h > 0 ? `${h}h ${m}p` : `${m} phút`;
  };

  return (
    <SafeAreaView style={COMMON_STYLES.container} edges={['top']}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* ── Header: Greeting ───────────────────────────────────────────── */}
        <View style={styles.header}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={styles.greeting}>CA LÀM VIỆC TÀI XẾ</Text>
            <Text style={styles.driverName}>{user?.fullName ?? 'Tài xế'}</Text>
            {driverProfile && (
              <View style={styles.vehicleInfo}>
                <Truck color={COLORS.textSecondary} size={14} />
                <Text style={styles.vehicleText}>
                  {driverProfile.licensePlate} • {formatVehicleType(driverProfile.vehicleType)}
                </Text>
              </View>
            )}
          </View>
          <View style={styles.headerRight}>
            <View
              style={[
                styles.statusBadge,
                isBusy ? styles.badgeBusy : isReady ? styles.badgeOnline : styles.badgeOffline,
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  isBusy ? styles.dotBusy : isReady ? styles.dotOnline : styles.dotOffline,
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  isBusy ? styles.textBusy : isReady ? styles.textOnline : styles.textOffline,
                ]}
              >
                {isBusy ? 'Đang giao hàng' : isReady ? 'Trực tuyến' : 'Ngoại tuyến'}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.headerLogoutBtn}
              onPress={handleLogout}
              activeOpacity={0.7}
            >
              <LogOut color={COLORS.danger} size={17} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Shift Toggle Card ──────────────────────────────────────────── */}
        <View
          style={[
            styles.shiftCard,
            isBusy
              ? styles.shiftCardBusy
              : isReady
              ? styles.shiftCardOnline
              : styles.shiftCardOffline,
          ]}
        >
          <View style={styles.shiftCardContent}>
            <View style={styles.shiftInfo}>
              <View
                style={[
                  styles.powerIconBox,
                  isBusy ? styles.powerBoxBusy : isReady ? styles.powerBoxOnline : styles.powerBoxOffline,
                ]}
              >
                <Power
                  color={isBusy ? '#2563EB' : isReady ? '#059669' : '#64748B'}
                  size={22}
                />
              </View>
              <View style={styles.shiftTextContainer}>
                <Text
                  style={[
                    styles.shiftTitle,
                    isBusy ? styles.shiftTitleBusy : isReady ? styles.shiftTitleOnline : null,
                  ]}
                >
                  {isBusy ? 'CA ĐANG HOẠT ĐỘNG' : isReady ? 'CA ĐANG MỞ' : 'CA ĐANG TẮT'}
                </Text>
                <Text style={styles.shiftSubtitle}>
                  {isBusy
                    ? 'Đang thực hiện tuyến giao hàng'
                    : isReady
                    ? 'Sẵn sàng nhận đơn giao hàng'
                    : 'Gạt công tắc để bắt đầu ca làm việc'}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[
                styles.toggleButton,
                isBusy ? styles.toggleBusy : isReady ? styles.toggleOn : styles.toggleOff,
              ]}
              onPress={handleToggleShift}
              activeOpacity={0.8}
              disabled={isLoadingDriver}
            >
              {isLoadingDriver ? (
                <ActivityIndicator color="#FFF" size="small" />
              ) : (
                <View style={[styles.toggleKnob, isShiftOpen ? styles.knobOn : styles.knobOff]} />
              )}
            </TouchableOpacity>
          </View>

          {(isShiftOpen || shift?.status === 'OPEN') && (
            <TouchableOpacity
              style={styles.endShiftActionBtn}
              onPress={() => {
                navigation.navigate('EndShiftModal');
              }}
              activeOpacity={0.8}
            >
              <Banknote color="#D97706" size={16} style={{ marginRight: 8 }} />
              <Text style={styles.endShiftActionText}>Chốt ca & Đối soát COD Cuối ca</Text>
              <ChevronRight color="#D97706" size={16} style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          )}
        </View>

        {/* ── 2-Column Bordered KPI Stat Grid ────────────────────────────── */}
        <Text style={styles.sectionTitle}>Tổng quan hôm nay</Text>
        <View style={styles.summaryRow}>
          <SummaryCard
            icon={<Package color="#D97706" size={18} />}
            label="Đơn gán"
            value={`${stats.assigned}`}
            color="#0F172A"
            bgColor="#FFFBEB"
            caption="Tổng điểm trong ca"
          />
          <SummaryCard
            icon={<CheckCircle2 color="#059669" size={18} />}
            label="Đã giao"
            value={`${stats.delivered}`}
            color="#059669"
            bgColor="#ECFDF5"
            caption="Hoàn tất minh chứng"
          />
        </View>

        <View style={styles.summaryRowSecond}>
          <SummaryCard
            icon={<Banknote color="#2563EB" size={18} />}
            label="COD đang giữ"
            value={formatCod(stats.codHeld)}
            color="#0F172A"
            bgColor="#EFF6FF"
            caption="Tiền mặt cần đối soát"
          />

          {/* 85% Net Earnings Wallet KPI Card */}
          <TouchableOpacity
            style={[styles.summaryCard, styles.earningsKpiCard]}
            activeOpacity={0.8}
            onPress={() => (navigation as any).navigate('Account', { openEarningsModal: true })}
          >
            <View style={styles.summaryTopRow}>
              <Text style={styles.earningsBannerTitle}>Thực nhận</Text>
              <View style={styles.earningsIconBox}>
                <TrendingUp color="#059669" size={16} />
              </View>
            </View>
            {isLoadingEarnings ? (
              <View style={{ paddingVertical: 4, alignItems: 'flex-start' }}>
                <ActivityIndicator size="small" color="#059669" />
              </View>
            ) : (
              <Text style={styles.earningsAmount} numberOfLines={1} adjustsFontSizeToFit>
                {`₫${(todayEarnings?.netEarnings ?? 0).toLocaleString('vi-VN')}`}
              </Text>
            )}
            <View style={styles.earningsFooterRow}>
              <View style={styles.earningsCommissionBadge}>
                <Text style={styles.earningsCommissionText}>85% (-15% CK)</Text>
              </View>
              <View style={styles.earningsDetailWrap}>
                <Text style={styles.earningsDetailLink}>Chi tiết</Text>
                <ChevronRight color="#059669" size={13} />
              </View>
            </View>
          </TouchableOpacity>
        </View>

        {/* ── Authoritative Driver COD Summary Card (Phase 5.6) ───────────── */}
        <Text style={styles.sectionTitle}>Đối soát COD ca hiện tại</Text>
        <View style={[COMMON_STYLES.card, styles.codSummaryCard]} testID="driver-cod-summary-card">
          <View style={styles.codSummaryGrid}>
            <View style={styles.codSummaryCell}>
              <Text style={styles.codSummaryLabel}>COD dự kiến thu</Text>
              <Text style={styles.codSummaryValue} testID="cod-summary-expected">
                {formatVnd(stats.expectedCod)}
              </Text>
            </View>
            <View style={styles.codSummaryCell}>
              <Text style={styles.codSummaryLabel}>Đã thu qua POD</Text>
              <Text style={[styles.codSummaryValue, styles.codValueCollected]} testID="cod-summary-collected">
                {formatVnd(stats.collectedCod)}
              </Text>
            </View>
            <View style={styles.codSummaryCell}>
              <Text style={styles.codSummaryLabel}>Đã nộp tại Hub</Text>
              <Text style={styles.codSummaryValue} testID="cod-summary-submitted">
                {formatVnd(stats.submittedCod)}
              </Text>
            </View>
            <View style={styles.codSummaryCell}>
              <Text style={styles.codSummaryLabel}>Chênh lệch nộp ca</Text>
              <Text
                style={[styles.codSummaryValue, { color: discrepancyDisplay.color }]}
                testID="cod-summary-discrepancy"
              >
                {discrepancyDisplay.label}
              </Text>
            </View>
          </View>

          <View style={styles.codSummaryFooterRow}>
            <View style={styles.codSummaryFootItem}>
              <Text style={styles.codSummaryLabel}>Thu thiếu tại POD</Text>
              <Text
                style={[
                  styles.codSummaryFootVal,
                  stats.podShortfall > 0 ? styles.codValueDanger : styles.codValueOk,
                ]}
                testID="cod-summary-pod-shortfall"
              >
                {stats.podShortfall > 0 ? `-${formatVnd(stats.podShortfall)}` : '0 ₫'}
              </Text>
            </View>
            <View style={styles.codSummaryFootDivider} />
            <View style={styles.codSummaryFootItem}>
              <Text style={styles.codSummaryLabel}>Số đơn Shortfall</Text>
              <Text
                style={[
                  styles.codSummaryFootVal,
                  stats.shortfallOrdersCount > 0 ? styles.codValueDanger : styles.codValueOk,
                ]}
                testID="cod-summary-shortfall-count"
              >
                {`${stats.shortfallOrdersCount} đơn`}
              </Text>
            </View>
          </View>

          {(stats.shortfallOrdersCount > 0 || stats.podShortfall > 0) && (
            <View style={styles.shortfallWarnBox} testID="home-shortfall-warning">
              <AlertTriangle color="#DC2626" size={16} style={styles.shortfallWarnIcon} />
              <Text style={styles.shortfallWarnText}>
                {`Có ${stats.shortfallOrdersCount} đơn thu thiếu COD (${formatVnd(stats.podShortfall)}) đang ở trạng thái SHORTFALL_PENDING_REVIEW chờ Admin kiểm tra.`}
              </Text>
            </View>
          )}
        </View>

        {/* ── Route Summary ──────────────────────────────────────────────── */}
        <Text style={styles.sectionTitle}>Tuyến đường hôm nay</Text>
        {isLoadingRoute ? (
          <View style={[COMMON_STYLES.card, styles.routeCard]}>
            <ActivityIndicator color={COLORS.primary} />
            <Text style={[TYPOGRAPHY.bodySecondary, { marginTop: 8 }]}>Đang tải tuyến...</Text>
          </View>
        ) : route ? (
          <View style={[COMMON_STYLES.card, styles.routeCard]}>
            <View style={styles.routeTopBar}>
              <Text style={styles.routeCardSubtitle}>Lộ trình tối ưu VRP</Text>
              <View
                style={[
                  styles.routeStatusBadge,
                  route.status === 'IN_PROGRESS'
                    ? styles.badgeInProgress
                    : route.status === 'COMPLETED'
                    ? styles.badgeCompleted
                    : styles.badgeAssigned,
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor:
                        route.status === 'IN_PROGRESS'
                          ? '#2563EB'
                          : route.status === 'COMPLETED'
                          ? '#059669'
                          : '#D97706',
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.routeStatusText,
                    {
                      color:
                        route.status === 'IN_PROGRESS'
                          ? '#2563EB'
                          : route.status === 'COMPLETED'
                          ? '#059669'
                          : '#D97706',
                    },
                  ]}
                >
                  {route.status === 'IN_PROGRESS'
                    ? 'Đang giao'
                    : route.status === 'COMPLETED'
                    ? 'Hoàn thành'
                    : 'Đã phân công'}
                </Text>
              </View>
            </View>

            <View style={styles.routeRow}>
              <View style={styles.routeStat}>
                <Route color={COLORS.textSecondary} size={18} />
                <Text style={styles.routeValue}>
                  {Number(route.total_distance_km || 0).toFixed(1)} km
                </Text>
                <Text style={styles.routeLabel}>Tổng cự ly</Text>
              </View>
              <View style={styles.routeDivider} />
              <View style={styles.routeStat}>
                <Clock color={COLORS.textSecondary} size={18} />
                <Text style={styles.routeValue}>
                  {formatTime(Number(route.total_estimated_time_min || 0))}
                </Text>
                <Text style={styles.routeLabel}>Thời gian ước tính</Text>
              </View>
              <View style={styles.routeDivider} />
              <View style={styles.routeStat}>
                <Package color={COLORS.textSecondary} size={18} />
                <Text style={styles.routeValue}>{stops?.length ?? 0}</Text>
                <Text style={styles.routeLabel}>Điểm giao</Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={[COMMON_STYLES.card, styles.emptyRoute]}>
            <Route color={COLORS.inactive} size={28} />
            <Text style={[TYPOGRAPHY.title, { marginTop: 10 }]}>Chưa có tuyến</Text>
            <Text style={[TYPOGRAPHY.bodySecondary, { textAlign: 'center', marginTop: 4 }]}>
              Bật ca và chờ bộ phận điều phối gán tuyến cho bạn
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

// ─── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: SIZES.padding_md,
    paddingBottom: 32,
  },

  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  greeting: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  driverName: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
    marginTop: 2,
  },
  vehicleInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 5,
  },
  vehicleText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  headerRight: {
    alignItems: 'flex-end',
    gap: 8,
  },
  headerLogoutBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  badgeOnline: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  badgeBusy: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  badgeOffline: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  dotOnline: {
    backgroundColor: '#059669',
  },
  dotBusy: {
    backgroundColor: '#2563EB',
  },
  dotOffline: {
    backgroundColor: '#94A3B8',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  textOnline: {
    color: '#059669',
  },
  textBusy: {
    color: '#2563EB',
  },
  textOffline: {
    color: '#475569',
  },

  // Shift Card
  shiftCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 3,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  shiftCardOnline: {
    borderLeftColor: '#059669',
  },
  shiftCardBusy: {
    borderLeftColor: '#2563EB',
  },
  shiftCardOffline: {
    borderLeftColor: '#94A3B8',
  },
  shiftCardContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  shiftInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 12,
  },
  powerIconBox: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  powerBoxOnline: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  powerBoxBusy: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  powerBoxOffline: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  shiftTextContainer: {
    marginLeft: 12,
    flex: 1,
  },
  shiftTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: 0.2,
  },
  shiftTitleOnline: {
    color: '#059669',
  },
  shiftTitleBusy: {
    color: '#2563EB',
  },
  shiftSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },

  // Custom Toggle Button
  toggleButton: {
    width: 60,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  toggleOn: {
    backgroundColor: '#059669',
  },
  toggleBusy: {
    backgroundColor: '#2563EB',
  },
  toggleOff: {
    backgroundColor: '#CBD5E1',
  },
  toggleKnob: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    elevation: 1,
  },
  knobOn: {
    alignSelf: 'flex-end',
  },
  knobOff: {
    alignSelf: 'flex-start',
  },
  endShiftActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  endShiftActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#B45309',
  },

  // Section Title
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 10,
    letterSpacing: -0.2,
  },

  // 2-Column Bordered KPI Grid
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  summaryRowSecond: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
    justifyContent: 'space-between',
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  summaryIcon: {
    width: 30,
    height: 30,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  summaryCaption: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 4,
  },

  // Earnings KPI Card inside 2-column grid
  earningsKpiCard: {
    borderColor: '#A7F3D0',
    backgroundColor: '#FFFFFF',
  },
  earningsIconBox: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  earningsBannerTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#059669',
  },
  earningsAmount: {
    fontSize: 20,
    fontWeight: '800',
    color: '#059669',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  earningsFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  earningsCommissionBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  earningsCommissionText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
    fontVariant: ['tabular-nums'],
  },
  earningsDetailWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  earningsDetailLink: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },

  // Route Card
  routeCard: {
    padding: 14,
  },
  routeTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 12,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  routeCardSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  routeRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    paddingVertical: 6,
  },
  routeStat: {
    alignItems: 'center',
    flex: 1,
  },
  routeValue: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  routeLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  routeDivider: {
    width: 1,
    backgroundColor: COLORS.border,
    marginVertical: 4,
  },
  routeStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  badgeInProgress: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  badgeCompleted: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  badgeAssigned: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  routeStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },

  // Empty Route
  emptyRoute: {
    alignItems: 'center',
    paddingVertical: 28,
  },

  // Phase 5.6 COD Summary Card
  codSummaryCard: {
    marginBottom: 4,
    padding: 14,
  },
  codSummaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  codSummaryCell: {
    width: '48%',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 10,
  },
  codSummaryLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
    marginBottom: 4,
  },
  codSummaryValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    fontVariant: ['tabular-nums'],
  },
  codValueCollected: {
    color: '#059669',
  },
  codValueDanger: {
    color: '#DC2626',
  },
  codValueOk: {
    color: '#059669',
  },
  codSummaryFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  codSummaryFootItem: {
    flex: 1,
  },
  codSummaryFootDivider: {
    width: 1,
    height: 28,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 12,
  },
  codSummaryFootVal: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  shortfallWarnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
  },
  shortfallWarnIcon: {
    marginRight: 8,
    marginTop: 1,
  },
  shortfallWarnText: {
    flex: 1,
    fontSize: 12,
    color: '#991B1B',
    fontWeight: '600',
    lineHeight: 17,
  },
});
