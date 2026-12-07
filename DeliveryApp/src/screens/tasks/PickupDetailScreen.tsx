import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Phone,
  Play,
  Truck,
  User,
  XCircle,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { COLORS, COMMON_STYLES, SIZES, TYPOGRAPHY } from '../../theme/theme';
import { useAppContext } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  confirmDriverPickedUpApi,
  failDriverPickupApi,
  fetchDriverPickupDetailApi,
  handoverDriverPickupHubApi,
  isApiError,
  startDriverPickupApi,
} from '../../lib/api';
import {
  getPickupTaskAvailableActions,
  PickupTaskItem,
  PickupTaskStatus,
} from '../../types/mobile';
import { TaskStackParamList } from '../../navigation/TaskStackNavigator';
import { compressImageUnder1MB } from '../../lib/imageCompressor';

const QUICK_FAIL_REASONS = [
  'Shop đóng cửa / không có người trực',
  'Không liên lạc được với người gửi',
  'Hàng chưa đóng gói xong',
  'Địa chỉ lấy hàng không chính xác',
];

const ORDER_STATUS_LABELS: Record<string, string> = {
  CREATED: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  PICKUP_ASSIGNED: 'Chờ lấy hàng',
  PICKING_UP: 'Đang đến lấy',
  PICKED_UP: 'Đã lấy hàng',
  AT_HUB: 'Đã nhập bưu cục',
  READY_FOR_TRANSFER: 'Chờ trung chuyển',
  IN_TRANSFER: 'Đang trung chuyển',
  NEW: 'Sẵn sàng giao',
  ASSIGNED: 'Đã phân công',
  IN_TRANSIT: 'Đang giao',
  DELIVERED: 'Giao thành công',
  FAILED: 'Giao thất bại',
  RESCHEDULED: 'Hẹn giao lại',
  RETURNING: 'Đang hoàn hàng',
  RETURNED: 'Đã hoàn hàng',
  CANCELLED: 'Đã hủy',
};

export function getPickupStatusMeta(status: PickupTaskStatus): {
  label: string;
  color: string;
  bgColor: string;
  borderColor: string;
} {
  switch (status) {
    case 'ASSIGNED':
      return {
        label: 'Chờ đến lấy',
        color: '#4338CA',
        bgColor: '#EEF2FF',
        borderColor: '#C7D2FE',
      };
    case 'PICKING_UP':
      return {
        label: 'Đang đến lấy hàng',
        color: '#1D4ED8',
        bgColor: '#DBEAFE',
        borderColor: '#93C5FD',
      };
    case 'PICKED_UP':
      return {
        label: 'Đã lấy hàng · Mang về Hub',
        color: '#0E7490',
        bgColor: '#CFFAFE',
        borderColor: '#67E8F9',
      };
    case 'HANDOVER_PENDING':
      return {
        label: 'Chờ Hub xác nhận nhập kho',
        color: '#B45309',
        bgColor: '#FEF3C7',
        borderColor: '#FCD34D',
      };
    case 'COMPLETED':
      return {
        label: 'Hub đã xác nhận nhập kho',
        color: '#15803D',
        bgColor: '#DCFCE7',
        borderColor: '#86EFAC',
      };
    case 'FAILED':
      return {
        label: 'Lấy hàng thất bại',
        color: '#B91C1C',
        bgColor: '#FEE2E2',
        borderColor: '#FCA5A5',
      };
    case 'CANCELLED':
      return {
        label: 'Đã hủy phân công',
        color: '#4B5563',
        bgColor: '#F3F4F6',
        borderColor: '#D1D5DB',
      };
    default:
      return {
        label: status,
        color: '#334155',
        bgColor: '#F1F5F9',
        borderColor: '#CBD5E1',
      };
  }
}

