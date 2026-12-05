import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Wallet,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { COLORS, SIZES, COMMON_STYLES } from '../../theme/theme';
import { useAuth } from '../../context/AuthContext';
import { fetchShiftHistoryApi, ApiShiftHistoryItem } from '../../lib/api';
import { formatCodDiscrepancy } from '../../utils/codUtils';

const statusConfig: Record<string, { label: string; bg: string; border: string; text: string; dot: string }> = {
  OPEN: {
    label: 'Đang hoạt động',
    bg: '#ECFDF5',
    border: '#A7F3D0',
    text: '#059669',
    dot: '#059669',
  },
  PENDING_SETTLEMENT: {
    label: 'Chờ thủ quỹ duyệt',
    bg: '#FFFBEB',
    border: '#FDE68A',
    text: '#D97706',
    dot: '#D97706',
  },
  CLOSED: {
    label: 'Đã đối soát xong',
    bg: '#EFF6FF',
    border: '#BFDBFE',
    text: '#2563EB',
    dot: '#2563EB',
  },
};

export const ShiftHistoryScreen = () => {
  const navigation = useNavigation();
  const { token } = useAuth();

  const [shifts, setShifts] = useState<ApiShiftHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [_page, setPage] = useState<number>(1);
  const [total, setTotal] = useState<number>(0);

  const loadHistory = useCallback(
    async (targetPage = 1, refreshing = false) => {
      if (!token) return;
      if (refreshing) setIsRefreshing(true);
      else if (targetPage === 1) setIsLoading(true);

      try {
        const res = await fetchShiftHistoryApi(token, targetPage, 20);
        if (res && res.success) {
          setShifts(res.items || res.data || []);
          setTotal(res.total ?? 0);
          setPage(res.page ?? 1);
        }
      } catch (err) {
        console.warn('[ShiftHistoryScreen] Load history error:', err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [token],
  );

  useEffect(() => {
    loadHistory(1);
  }, [loadHistory]);

  const onRefresh = () => {
    loadHistory(1, true);
  };

  const formatVnd = (amount: number) => {
    return `${Number(amount || 0).toLocaleString('vi-VN')} đ`;
  };

  const formatDateTime = (dateStr?: string | null) => {
    if (!dateStr) return '–';
    try {
      const d = new Date(dateStr);
      return `${d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })} ${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
    } catch {
      return dateStr;
    }
  };

  const formatTimeOnly = (dateStr?: string | null) => {
    if (!dateStr) return '–';
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return dateStr;
    }
  };

  const formatDateOnly = (dateStr?: string | null) => {
    if (!dateStr) return '–';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const renderShiftItem = ({ item }: { item: ApiShiftHistoryItem }) => {
    const cfg = statusConfig[item.status] || statusConfig.CLOSED;
    const diff = item.codDifference;
    const discrepancy = formatCodDiscrepancy(diff);
    const isDeficit = discrepancy.kind === 'DEFICIT';
    const isSurplus = discrepancy.kind === 'SURPLUS';

    return (
      <View style={[styles.card, { borderLeftColor: cfg.dot }]}>
        {/* Header: Date + Compact Dot Status Badge */}
        <View style={styles.cardHeader}>
          <View style={styles.dateBlock}>
            <Calendar size={15} color={COLORS.primary} style={{ marginRight: 6 }} />
            <Text style={styles.dateText}>{formatDateOnly(item.startTime)}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: cfg.bg, borderColor: cfg.border }]}>
            <View style={[styles.badgeDot, { backgroundColor: cfg.dot }]} />
            <Text style={[styles.statusBadgeText, { color: cfg.text }]}>{cfg.label}</Text>
          </View>
        </View>

        {/* Shift Time Frame */}
        <View style={styles.timeRow}>
          <Clock size={13} color={COLORS.textSecondary} style={{ marginRight: 5 }} />
          <Text style={styles.timeText}>
            Thời gian: {formatTimeOnly(item.startTime)} – {item.endTime ? formatTimeOnly(item.endTime) : 'Đang mở'}
          </Text>
        </View>

        <View style={styles.divider} />

        {/* COD Financial Metrics */}
        <View style={styles.metricsRow}>
          <View style={styles.metricCol}>
            <Text style={styles.metricLabel}>COD Đã thu</Text>
            <Text style={styles.metricValue}>{formatVnd(item.codCollected)}</Text>
          </View>
          <View style={styles.metricCol}>
            <Text style={styles.metricLabel}>COD Thực nộp</Text>
            <Text style={[styles.metricValue, { color: COLORS.textPrimary }]}>
              {formatVnd(item.codSubmitted)}
            </Text>
          </View>
          <View style={styles.metricCol}>
            <Text style={styles.metricLabel}>Chênh lệch</Text>
            <Text style={[styles.metricValue, { color: discrepancy.color }]}>
              {discrepancy.label}
            </Text>
          </View>
        </View>

        {/* Settlement Info (When reconciled) */}
        {item.reconciledAt && (
          <View style={styles.reconciledBanner}>
            <ShieldCheck size={14} color="#059669" style={{ marginRight: 6 }} />
            <Text style={styles.reconciledText}>
              Đã duyệt bởi {item.reconciledByName || 'Thủ quỹ'} • {formatDateTime(item.reconciledAt)}
            </Text>
          </View>
        )}

        {/* Discrepancy Alert (both PENDING_SETTLEMENT & CLOSED deficit/surplus) */}
        {isDeficit && (
          <View style={styles.discrepancyAlert}>
            <TrendingDown size={14} color={COLORS.danger} style={{ marginRight: 6 }} />
            <Text style={styles.discrepancyText}>
              {item.status === 'PENDING_SETTLEMENT'
                ? `${discrepancy.label}. Đang chờ thủ quỹ xác nhận giải trình.`
                : `${discrepancy.label}. Ca có chênh lệch thiếu tiền nộp.`}
            </Text>
          </View>
        )}
        {isSurplus && (
          <View style={[styles.discrepancyAlert, styles.surplusAlert]}>
            <Text style={styles.surplusText}>
              {`${discrepancy.label} so với tiền COD đã thu trong ca.`}
            </Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={COMMON_STYLES.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ArrowLeft size={20} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Lịch sử Ca & Đối soát COD</Text>
        <View style={{ width: 38 }} />
      </View>

      {/* Subheader info */}
      <View style={styles.subHeader}>
        <Text style={styles.subHeaderText}>
          Tổng số ca đã ghi nhận: <Text style={{ fontWeight: '700', color: COLORS.primary, fontVariant: ['tabular-nums'] }}>{total}</Text>
        </Text>
      </View>

      {/* Content */}
      {isLoading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Đang tải lịch sử ca làm việc...</Text>
        </View>
      ) : (
        <FlatList
          data={shifts}
          keyExtractor={(item) => item.id}
          renderItem={renderShiftItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Wallet size={44} color={COLORS.textSecondary} style={{ opacity: 0.5, marginBottom: 12 }} />
              <Text style={styles.emptyTitle}>Chưa có lịch sử ca làm việc</Text>
              <Text style={styles.emptySubtitle}>
                Các ca làm việc sau khi bạn bấm chốt ca sẽ được lưu và hiển thị tại đây.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SIZES.padding_md,
    paddingVertical: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subHeader: {
    paddingHorizontal: SIZES.padding_md,
    paddingVertical: 9,
    backgroundColor: '#F1F5F9',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  subHeaderText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  listContent: {
    padding: SIZES.padding_md,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    padding: SIZES.padding_md,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 3,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  dateBlock: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    gap: 6,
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
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  timeText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 10,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metricCol: {
    flex: 1,
  },
  metricLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  metricValue: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  reconciledBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    padding: 8,
    borderRadius: 6,
    marginTop: 10,
  },
  reconciledText: {
    fontSize: 11,
    color: '#059669',
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  discrepancyAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 8,
    borderRadius: 6,
    marginTop: 10,
  },
  discrepancyText: {
    fontSize: 11,
    color: '#DC2626',
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  surplusAlert: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  surplusText: {
    fontSize: 11,
    color: '#2563EB',
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 30,
    lineHeight: 18,
  },
});
