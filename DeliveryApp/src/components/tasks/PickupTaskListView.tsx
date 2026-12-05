import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Building2,
  ChevronRight,
  MapPin,
  Navigation,
  Package,
  Phone,
  RefreshCw,
} from 'lucide-react-native';
import { COLORS, SIZES, TYPOGRAPHY } from '../../theme/theme';
import { PickupTaskItem } from '../../types/mobile';
import { getPickupStatusMeta } from '../../screens/tasks/PickupDetailScreen';

interface PickupTaskListViewProps {
  tasks: PickupTaskItem[];
  isLoading: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onPressTask: (taskId: string) => void;
  onCallShop: (phone?: string | null, name?: string | null) => void;
  onNavigatePickup: (
    lat?: number | null,
    lng?: number | null,
    address?: string | null,
    name?: string | null,
    phone?: string | null,
    orderCode?: string | null,
  ) => void;
}

export const PickupTaskListView: React.FC<PickupTaskListViewProps> = ({
  tasks,
  isLoading,
  isRefreshing,
  onRefresh,
  onPressTask,
  onCallShop,
  onNavigatePickup,
}) => {
  if (isLoading && tasks.length === 0) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={[TYPOGRAPHY.bodySecondary, { marginTop: 12 }]}>
          Đang tải danh sách nhiệm vụ lấy hàng...
        </Text>
      </View>
    );
  }

  if (tasks.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyIconCircle}>
          <Package color={COLORS.inactive} size={38} />
        </View>
        <Text style={[TYPOGRAPHY.title, { marginTop: 14 }]}>Chưa có nhiệm vụ lấy hàng</Text>
        <Text style={[TYPOGRAPHY.bodySecondary, styles.emptyText]}>
          Khi điều phối viên phân công đơn lấy hàng mới, danh sách sẽ hiển thị tại đây.
        </Text>
        <TouchableOpacity style={styles.reloadBtn} onPress={onRefresh}>
          <RefreshCw color="#FFF" size={16} />
          <Text style={styles.reloadBtnText}>Làm mới</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <FlatList
      data={tasks}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.listContent}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={onRefresh}
          colors={[COLORS.primary]}
          tintColor={COLORS.primary}
        />
      }
      renderItem={({ item }) => {
        const meta = getPickupStatusMeta(item.status);
        const order = item.order;
        const isTerminal =
          item.status === 'COMPLETED' || item.status === 'FAILED' || item.status === 'CANCELLED';

        return (
          <TouchableOpacity
            style={[styles.card, isTerminal && styles.cardTerminal]}
            activeOpacity={0.85}
            onPress={() => onPressTask(item.id)}
          >
            <View style={styles.cardHeader}>
              <Text style={styles.orderCode} numberOfLines={1}>
                {order?.code || 'Đơn lấy hàng'}
              </Text>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: meta.bgColor, borderColor: meta.borderColor },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: meta.color }]}>{meta.label}</Text>
              </View>
            </View>

            <View style={styles.body}>
              <View style={styles.shopRow}>
                <Text style={styles.shopName} numberOfLines={1}>
                  {order?.senderName || 'Shop online'}
                </Text>
                {order?.senderPhone ? (
                  <Text style={styles.shopPhone}>{order.senderPhone}</Text>
                ) : null}
              </View>

              <View style={styles.infoRow}>
                <MapPin color={COLORS.textSecondary} size={14} style={{ marginTop: 2 }} />
                <Text style={styles.addressText} numberOfLines={2}>
                  {order?.pickupAddress || 'Chưa có địa chỉ lấy hàng'}
                </Text>
              </View>

              <View style={styles.hubRow}>
                <Building2 color="#4F46E5" size={14} />
                <Text style={styles.hubText} numberOfLines={1}>
                  Về Hub: {item.targetHub?.name || 'Hub tiếp nhận'}
                </Text>
                <View style={styles.detailHint}>
                  <Text style={styles.detailHintText}>Chi tiết</Text>
                  <ChevronRight color={COLORS.inactive} size={15} />
                </View>
              </View>
            </View>

            <View style={styles.footer}>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => onCallShop(order?.senderPhone, order?.senderName)}
              >
                <Phone color="#0F172A" size={14} />
                <Text style={[styles.actionText, { color: '#0F172A' }]}>Gọi Shop</Text>
              </TouchableOpacity>
              <View style={styles.divider} />
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() =>
                  onNavigatePickup(
                    order?.pickupLatitude,
                    order?.pickupLongitude,
                    order?.pickupAddress,
                    order?.senderName,
                    order?.senderPhone,
                    order?.code,
                  )
                }
              >
                <Navigation color="#2563EB" size={14} />
                <Text style={[styles.actionText, { color: '#2563EB' }]}>Chỉ đường</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        );
      }}
    />
  );
};

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 16,
  },
  reloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
  },
  reloadBtnText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 13,
  },
  listContent: {
    padding: SIZES.padding_md,
    paddingBottom: 28,
    gap: 12,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.radius_md,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  cardTerminal: {
    opacity: 0.78,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  orderCode: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  body: {
    padding: 14,
    gap: 8,
  },
  shopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  shopName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flex: 1,
  },
  shopPhone: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  addressText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  hubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  hubText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#4338CA',
  },
  detailHint: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailHintText: {
    fontSize: 12,
    color: COLORS.inactive,
  },
  footer: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#FAFAFA',
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  divider: {
    width: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 8,
  },
});