export const PickupDetailScreen = () => {
  const { pickupTasks, refreshPickups } = useAppContext();
  const { token, logout } = useAuth();
  const toast = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<TaskStackParamList>>();
  const route = useRoute<RouteProp<TaskStackParamList, 'PickupDetail'>>();
  const taskId = route.params.taskId;

  const [detailTask, setDetailTask] = useState<PickupTaskItem | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Optional pickup photo & note when PICKING_UP -> PICKED_UP
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [pickupNote, setPickupNote] = useState('');

  // Fail pickup modal
  const [failModalVisible, setFailModalVisible] = useState(false);
  const [failReason, setFailReason] = useState('');

  const loadDetail = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const res = await fetchDriverPickupDetailApi(taskId, token);
      if (res?.success && res.data) {
        setDetailTask(res.data);
      }
    } catch (err) {
      if (isApiError(err) && err.status === 401) {
        logout();
      }
    } finally {
      setIsLoading(false);
    }
  }, [taskId, token, logout]);

  useFocusEffect(
    useCallback(() => {
      loadDetail();
    }, [loadDetail]),
  );

  const task = detailTask || pickupTasks.find((t) => t.id === taskId) || null;

  if (!task) {
    return (
      <SafeAreaView style={COMMON_STYLES.container} edges={['top']}>
        <View style={styles.centerBox}>
          {isLoading ? (
            <ActivityIndicator size="large" color={COLORS.primary} />
          ) : (
            <>
              <Text style={TYPOGRAPHY.body}>Không tìm thấy nhiệm vụ lấy hàng</Text>
              <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginTop: 16 }}>
                <Text style={{ color: COLORS.primary, fontWeight: '700' }}>Quay lại</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const order = task.order;
  const statusMeta = getPickupStatusMeta(task.status);
  const allowedActions = getPickupTaskAvailableActions(task.status);

  const handleCall = (phone?: string | null) => {
    const clean = (phone || '').replace(/[^0-9+]/g, '');
    if (!clean) {
      Alert.alert('Không có số điện thoại', 'Người gửi chưa cung cấp số điện thoại liên hệ.');
      return;
    }
    Linking.openURL(`tel:${clean}`).catch(() => {
      Alert.alert('Lỗi', 'Không thể mở ứng dụng gọi điện.');
    });
  };

  const handleSms = (phone?: string | null) => {
    const clean = (phone || '').replace(/[^0-9+]/g, '');
    if (!clean) return;
    Linking.openURL(`sms:${clean}`).catch(() => {
      Alert.alert('Lỗi', 'Không thể mở ứng dụng nhắn tin.');
    });
  };

  const handleOpenMap = (lat?: number | null, lng?: number | null, address?: string | null, name?: string) => {
    const nLat = Number(lat);
    const nLng = Number(lng);
    if (Number.isFinite(nLat) && Number.isFinite(nLng) && (nLat !== 0 || nLng !== 0)) {
      navigation.navigate('LiveNavigationScreen', {
        destination: { latitude: nLat, longitude: nLng },
        address: address || '',
        customerName: name || 'Điểm lấy hàng',
        customerPhone: order?.senderPhone || undefined,
        orderCode: order?.code,
      });
      return;
    }
    if (address?.trim()) {
      const encoded = encodeURIComponent(address.trim());
      const url = Platform.select({
        ios: `maps:0,0?q=${encoded}`,
        android: `geo:0,0?q=${encoded}`,
        default: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
      });
      Linking.openURL(url!).catch(() => {
        Alert.alert('Lỗi', 'Không thể mở bản đồ.');
      });
      return;
    }
    Alert.alert('Thiếu địa chỉ', 'Chưa có tọa độ hoặc địa chỉ hợp lệ để chỉ đường.');
  };

  const handleApiError = (err: unknown, fallbackTitle: string) => {
    if (isApiError(err)) {
      if (err.status === 401) {
        Alert.alert('Phiên đăng nhập hết hạn', 'Vui lòng đăng nhập lại.', [
          { text: 'Đồng ý', onPress: () => logout() },
        ]);
        return;
      }
      Alert.alert(fallbackTitle, err.message);
    } else {
      Alert.alert('Lỗi kết nối', 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.');
    }
  };

  const handleTakePickupPhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Quyền Camera', 'Vui lòng cấp quyền Camera để chụp ảnh kiện hàng.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.75,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        try {
          const compressed = await compressImageUnder1MB(res.assets[0].uri);
          setPhotoUri(compressed);
        } catch {
          setPhotoUri(res.assets[0].uri);
        }
      }
    } catch {
      Alert.alert('Lỗi Camera', 'Không thể mở camera.');
    }
  };

  const handleStartPickup = () => {
    if (isSubmitting || !token) return;
    Alert.alert(
      'Bắt đầu đi lấy hàng',
      `Xác nhận bạn bắt đầu di chuyển đến địa chỉ của Shop cho đơn ${order?.code ?? ''}?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Bắt đầu',
          onPress: async () => {
            setIsSubmitting(true);
            try {
              const res = await startDriverPickupApi(task.id, token);
              if (res?.data) setDetailTask(res.data);
              await refreshPickups();
              toast.success('Đã cập nhật trạng thái', 'Bạn đang trên đường đến lấy hàng.');
            } catch (err) {
              handleApiError(err, 'Không thể bắt đầu lấy hàng');
            } finally {
              setIsSubmitting(false);
            }
          },
        },
      ],
    );
  };

  const handleConfirmPickedUp = () => {
    if (isSubmitting || !token) return;
    Alert.alert(
      'Xác nhận đã lấy hàng',
      `Bạn xác nhận đã nhận đủ kiện hàng của đơn ${order?.code ?? ''} từ Shop?`,
      [
        { text: 'Kiểm tra lại', style: 'cancel' },
        {
          text: 'Đã lấy hàng',
          onPress: async () => {
            setIsSubmitting(true);
            try {
              const res = await confirmDriverPickedUpApi(
                task.id,
                { note: pickupNote, photoUri },
                token,
              );
              if (res?.data) setDetailTask(res.data);
              setPhotoUri(null);
              setPickupNote('');
              await refreshPickups();
              toast.success('Đã lấy hàng thành công', 'Hãy mang kiện hàng về bàn giao tại Hub đích.');
            } catch (err) {
              handleApiError(err, 'Không thể xác nhận đã lấy hàng');
            } finally {
              setIsSubmitting(false);
            }
          },
        },
      ],
    );
  };

  const handleHandoverHub = () => {
    if (isSubmitting || !token) return;
    const hubName = task.targetHub?.name || 'Hub tiếp nhận';
    Alert.alert(
      'Bàn giao hàng về Hub',
      `Xác nhận bạn đã bàn giao kiện ${order?.code ?? ''} tại ${hubName}?\n\nLưu ý: Đơn hàng sẽ chuyển sang trạng thái chờ nhân viên Hub quét xác nhận nhập kho.`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xác nhận bàn giao',
          onPress: async () => {
            setIsSubmitting(true);
            try {
              const res = await handoverDriverPickupHubApi(task.id, undefined, token);
              if (res?.data) setDetailTask(res.data);
              await refreshPickups();
              toast.success(
                'Đã gửi yêu cầu bàn giao',
                'Vui lòng đợi nhân viên Hub quét mã xác nhận nhập kho.',
              );
            } catch (err) {
              handleApiError(err, 'Không thể bàn giao về Hub');
            } finally {
              setIsSubmitting(false);
            }
          },
        },
      ],
    );
  };

  const handleSubmitFail = async () => {
    if (isSubmitting || !token) return;
    const trimmed = failReason.trim();
    if (!trimmed) {
      Alert.alert('Thiếu lý do', 'Vui lòng chọn hoặc nhập lý do lấy hàng thất bại.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await failDriverPickupApi(task.id, { failureReason: trimmed }, token);
      if (res?.data) setDetailTask(res.data);
      setFailModalVisible(false);
      setFailReason('');
      await refreshPickups();
      toast.warning('Đã báo lấy hàng thất bại', 'Đơn hàng đã trả về điều phối để xử lý.');
    } catch (err) {
      handleApiError(err, 'Không thể báo thất bại');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={COMMON_STYLES.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft color={COLORS.textPrimary} size={22} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={TYPOGRAPHY.header}>{order?.code || 'Chi tiết lấy hàng'}</Text>
          <Text style={styles.headerSub}>Nhiệm vụ lấy hàng First-Mile</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Status Banner */}
        <View
          style={[
            styles.statusCard,
            { backgroundColor: statusMeta.bgColor, borderColor: statusMeta.borderColor },
          ]}
        >
          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: statusMeta.color }]}>
              {statusMeta.label}
            </Text>
            <Text style={styles.statusCode}>{task.status}</Text>
          </View>
          {order?.status && (
            <Text style={styles.orderStatusHint}>
              Trạng thái đơn hàng hiện tại:{' '}
              <Text style={{ fontWeight: '700' }}>
                {ORDER_STATUS_LABELS[order.status] ?? order.status}
              </Text>
            </Text>
          )}
          {task.failureReason && (
            <Text style={styles.failReasonText}>Lý do: {task.failureReason}</Text>
          )}
        </View>

        {/* Shop / Pickup Point Card */}
        <View style={COMMON_STYLES.card}>
          <Text style={TYPOGRAPHY.title}>Điểm lấy hàng (Shop / Người gửi)</Text>
          <View style={styles.contactRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.personName}>{order?.senderName || 'Shop online'}</Text>
              <Text style={TYPOGRAPHY.bodySecondary}>{order?.senderPhone || 'Chưa có SĐT'}</Text>
            </View>
            <View style={styles.contactBtns}>
              <TouchableOpacity
                style={[styles.circleBtn, { backgroundColor: '#16A34A' }]}
                onPress={() => handleCall(order?.senderPhone)}
              >
                <Phone color="#FFF" size={18} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.circleBtn, { backgroundColor: '#2563EB' }]}
                onPress={() => handleSms(order?.senderPhone)}
              >
                <MessageCircle color="#FFF" size={18} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.addressBox}>
            <MapPin color={COLORS.primary} size={18} style={{ marginTop: 2 }} />
            <Text style={styles.addressText}>{order?.pickupAddress || 'Chưa có địa chỉ lấy hàng'}</Text>
          </View>

          <TouchableOpacity
            style={styles.mapBtn}
            onPress={() =>
              handleOpenMap(
                order?.pickupLatitude,
                order?.pickupLongitude,
                order?.pickupAddress,
                order?.senderName || 'Shop',
              )
            }
          >
            <Navigation color="#2563EB" size={16} />
            <Text style={styles.mapBtnText}>Chỉ đường đến điểm lấy hàng</Text>
          </TouchableOpacity>
        </View>

        {/* Receiver / Delivery Destination Card */}
        {order ? (
          <View style={[COMMON_STYLES.card, { marginTop: SIZES.padding_md }]}>
            <View style={styles.rowHeader}>
              <User color={COLORS.primary} size={18} />
              <Text style={[TYPOGRAPHY.title, { marginLeft: 8 }]}>Người nhận (Điểm giao)</Text>
            </View>
            <View style={styles.contactRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.personName}>{order.receiverName || 'Người nhận'}</Text>
                <Text style={TYPOGRAPHY.bodySecondary}>
                  {order.receiverPhone || 'Chưa có SĐT người nhận'}
                </Text>
              </View>
              {order.receiverPhone ? (
                <View style={styles.contactBtns}>
                  <TouchableOpacity
                    style={[styles.circleBtn, { backgroundColor: '#16A34A' }]}
                    onPress={() => handleCall(order.receiverPhone)}
                  >
                    <Phone color="#FFF" size={18} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.circleBtn, { backgroundColor: '#2563EB' }]}
                    onPress={() => handleSms(order.receiverPhone)}
                  >
                    <MessageCircle color="#FFF" size={18} />
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
            <View style={styles.addressBox}>
              <MapPin color="#0F766E" size={18} style={{ marginTop: 2 }} />
              <Text style={styles.addressText}>
                {order.deliveryAddress || 'Chưa có địa chỉ giao hàng'}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Target Hub Card */}
        <View style={[COMMON_STYLES.card, { marginTop: SIZES.padding_md }]}>
          <View style={styles.rowHeader}>
            <Building2 color="#4F46E5" size={18} />
            <Text style={[TYPOGRAPHY.title, { marginLeft: 8 }]}>Hub bàn giao đích</Text>
          </View>
          <Text style={[styles.personName, { marginTop: 8 }]}>
            {task.targetHub?.name || 'Hub tiếp nhận'}
          </Text>
          <Text style={[TYPOGRAPHY.bodySecondary, { marginTop: 4 }]}>
            {task.targetHub?.address || '—'}
          </Text>
          {task.targetHub && (
            <TouchableOpacity
              style={[styles.mapBtn, { marginTop: 10 }]}
              onPress={() =>
                handleOpenMap(
                  task.targetHub?.latitude,
                  task.targetHub?.longitude,
                  task.targetHub?.address,
                  task.targetHub?.name,
                )
              }
            >
              <Navigation color="#4F46E5" size={16} />
              <Text style={[styles.mapBtnText, { color: '#4F46E5' }]}>Chỉ đường về Hub</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Parcel & Order Full Summary */}
        <View style={[COMMON_STYLES.card, { marginTop: SIZES.padding_md }]}>
          <View style={styles.rowHeader}>
            <Package color={COLORS.textSecondary} size={18} />
            <Text style={[TYPOGRAPHY.title, { marginLeft: 8 }]}>Chi tiết đơn hàng &amp; Cước phí</Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={styles.metaKey}>Mã vận đơn:</Text>
            <Text style={styles.metaVal}>{order?.code || '—'}</Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={styles.metaKey}>Gói dịch vụ:</Text>
            <Text style={styles.metaVal}>
              {order?.serviceType === 'EXPRESS' ? 'Hỏa tốc (EXPRESS)' : 'Tiêu chuẩn (STANDARD)'}
            </Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={styles.metaKey}>Người trả cước:</Text>
            <Text style={styles.metaVal}>
              {order?.feePayer === 'RECEIVER' ? 'Người nhận trả ship' : 'Shop trả ship'}
            </Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={styles.metaKey}>Tên hàng:</Text>
            <Text style={styles.metaVal}>{order?.itemName || 'Kiện hàng tiêu chuẩn'}</Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={styles.metaKey}>Khối lượng / Thể tích:</Text>
            <Text style={styles.metaVal}>
              {order?.weightKg ?? 0} kg
              {order?.volumeM3 ? ` · ${order.volumeM3} m³` : ''}
            </Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={styles.metaKey}>Tiền COD:</Text>
            <Text style={styles.metaVal}>
              {(order?.codAmount ?? 0).toLocaleString('vi-VN')} ₫
            </Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={styles.metaKey}>Cước vận chuyển:</Text>
            <Text style={styles.metaVal}>
              {(order?.deliveryFee ?? 0).toLocaleString('vi-VN')} ₫
              {order?.insuranceFee && order.insuranceFee > 0
                ? ` (+BH ${order.insuranceFee.toLocaleString('vi-VN')} ₫)`
                : ''}
            </Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={styles.metaKey}>Tổng thu người nhận:</Text>
            <Text style={[styles.metaVal, { color: COLORS.primary }]}>
              {(order?.driverCollectAmount ?? order?.codAmount ?? 0).toLocaleString('vi-VN')} ₫
            </Text>
          </View>
          {order?.notes ? (
            <View style={styles.metaLine}>
              <Text style={styles.metaKey}>Ghi chú:</Text>
              <Text style={styles.metaVal}>{order.notes}</Text>
            </View>
          ) : null}
        </View>

        {/* Optional Photo & Note when PICKING_UP */}
        {task.status === 'PICKING_UP' && (
          <View style={[COMMON_STYLES.card, { marginTop: SIZES.padding_md }]}>
            <Text style={TYPOGRAPHY.title}>Ghi nhận lấy hàng (tùy chọn)</Text>
            <TouchableOpacity style={styles.photoBtn} onPress={handleTakePickupPhoto}>
              <Camera color={COLORS.primary} size={18} />
              <Text style={styles.photoBtnText}>
                {photoUri ? 'Chụp lại ảnh kiện hàng' : 'Chụp ảnh kiện hàng tại Shop'}
              </Text>
            </TouchableOpacity>
            {photoUri && (
              <Image source={{ uri: photoUri }} style={styles.photoPreview} resizeMode="cover" />
            )}
            <TextInput
              style={styles.noteInput}
              placeholder="Ghi chú lúc nhận hàng (VD: Đã kiểm đủ kiện)..."
              value={pickupNote}
              onChangeText={setPickupNote}
              editable={!isSubmitting}
            />
          </View>
        )}
      </ScrollView>

      {/* Bottom State-Based Action Bar */}
      <View style={styles.footer}>
        {task.status === 'ASSIGNED' && (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[COMMON_STYLES.dangerButton, styles.failBtn]}
              onPress={() => setFailModalVisible(true)}
              disabled={isSubmitting}
            >
              <XCircle color={COLORS.danger} size={16} />
              <Text style={COMMON_STYLES.dangerButtonText}>Thất bại</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[COMMON_STYLES.primaryButton, styles.mainBtn, isSubmitting && { opacity: 0.6 }]}
              onPress={handleStartPickup}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFF" size="small" />
              ) : (
                <>
                  <Play color="#FFF" size={16} style={{ marginRight: 6 }} />
                  <Text style={TYPOGRAPHY.buttonText}>Bắt đầu đi lấy</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {task.status === 'PICKING_UP' && (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[COMMON_STYLES.dangerButton, styles.failBtn]}
              onPress={() => setFailModalVisible(true)}
              disabled={isSubmitting}
            >
              <XCircle color={COLORS.danger} size={16} />
              <Text style={COMMON_STYLES.dangerButtonText}>Báo thất bại</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[COMMON_STYLES.successButton, styles.mainBtn, isSubmitting && { opacity: 0.6 }]}
              onPress={handleConfirmPickedUp}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFF" size="small" />
              ) : (
                <>
                  <CheckCircle2 color="#FFF" size={16} style={{ marginRight: 6 }} />
                  <Text style={TYPOGRAPHY.buttonText}>Đã lấy hàng</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {task.status === 'PICKED_UP' && (
          <TouchableOpacity
            style={[
              COMMON_STYLES.primaryButton,
              { backgroundColor: '#0E7490' },
              isSubmitting && { opacity: 0.6 },
            ]}
            onPress={handleHandoverHub}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#FFF" size="small" />
            ) : (
              <>
                <Truck color="#FFF" size={18} style={{ marginRight: 8 }} />
                <Text style={TYPOGRAPHY.buttonText}>BÀN GIAO VỀ HUB</Text>
              </>
            )}
          </TouchableOpacity>
        )}

        {allowedActions.length === 0 && (
          <View
            style={[
              styles.readonlyBanner,
              { backgroundColor: statusMeta.bgColor, borderColor: statusMeta.borderColor },
            ]}
          >
            {task.status === 'HANDOVER_PENDING' ? (
              <Clock color={statusMeta.color} size={18} />
            ) : task.status === 'COMPLETED' ? (
              <CheckCircle2 color={statusMeta.color} size={18} />
            ) : (
              <AlertCircle color={statusMeta.color} size={18} />
            )}
            <Text style={[styles.readonlyText, { color: statusMeta.color }]}>
              {task.status === 'HANDOVER_PENDING'
                ? 'Đã bàn giao — đang chờ nhân viên Hub quét xác nhận nhập kho'
                : statusMeta.label}
            </Text>
          </View>
        )}
      </View>

      {/* Failure Reason Modal */}
      <Modal visible={failModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={TYPOGRAPHY.title}>Báo lấy hàng thất bại</Text>
            <Text style={[TYPOGRAPHY.bodySecondary, { marginTop: 4, marginBottom: 12 }]}>
              Đơn hàng sẽ quay về điều phối (CONFIRMED) để phân công lấy lại.
            </Text>
            <View style={{ gap: 8, marginBottom: 12 }}>
              {QUICK_FAIL_REASONS.map((r) => (
                <TouchableOpacity
                  key={r}
                  style={[
                    styles.reasonChip,
                    failReason === r && styles.reasonChipSelected,
                  ]}
                  onPress={() => setFailReason(r)}
                >
                  <Text
                    style={[
                      styles.reasonChipText,
                      failReason === r && styles.reasonChipTextSelected,
                    ]}
                  >
                    {r}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.noteInput}
              placeholder="Hoặc nhập lý do cụ thể..."
              value={failReason}
              onChangeText={setFailReason}
              multiline
            />
            <View style={[styles.actionRow, { marginTop: 16 }]}>
              <TouchableOpacity
                style={[styles.cancelModalBtn, { flex: 1 }]}
                onPress={() => setFailModalVisible(false)}
                disabled={isSubmitting}
              >
                <Text style={{ color: COLORS.textPrimary, fontWeight: '600' }}>Đóng</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[COMMON_STYLES.primaryButton, { flex: 1, backgroundColor: COLORS.danger }]}
                onPress={handleSubmitFail}
                disabled={isSubmitting}
              >
                <Text style={TYPOGRAPHY.buttonText}>
                  {isSubmitting ? 'Đang gửi...' : 'Xác nhận thất bại'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SIZES.padding_md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: {
    marginRight: 14,
  },
  headerSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  scrollContent: {
    padding: SIZES.padding_md,
    paddingBottom: 120,
  },
  statusCard: {
    padding: 14,
    borderRadius: SIZES.radius_md,
    borderWidth: 1,
    marginBottom: SIZES.padding_md,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  statusCode: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  orderStatusHint: {
    fontSize: 12,
    color: '#475569',
    marginTop: 4,
  },
  failReasonText: {
    fontSize: 12,
    color: '#991B1B',
    marginTop: 6,
    fontWeight: '600',
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    marginBottom: 12,
  },
  personName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  contactBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addressBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.background,
    padding: 12,
    borderRadius: SIZES.radius_sm,
  },
  addressText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
    lineHeight: 20,
  },
  mapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: SIZES.radius_sm,
    backgroundColor: '#EFF6FF',
  },
  mapBtnText: {
    color: '#2563EB',
    fontWeight: '700',
    fontSize: 13,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 12,
  },
  metaKey: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  metaVal: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
    paddingVertical: 12,
    borderRadius: SIZES.radius_sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.primary,
    backgroundColor: '#FFF1F2',
  },
  photoBtnText: {
    color: COLORS.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  photoPreview: {
    width: '100%',
    height: 180,
    borderRadius: SIZES.radius_sm,
    marginTop: 10,
  },
  noteInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.radius_sm,
    padding: 10,
    marginTop: 10,
    fontSize: 14,
    backgroundColor: COLORS.surface,
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: SIZES.padding_md,
    paddingBottom: 24,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  failBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  mainBtn: {
    flex: 1.6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readonlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: SIZES.radius_md,
    borderWidth: 1,
  },
  readonlyText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 32,
  },
  reasonChip: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#F8FAFC',
  },
  reasonChipSelected: {
    borderColor: COLORS.danger,
    backgroundColor: '#FEF2F2',
  },
  reasonChipText: {
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  reasonChipTextSelected: {
    color: '#991B1B',
    fontWeight: '700',
  },
  cancelModalBtn: {
    height: 48,
    borderRadius: SIZES.radius_md,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
