import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  RefreshCw,
  CheckCircle2,
  ArrowLeft,
  DollarSign,
  MapPin,
  Clock,
  Check,
} from 'lucide-react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { COLORS, SIZES, TYPOGRAPHY, COMMON_STYLES } from '../../theme/theme';
import { useAppContext } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import {
  getQueue,
  dequeue,
  updateQueueItemError,
  deleteOfflinePhoto,
  markPermanentlyFailed,
  MAX_RETRIES,
  OfflineAction,
} from '../../lib/offlineQueue';
import {
  markStopArrivedApi,
  submitStopPodApi,
  failStopApi,
  isApiError,
} from '../../lib/api';
import { Stop } from '../../types/mobile';

const CompletedStopCard = React.memo(function CompletedStopCard({ item }: { item: Stop }) {
  const isSuccess = item.status === 'COMPLETED';
  const codAmount = item.order.cod_amount || 0;

  return (
    <View
      style={[
        COMMON_STYLES.card,
        styles.stopCard,
        { borderLeftColor: isSuccess ? '#059669' : '#DC2626' },
      ]}
    >
      <View style={styles.itemHeader}>
        <View style={styles.orderCodeBadge}>
          <Text style={styles.seqText}>#{item.sequence_no}</Text>
          <Text style={styles.orderCode}>{item.order.code}</Text>
        </View>

        {isSuccess ? (
          <View style={styles.statusBadgeSuccess}>
            <View style={[styles.badgeDot, { backgroundColor: '#059669' }]} />
            <Text style={styles.statusTextSuccess}>ĐÃ GIAO</Text>
          </View>
        ) : (
          <View style={styles.statusBadgeFailed}>
            <View style={[styles.badgeDot, { backgroundColor: '#DC2626' }]} />
            <Text style={styles.statusTextFailed}>THẤT BẠI</Text>
          </View>
        )}
      </View>

      {item.order.receiver_name ? (
        <Text style={styles.customerLine}>
          {item.order.receiver_name}{' '}
          {item.order.receiver_phone ? `• ${item.order.receiver_phone}` : ''}
        </Text>
      ) : null}

      <View style={styles.addressRow}>
        <MapPin color={COLORS.textSecondary} size={15} style={{ marginRight: 6, marginTop: 2 }} />
        <Text style={[TYPOGRAPHY.bodySecondary, { flex: 1 }]}>
          {item.order.delivery_address}
        </Text>
      </View>

      <View style={styles.itemFooter}>
        <View style={styles.codBadge}>
          <DollarSign
            color={isSuccess && codAmount > 0 ? '#059669' : COLORS.textSecondary}
            size={14}
          />
          <Text
            style={[
              styles.codAmountText,
              { color: isSuccess && codAmount > 0 ? '#059669' : COLORS.textSecondary },
            ]}
          >
            COD: {codAmount.toLocaleString('vi-VN')} VND
          </Text>
        </View>

        {item.arrived_at && (
          <View style={styles.timeBadge}>
            <Clock color={COLORS.textSecondary} size={13} style={{ marginRight: 4 }} />
            <Text style={styles.timeText}>
              {new Date(item.arrived_at).toLocaleTimeString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
});

export const HistorySyncScreen = () => {
  const { stops, refreshRoute } = useAppContext();
  const { token } = useAuth();
  const navigation = useNavigation();

  const [offlineQueue, setOfflineQueue] = useState<OfflineAction[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Load offline queue from AsyncStorage
  const loadQueue = useCallback(async () => {
    try {
      const items = await getQueue();
      setOfflineQueue(items);
    } catch (err) {
      console.warn('[HistorySyncScreen] Error loading queue:', err);
    }
  }, []);

  // Reload queue whenever screen gains focus
  useFocusEffect(
    useCallback(() => {
      loadQueue().catch(() => {});
    }, [loadQueue]),
  );

  const completedStops = useMemo(
    () => stops.filter((s) => s.status === 'COMPLETED' || s.status === 'FAILED'),
    [stops],
  );

  const extractCompletedStopKey = useCallback((item: Stop) => item.id, []);
  const renderCompletedStopItem = useCallback(
    ({ item }: { item: Stop }) => <CompletedStopCard item={item} />,
    [],
  );

  // Pull-to-refresh
  const onRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([loadQueue(), refreshRoute()]);
    } catch (err) {
      console.warn('[HistorySyncScreen] Refresh failed:', err);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Sync offline actions with backend
  const handleSyncAll = async () => {
    if (!token) {
      Alert.alert('Chưa đăng nhập', 'Vui lòng đăng nhập lại để đồng bộ dữ liệu lên máy chủ.');
      return;
    }

    if (offlineQueue.length === 0) {
      Alert.alert('Thông báo', 'Hàng chờ ngoại tuyến trống.');
      return;
    }

    setIsSyncing(true);
    let successCount = 0;
    let failureCount = 0;

    const currentItems = [...offlineQueue];

    for (const action of currentItems) {
      try {
        switch (action.type) {
          case 'MARK_ARRIVED':
            await markStopArrivedApi(action.stopId, token);
            break;

          case 'SUBMIT_POD': {
            const payload = action.payload || {};
            await submitStopPodApi(
              action.stopId,
              payload.photoUri || '',
              payload.codCollected !== undefined ? Number(payload.codCollected) : undefined,
              payload.notes,
              token,
            );
            break;
          }

          case 'FAIL_STOP': {
            const payload = action.payload || {};
            await failStopApi(
              action.stopId,
              {
                action: payload.action || 'FAILED',
                failureReason: payload.failureReason || 'Không giao được hàng',
                rescheduledDate: payload.rescheduledDate,
                photoUri: payload.photoUri,
              },
              token,
            );
            break;
          }

          default:
            console.warn('[HistorySyncScreen] Unknown offline action type:', action.type);
        }

        // Successfully synced -> remove from queue and delete photo
        await dequeue(action.id);
        if (action.payload?.photoUri) {
          await deleteOfflinePhoto(action.payload.photoUri);
        }
        successCount++;
      } catch (err) {
        if (isApiError(err)) {
          if (err.status === 409) {
            // Idempotent: điểm dừng đã được xác nhận trước đó -> dọn hàng chờ và xóa ảnh
            await dequeue(action.id);
            if (action.payload?.photoUri) {
              await deleteOfflinePhoto(action.payload.photoUri);
            }
            successCount++;
            continue;
          }

          if (err.status === 400 || err.status === 404) {
            // Lỗi nghiệp vụ 400/404: KHÔNG xóa ảnh POD và KHÔNG tăng successCount -> cách ly để bảo toàn dữ liệu
            failureCount++;
            await updateQueueItemError(action.id, err.message);
            await markPermanentlyFailed(action.id);
            continue;
          }
        }

        failureCount++;
        const errorMsg = isApiError(err) ? err.message : 'Lỗi kết nối';
        await updateQueueItemError(action.id, errorMsg);
        if (action.retryCount + 1 >= MAX_RETRIES) {
          await markPermanentlyFailed(action.id);
        }
        console.warn(`[HistorySyncScreen] Failed syncing action ${action.id}:`, err);
      }
    }

    // Refresh state
    await loadQueue();
    try {
      await refreshRoute();
    } catch {
      // Ignored
    }

    setIsSyncing(false);

    if (failureCount === 0) {
      Alert.alert('Đồng bộ hoàn tất', `Đã đồng bộ thành công ${successCount} mục lên máy chủ.`);
    } else {
      Alert.alert(
        'Kết quả đồng bộ',
        `Đã đồng bộ thành công: ${successCount} mục.\nThất bại: ${failureCount} mục (vẫn được lưu trong hàng chờ ngoại tuyến để thử lại sau).`,
      );
    }
  };

  return (
    <SafeAreaView style={COMMON_STYLES.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ArrowLeft color={COLORS.textPrimary} size={20} />
        </TouchableOpacity>
        <Text style={TYPOGRAPHY.header}>Lịch sử & Đồng bộ</Text>
      </View>

      {/* Slim High-Contrast Offline Sync Banner */}
      {offlineQueue.length > 0 ? (
        <View style={styles.syncBanner}>
          <View style={styles.syncInfo}>
            <RefreshCw color="#FBBF24" size={17} style={{ marginRight: 8 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.syncText}>
                {offlineQueue.length} tác vụ chờ đồng bộ ngoại tuyến
              </Text>
              <Text style={styles.syncSubText}>Dữ liệu POD/Điểm dừng đã lưu an toàn</Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.syncButton, isSyncing && { opacity: 0.7 }]}
            onPress={handleSyncAll}
            disabled={isSyncing}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Text style={styles.syncButtonText}>Đồng bộ ngay</Text>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.syncedBanner}>
          <Check color={COLORS.success} size={16} style={{ marginRight: 8 }} />
          <Text style={styles.syncedText}>Tất cả dữ liệu đã được đồng bộ trực tuyến</Text>
        </View>
      )}

      {/* List of Delivered & Failed Stops */}
      <FlatList
        data={completedStops}
        keyExtractor={extractCompletedStopKey}
        renderItem={renderCompletedStopItem}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews={true}
        contentContainerStyle={{ padding: SIZES.padding_md, paddingBottom: 80 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[COLORS.primary]}
          />
        }
        ListHeaderComponent={
          completedStops.length > 0 ? (
            <Text style={styles.listHeaderLabel}>
              DANH SÁCH ĐƠN HÀNG TRONG NGÀY ({completedStops.length})
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <CheckCircle2 color={COLORS.textSecondary} size={44} style={{ opacity: 0.4, marginBottom: 12 }} />
            <Text style={TYPOGRAPHY.title}>Chưa có đơn hoàn thành</Text>
            <Text style={[TYPOGRAPHY.bodySecondary, { textAlign: 'center', marginTop: 4 }]}>
              Các đơn hàng sau khi giao hoặc báo thất bại sẽ hiển thị tại đây.
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SIZES.padding_md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  syncBanner: {
    backgroundColor: '#0F172A',
    paddingHorizontal: SIZES.padding_md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  syncInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 8,
  },
  syncText: {
    color: '#F8FAFC',
    fontWeight: '700',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  syncSubText: {
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 1,
  },
  syncButton: {
    backgroundColor: '#D92D20',
    minHeight: 38,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
  },
  syncButtonText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 12,
  },
  syncedBanner: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: SIZES.padding_md,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#A7F3D0',
  },
  syncedText: {
    color: '#059669',
    fontSize: 12,
    fontWeight: '600',
  },
  listHeaderLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#64748B',
    marginBottom: 12,
    fontVariant: ['tabular-nums'],
  },
  stopCard: {
    marginBottom: 12,
    borderLeftWidth: 3,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderCodeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  seqText: {
    fontWeight: '800',
    color: COLORS.primary,
    marginRight: 6,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  orderCode: {
    fontWeight: '700',
    fontSize: 14,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  customerLine: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 8,
    fontVariant: ['tabular-nums'],
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 6,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  statusBadgeSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusTextSuccess: {
    color: COLORS.success,
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadgeFailed: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusTextFailed: {
    color: COLORS.danger,
    fontSize: 11,
    fontWeight: '700',
  },
  itemFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  codBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  codAmountText: {
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 2,
    fontVariant: ['tabular-nums'],
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 48,
    marginTop: 40,
  },
});
