import React, { useState, useCallback, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Linking, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  MapPin,
  Phone,
  MessageCircle,
  ArrowLeft,
  Package,
  Wallet,
  Navigation,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Clock,
  Calendar,
  AlertCircle,
  Store,
  FileText,
} from 'lucide-react-native';
import { CompositeNavigationProp, useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import MapView, { Marker, PROVIDER_DEFAULT } from 'react-native-maps';
import * as Location from 'expo-location';
import { OSMMapView } from '../../components/OSMMapView';
import { Platform } from 'react-native';
import { COLORS, SIZES, TYPOGRAPHY, COMMON_STYLES } from '../../theme/theme';
import { useAppContext } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { markStopArrivedApi, fetchStopDetailApi, ApiError, resolveMediaUrl } from '../../lib/api';
import { Stop, isNavigationDisabled, getOrderDriverCollectAmount } from '../../types/mobile';
import { getCodSettlementStatusMeta, formatVnd } from '../../utils/codUtils';
import { TaskStackParamList } from '../../navigation/TaskStackNavigator';
import { MainTabParamList } from '../../navigation/MainTabNavigator';
import { getQueue } from '../../lib/offlineQueue';

type StopDetailNavProp = CompositeNavigationProp<
  NativeStackNavigationProp<TaskStackParamList, 'StopDetail'>,
  BottomTabNavigationProp<MainTabParamList>
>;

export const StopDetailScreen = () => {
  const { stops, markStopArrived, refreshRoute } = useAppContext();
  const { token, logout } = useAuth();
  const navigation = useNavigation<StopDetailNavProp>();
  const route = useRoute<RouteProp<TaskStackParamList, 'StopDetail'>>();
  
  const [isArriving, setIsArriving] = useState(false);
  const [isPendingSync, setIsPendingSync] = useState(false);
  const [detailData, setDetailData] = useState<Stop | null>(null);
  const [currentTime, setCurrentTime] = useState(Date.now());

  // Tự động kiểm tra thời gian thực mỗi 10s để mở khóa các nút tác nghiệp khi đến giờ hẹn
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 10000);
    return () => clearInterval(timer);
  }, []);
  
  const stopId = route.params.stopId;

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      getQueue().then((queue) => {
        if (!isMounted) return;
        const exists = queue.some((a) => a.stopId === stopId && a.status === 'PENDING');
        setIsPendingSync(exists);
      });

      if (token) {
        fetchStopDetailApi(stopId, token)
          .then((res) => {
            if (!isMounted || !res?.data) return;
            const apiStop = res.data;
            const pod = apiStop.pod;
            const rescheduledDate =
              apiStop.rescheduledDate || apiStop.order?.rescheduledDate || pod?.rescheduledDate || null;
            const failureReason =
              apiStop.failureReason || apiStop.order?.failureReason || pod?.failureReason || null;
            const confirmedAt =
              apiStop.confirmedAt || apiStop.order?.confirmedAt || pod?.confirmedAt || null;

            const rawApiOrder = apiStop.order as any;
            const parsedApiLat = Number(rawApiOrder?.latitude ?? rawApiOrder?.lat);
            const parsedApiLng = Number(rawApiOrder?.longitude ?? rawApiOrder?.lng);

            setDetailData({
              id: apiStop.id,
              route_id: apiStop.routeId,
              order_id: apiStop.orderId,
              sequence_no: apiStop.sequenceNo,
              arrived_at: apiStop.arrivedAt,
              status: apiStop.status as Stop['status'],
              rescheduled_date: rescheduledDate,
              failure_reason: failureReason,
              confirmed_at: confirmedAt,
              pod: pod
                ? {
                    stop_id: pod.stopId || apiStop.id,
                    photo_url: resolveMediaUrl(pod.photoUrl),
                    cod_collected: Number(pod.codCollected) || 0,
                    failure_reason: pod.failureReason || null,
                    rescheduled_date: pod.rescheduledDate || null,
                    confirmed_at: pod.confirmedAt || '',
                  }
                : null,
              order: {
                id: apiStop.order?.id || apiStop.orderId,
                code: apiStop.order?.code || '',
                receiver_name: apiStop.order?.receiverName || 'Khách hàng',
                receiver_phone: apiStop.order?.receiverPhone || '',
                delivery_address: apiStop.order?.deliveryAddress || '',
                lat: Number.isFinite(parsedApiLat) && parsedApiLat !== 0 ? parsedApiLat : 0,
                lng: Number.isFinite(parsedApiLng) && parsedApiLng !== 0 ? parsedApiLng : 0,
                cod_amount: Number(apiStop.order?.codAmount) || 0,
                delivery_fee:
                  rawApiOrder?.deliveryFee !== undefined && rawApiOrder?.deliveryFee !== null
                    ? Number(rawApiOrder.deliveryFee)
                    : undefined,
                insurance_fee:
                  rawApiOrder?.insuranceFee !== undefined && rawApiOrder?.insuranceFee !== null
                    ? Number(rawApiOrder.insuranceFee)
                    : undefined,
                fee_payer: rawApiOrder?.feePayer,
                driver_collect_amount:
                  rawApiOrder?.driverCollectAmount !== undefined &&
                  rawApiOrder?.driverCollectAmount !== null
                    ? Number(rawApiOrder.driverCollectAmount)
                    : Number(apiStop.order?.codAmount) || 0,
                cod_settlement_status: rawApiOrder?.codSettlementStatus,
                shortfall_amount:
                  rawApiOrder?.shortfallAmount !== undefined && rawApiOrder?.shortfallAmount !== null
                    ? Number(rawApiOrder.shortfallAmount)
                    : 0,
                weight_kg: Number(rawApiOrder?.weightKg) || undefined,
                volume_m3: Number(rawApiOrder?.volumeM3) || undefined,
                shop_name:
                  rawApiOrder?.senderName?.trim() ||
                  rawApiOrder?.customer?.fullName?.trim() ||
                  null,
                sender_name:
                  rawApiOrder?.senderName?.trim() ||
                  rawApiOrder?.customer?.fullName?.trim() ||
                  null,
                sender_phone:
                  rawApiOrder?.senderPhone?.trim() ||
                  rawApiOrder?.customer?.phone?.trim() ||
                  null,
                pickup_address: rawApiOrder?.pickupAddress?.trim() || null,
                service_type: rawApiOrder?.serviceType || null,
                pickup_method: rawApiOrder?.pickupMethod || null,
                declared_value:
                  rawApiOrder?.declaredValue !== undefined && rawApiOrder?.declaredValue !== null
                    ? Number(rawApiOrder.declaredValue)
                    : undefined,
                notes: rawApiOrder?.notes?.trim() || null,
                item_name: rawApiOrder?.itemName?.trim() || null,
                status: (apiStop.status === 'PENDING' && !rescheduledDate
                  ? 'IN_TRANSIT'
                  : apiStop.order?.status === 'DELIVERED'
                  ? 'DELIVERED'
                  : apiStop.order?.status === 'FAILED'
                  ? 'FAILED'
                  : apiStop.order?.status === 'RESCHEDULED' || rescheduledDate
                  ? 'RESCHEDULED'
                  : 'PENDING') as Stop['order']['status'],
                rescheduled_date: rescheduledDate,
                failure_reason: failureReason,
                confirmed_at: confirmedAt,
              },
            });
          })
          .catch(() => {});
      }

      return () => {
        isMounted = false;
      };
    }, [stopId, token]),
  );

  const contextStop = stops.find((s) => s.id === stopId);
  const stop = detailData
    ? {
        ...detailData,
        order: {
          ...detailData.order,
          lat: detailData.order.lat || contextStop?.order?.lat || 0,
          lng: detailData.order.lng || contextStop?.order?.lng || 0,
          weight_kg: detailData.order.weight_kg ?? contextStop?.order?.weight_kg,
          volume_m3: detailData.order.volume_m3 ?? contextStop?.order?.volume_m3,
          sender_name: detailData.order.sender_name ?? contextStop?.order?.sender_name,
          sender_phone: detailData.order.sender_phone ?? contextStop?.order?.sender_phone,
          pickup_address: detailData.order.pickup_address ?? contextStop?.order?.pickup_address,
          service_type: detailData.order.service_type ?? contextStop?.order?.service_type,
          pickup_method: detailData.order.pickup_method ?? contextStop?.order?.pickup_method,
          declared_value: detailData.order.declared_value ?? contextStop?.order?.declared_value,
          notes: detailData.order.notes ?? contextStop?.order?.notes,
        },
      }
    : contextStop;

  if (!stop) {
    return (
      <View style={[COMMON_STYLES.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text>Không tìm thấy điểm dừng</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginTop: 20 }}>
          <Text style={{ color: COLORS.primary }}>Quay lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isNavDisabled = isNavigationDisabled(stop, currentTime);
  const isArrived = stop.status === 'ARRIVED';
  const rawRescheduleCandidate =
    stop.rescheduled_date || stop.order?.rescheduled_date || stop.pod?.rescheduled_date;
  const isCompleted = stop.status === 'COMPLETED';
  const isRescheduled =
    !isArrived &&
    !isCompleted &&
    (Boolean(rawRescheduleCandidate) ||
      (stop.status === 'SKIPPED' && !!(stop.failure_reason || stop.order?.failure_reason)));
  const isFailed = !isArrived && stop.status === 'FAILED' && !isRescheduled;

  const parsedStopLat = Number(stop.order.lat);
  const parsedStopLng = Number(stop.order.lng);
  const hasValidCoords =
    Number.isFinite(parsedStopLat) &&
    Number.isFinite(parsedStopLng) &&
    parsedStopLat !== 0 &&
    parsedStopLng !== 0 &&
    Math.abs(parsedStopLat) <= 90 &&
    Math.abs(parsedStopLng) <= 180;
  const mapDisplayLat = hasValidCoords ? parsedStopLat : 10.822205;
  const mapDisplayLng = hasValidCoords ? parsedStopLng : 106.687498;

  // Khi đơn Hẹn giao lại đã đến hoặc qua giờ hẹn (!isNavDisabled), mở khóa tác nghiệp (không còn terminal)
  const isRescheduledLocked = isRescheduled && isNavDisabled;
  const isTerminal =
    !isArrived &&
    (isCompleted ||
      isFailed ||
      isRescheduledLocked ||
      (stop.status === 'SKIPPED' && !isRescheduled));

  const formatDetailDate = (dateStr?: string | null) => {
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
        return `Ngày ${day}/${month}/${year}`;
      }
      return `${String(hours).padStart(2, '0')}:${mins} - Ngày ${day}/${month}/${year}`;
    } catch {
      return String(dateStr);
    }
  };

  const formatRecordedTime = (dateStr?: string | null) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return String(dateStr);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      const hours = String(d.getHours()).padStart(2, '0');
      const mins = String(d.getMinutes()).padStart(2, '0');
      return `${hours}:${mins} ngày ${day}/${month}/${year}`;
    } catch {
      return String(dateStr);
    }
  };

  const rawRescheduleDate = stop.rescheduled_date || stop.order?.rescheduled_date;
  const rescheduleDateText = formatDetailDate(rawRescheduleDate);
  const rescheduleReason = stop.failure_reason || stop.order?.failure_reason;
  const confirmedAtText = formatRecordedTime(stop.confirmed_at || stop.order?.confirmed_at);

  const handleCallPhone = (phone?: string | null) => {
    const clean = (phone || '').replace(/[^0-9+]/g, '');
    if (!clean) {
      Alert.alert('Không có số điện thoại', 'Chưa có số điện thoại liên hệ.');
      return;
    }
    Linking.openURL(`tel:${clean}`).catch(() => {
      Alert.alert('Lỗi', 'Không thể mở ứng dụng gọi điện');
    });
  };

  const handleSmsPhone = (phone?: string | null) => {
    const clean = (phone || '').replace(/[^0-9+]/g, '');
    if (!clean) return;
    Linking.openURL(`sms:${clean}`).catch(() => {
      Alert.alert('Lỗi', 'Không thể mở ứng dụng nhắn tin');
    });
  };

  const handleCall = () => handleCallPhone(stop.order.receiver_phone);
  const handleSMS = () => handleSmsPhone(stop.order.receiver_phone);

  const submitMarkArrived = async () => {
    if (!token) {
      Alert.alert('Lỗi xác thực', 'Phiên đăng nhập không tồn tại. Vui lòng đăng nhập lại.');
      return;
    }

    setIsArriving(true);
    try {
      const res = await markStopArrivedApi(stop.id, token);
      if (res.success) {
        markStopArrived(stop.id);
        setDetailData((prev) =>
          prev ? { ...prev, status: 'ARRIVED', arrived_at: new Date().toISOString() } : null
        );
        await refreshRoute();
      }
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          Alert.alert('Phiên làm việc hết hạn', 'Vui lòng đăng nhập lại để tiếp tục.', [
            { text: 'Đồng ý', onPress: () => logout() },
          ]);
          return;
        }
        if (err.status === 409) {
          Alert.alert('Thông báo', 'Điểm dừng này đã được xử lý trước đó.', [
            { text: 'Làm mới', onPress: () => refreshRoute() },
          ]);
          return;
        }
        Alert.alert('Không thể cập nhật', err.message);
      } else {
        Alert.alert('Lỗi kết nối', 'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.');
      }
    } finally {
      setIsArriving(false);
    }
  };

  const getHaversineMeters = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const handleMarkArrived = async () => {
    if (isArriving) return;

    let distanceMeters: number | null = null;
    if (hasValidCoords) {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const pos =
            (await Location.getLastKnownPositionAsync()) ||
            (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
          if (pos?.coords) {
            distanceMeters = getHaversineMeters(
              pos.coords.latitude,
              pos.coords.longitude,
              parsedStopLat,
              parsedStopLng,
            );
          }
        }
      } catch {
        // Bỏ qua lỗi GPS tạm thời để không chặn thao tác của tài xế
      }
    }

    if (distanceMeters !== null && distanceMeters > 100) {
      Alert.alert(
        'Cảnh báo khoảng cách (> 100m)',
        `Vị trí hiện tại cách điểm giao ${Math.round(distanceMeters).toLocaleString('vi-VN')}m, bạn có chắc đã đến nơi?`,
        [
          { text: 'Hủy', style: 'cancel' },
          {
            text: 'Vẫn xác nhận đến nơi',
            onPress: () => {
              void submitMarkArrived();
            },
          },
        ],
      );
      return;
    }

    Alert.alert(
      'Xác nhận đến nơi',
      `Bạn xác nhận đã có mặt tại địa chỉ giao hàng của đơn ${stop.order.code}?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xác nhận',
          onPress: () => {
            void submitMarkArrived();
          },
        },
      ],
    );
  };

  /** Navigate to LiveNavigationScreen for In-App Live Navigation 3D */
  const handleDirections = () => {
    if (!hasValidCoords) {
      if (stop.order.delivery_address && stop.order.delivery_address.trim().length > 0) {
        const encoded = encodeURIComponent(stop.order.delivery_address.trim());
        Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encoded}`).catch(() => {
          Alert.alert('Không có tọa độ GPS', 'Đơn hàng này chưa có tọa độ định vị để chỉ đường.');
        });
        return;
      }
      Alert.alert('Không có tọa độ GPS', 'Đơn hàng này chưa có tọa độ định vị để chỉ đường.');
      return;
    }
    navigation.navigate('LiveNavigationScreen', {
      destination: {
        latitude: parsedStopLat,
        longitude: parsedStopLng,
      },
      address: stop.order.delivery_address,
      customerName: stop.order.receiver_name,
      customerPhone: stop.order.receiver_phone,
      orderCode: stop.order.code,
      stopId: stop.id,
    });
  };

  const stopAccentColor =
    stop.status === 'ARRIVED'
      ? '#2563EB'
      : isCompleted
      ? '#059669'
      : isFailed
      ? '#DC2626'
      : isRescheduled
      ? '#D97706'
      : stop.order.cod_amount > 0
      ? '#D92D20'
      : '#0F172A';

  return (
    <SafeAreaView style={COMMON_STYLES.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={20} />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={[TYPOGRAPHY.header, { fontVariant: ['tabular-nums'] }]}>{stop.order.code}</Text>
          <View
            style={[
              styles.badge,
              stop.status === 'ARRIVED' && { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
              stop.status === 'COMPLETED' && { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
              isFailed && { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
              isRescheduled && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
            ]}
          >
            <View
              style={[
                styles.badgeDot,
                {
                  backgroundColor:
                    stop.status === 'ARRIVED'
                      ? '#2563EB'
                      : stop.status === 'COMPLETED'
                      ? '#059669'
                      : isFailed
                      ? '#DC2626'
                      : '#D97706',
                },
              ]}
            />
            <Text
              style={[
                styles.badgeText,
                stop.status === 'ARRIVED' && { color: '#2563EB' },
                stop.status === 'COMPLETED' && { color: '#059669' },
                isFailed && { color: '#DC2626' },
                isRescheduled && { color: '#D97706' },
              ]}
            >
              {stop.status === 'ARRIVED'
                ? 'Đã đến nơi'
                : stop.status === 'COMPLETED'
                ? 'Đã giao'
                : isFailed
                ? 'Giao thất bại'
                : isRescheduled
                ? 'Hẹn giao lại'
                : `Điểm ${stop.sequence_no}`}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: SIZES.padding_md, paddingBottom: 120 }}>
        {/* Receiver Card with Sharp 3px Left Accent Strip */}
        <View style={[COMMON_STYLES.card, styles.accentCard, { borderLeftColor: stopAccentColor }]}>
          <Text style={TYPOGRAPHY.title}>Thông tin người nhận (Điểm giao)</Text>
          <View style={styles.customerInfoRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.receiverNameText}>
                {stop.order.receiver_name}
              </Text>
              <Text style={styles.receiverPhoneText}>{stop.order.receiver_phone}</Text>
            </View>
            <View style={styles.contactActions}>
              <TouchableOpacity style={[styles.actionCircle, styles.callBtnBox]} onPress={handleCall}>
                <Phone color="#059669" size={18} />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionCircle, styles.smsBtnBox]} onPress={handleSMS}>
                <MessageCircle color="#2563EB" size={18} />
              </TouchableOpacity>
            </View>
          </View>
          
          <View style={styles.addressContainer}>
            <MapPin color={COLORS.textSecondary} size={18} style={{ marginRight: 8, marginTop: 2 }} />
            <Text style={styles.addressValueText}>{stop.order.delivery_address}</Text>
          </View>

          {/* Real Map / Fallback WebView */}
          <View style={styles.mapFrame}>
            {Platform.OS === 'android' ? (
              <OSMMapView 
                latitude={mapDisplayLat} 
                longitude={mapDisplayLng} 
                targetCoord={{ latitude: mapDisplayLat, longitude: mapDisplayLng }}
                style={{ flex: 1 }} 
              />
            ) : (
              <MapView
                style={{ flex: 1 }}
                provider={PROVIDER_DEFAULT}
                initialRegion={{
                  latitude: mapDisplayLat,
                  longitude: mapDisplayLng,
                  latitudeDelta: 0.015,
                  longitudeDelta: 0.015,
                }}
              >
                <Marker coordinate={{ latitude: mapDisplayLat, longitude: mapDisplayLng }} />
              </MapView>
            )}

            {!hasValidCoords && (
              <View style={styles.missingCoordBanner}>
                <AlertCircle color="#D97706" size={13} />
                <Text style={styles.missingCoordText}>
                  Chưa có tọa độ đơn — Hiển thị vị trí Bưu cục
                </Text>
              </View>
            )}
            
            <TouchableOpacity 
              style={[
                styles.openMapsBtn,
                { position: 'absolute', bottom: 12, left: '12%', width: '76%', justifyContent: 'center', alignItems: 'center' },
                isNavDisabled && styles.openMapsBtnDisabled,
              ]} 
              onPress={handleDirections}
              disabled={isNavDisabled}
              activeOpacity={0.8}
            >
              <Navigation color={isNavDisabled ? '#E2E8F0' : '#FFF'} size={15} />
              <Text style={[styles.openMapsBtnText, isNavDisabled && styles.openMapsBtnTextDisabled]}>
                {isNavDisabled && isRescheduled
                  ? 'Chưa đến giờ hẹn'
                  : isNavDisabled && isCompleted
                  ? 'Đã hoàn thành'
                  : isNavDisabled && isFailed
                  ? 'Giao thất bại'
                  : 'Bắt đầu di chuyển'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Sender / Shop Info Card */}
        {(stop.order.sender_name || stop.order.shop_name || stop.order.sender_phone || stop.order.pickup_address) ? (
          <View style={[COMMON_STYLES.card, styles.accentCard, { borderLeftColor: '#4F46E5' }]}>
            <View style={styles.sectionTitleRow}>
              <Store color="#4F46E5" size={16} />
              <Text style={[TYPOGRAPHY.title, { marginLeft: 6 }]}>Thông tin người gửi (Shop)</Text>
            </View>
            <View style={[styles.customerInfoRow, { marginTop: 8 }]}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.senderNameText}>
                  {stop.order.sender_name || stop.order.shop_name || 'Shop gửi hàng'}
                </Text>
                <Text style={styles.receiverPhoneText}>
                  {stop.order.sender_phone || 'Chưa có SĐT người gửi'}
                </Text>
              </View>
              {stop.order.sender_phone ? (
                <View style={styles.contactActions}>
                  <TouchableOpacity
                    style={[styles.actionCircle, styles.callBtnBox]}
                    onPress={() => handleCallPhone(stop.order.sender_phone)}
                  >
                    <Phone color="#059669" size={18} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionCircle, styles.smsBtnBox]}
                    onPress={() => handleSmsPhone(stop.order.sender_phone)}
                  >
                    <MessageCircle color="#2563EB" size={18} />
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
            {stop.order.pickup_address ? (
              <View style={styles.addressContainer}>
                <MapPin color="#4F46E5" size={16} style={{ marginRight: 8, marginTop: 2 }} />
                <Text style={styles.addressValueText}>{stop.order.pickup_address}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Package & COD Summary */}
        <View
          style={[
            COMMON_STYLES.card,
            styles.accentCard,
            { borderLeftColor: getOrderDriverCollectAmount(stop.order) > 0 ? '#D92D20' : '#059669' },
          ]}
        >
          <View style={styles.orderCardHeaderRow}>
            <Text style={TYPOGRAPHY.title}>Chi tiết đơn hàng</Text>
            <View style={styles.tagChipRow}>
              {stop.order.service_type ? (
                <View
                  style={[
                    styles.metaTagChip,
                    stop.order.service_type === 'EXPRESS'
                      ? { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }
                      : { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' },
                  ]}
                >
                  <Text
                    style={[
                      styles.metaTagText,
                      { color: stop.order.service_type === 'EXPRESS' ? '#B91C1C' : '#334155' },
                    ]}
                  >
                    {stop.order.service_type === 'EXPRESS' ? 'Hỏa tốc' : 'Tiêu chuẩn'}
                  </Text>
                </View>
              ) : null}
              <View style={[styles.metaTagChip, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }]}>
                <Text style={[styles.metaTagText, { color: '#4338CA' }]}>
                  {stop.order.fee_payer === 'RECEIVER' ? 'Người nhận trả ship' : 'Shop trả ship'}
                </Text>
              </View>
            </View>
          </View>
          
          <View style={styles.infoRow}>
            <View style={styles.infoIconBox}>
              <Package color={COLORS.textSecondary} size={18} />
            </View>
            <View style={{ marginLeft: 10, flex: 1 }}>
              <Text style={styles.infoTitleText}>
                {stop.order.item_name || 'Kiện hàng tiêu chuẩn'}
              </Text>
              {(stop.order.shop_name || stop.order.item_name) ? (
                <Text
                  style={[TYPOGRAPHY.bodySecondary, { marginTop: 2, color: '#334155' }]}
                  numberOfLines={2}
                >
                  {stop.order.shop_name
                    ? `Người gửi: ${stop.order.shop_name}${stop.order.item_name ? ` • ${stop.order.item_name}` : ''}`
                    : `Mặt hàng: ${stop.order.item_name}`}
                </Text>
              ) : null}
              <Text style={[TYPOGRAPHY.bodySecondary, { fontVariant: ['tabular-nums'], marginTop: 2 }]}>
                {`Mã đơn: ${stop.order.code}`}
                {stop.order.weight_kg ? `  ·  ${stop.order.weight_kg} kg` : ''}
                {stop.order.volume_m3 ? `  ·  ${(stop.order.volume_m3 * 1000).toFixed(1)} L` : ''}
              </Text>
              {stop.order.declared_value && stop.order.declared_value > 0 ? (
                <Text style={[TYPOGRAPHY.bodySecondary, { fontVariant: ['tabular-nums'], marginTop: 2 }]}>
                  {`Giá trị khai báo: ${formatVnd(stop.order.declared_value)}`}
                </Text>
              ) : null}
            </View>
          </View>

          {stop.order.notes ? (
            <View style={styles.orderNoteBox}>
              <FileText color="#B45309" size={15} style={{ marginRight: 8, marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.orderNoteTitle}>Ghi chú đơn hàng</Text>
                <Text style={styles.orderNoteText}>{stop.order.notes}</Text>
              </View>
            </View>
          ) : null}

          <View style={[styles.infoRow, { borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 12, marginTop: 12 }]}>
            <View
              style={[
                styles.infoIconBox,
                getOrderDriverCollectAmount(stop.order) > 0
                  ? { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }
                  : { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
              ]}
            >
              <Wallet color={getOrderDriverCollectAmount(stop.order) > 0 ? '#D92D20' : '#059669'} size={18} />
            </View>
            <View style={{ marginLeft: 10, flex: 1 }}>
              <Text style={TYPOGRAPHY.bodySecondary}>
                {getOrderDriverCollectAmount(stop.order) > 0
                  ? stop.order.fee_payer === 'RECEIVER'
                    ? 'Tổng tiền cần thu (COD + Phí ship)'
                    : 'Tổng tiền cần thu (COD)'
                  : 'Đã thanh toán trước'}
              </Text>
              <Text
                style={[
                  styles.codAmountDisplay,
                  { color: getOrderDriverCollectAmount(stop.order) > 0 ? '#D92D20' : COLORS.success },
                ]}
              >
                {getOrderDriverCollectAmount(stop.order) > 0
                  ? `${getOrderDriverCollectAmount(stop.order).toLocaleString('vi-VN')} ₫`
                  : '✓ Không cần thu tiền'}
              </Text>
              <Text style={[TYPOGRAPHY.bodySecondary, { fontSize: 12, marginTop: 2, fontVariant: ['tabular-nums'] }]}>
                {`COD: ${(Number(stop.order.cod_amount) || 0).toLocaleString('vi-VN')} ₫`}
                {stop.order.delivery_fee !== undefined
                  ? `  ·  Cước: ${(Number(stop.order.delivery_fee) || 0).toLocaleString('vi-VN')} ₫`
                  : ''}
                {Number(stop.order.insurance_fee) > 0
                  ? `  ·  BH: ${Number(stop.order.insurance_fee).toLocaleString('vi-VN')} ₫`
                  : ''}
              </Text>
              {(() => {
                const codMeta = getCodSettlementStatusMeta(stop.order.cod_settlement_status);
                const shortfallAmt = Number(stop.order.shortfall_amount) || 0;
                const podCollected = stop.pod?.cod_collected;
                const showCodStatus = Boolean(codMeta || shortfallAmt > 0 || (isCompleted && podCollected !== undefined));
                if (!showCodStatus) return null;
                return (
                  <View style={styles.codSettlementBox} testID="stop-detail-cod-settlement">
                    {codMeta && (
                      <View
                        style={[
                          styles.codStatusPill,
                          {
                            backgroundColor: codMeta.bgColor,
                            borderColor: codMeta.borderColor,
                          },
                        ]}
                      >
                        <Text style={[styles.codStatusPillText, { color: codMeta.color }]}>
                          {codMeta.label}
                        </Text>
                      </View>
                    )}
                    {isCompleted && podCollected !== undefined && (
                      <Text style={styles.codCollectedNote}>
                        {`Thực thu tại POD: ${formatVnd(podCollected)}`}
                      </Text>
                    )}
                    {(codMeta?.isShortfall || shortfallAmt > 0) && (
                      <Text style={styles.codShortfallNote} testID="stop-detail-shortfall-alert">
                        {`Thiếu COD: -${formatVnd(shortfallAmt)} · Chờ ADMIN xử lý (SHORTFALL_PENDING_REVIEW)`}
                      </Text>
                    )}
                  </View>
                );
              })()}
            </View>
          </View>
        </View>

        {/* Rescheduled Information Card */}
        {isRescheduled && (
          <View style={[COMMON_STYLES.card, styles.rescheduleCard]}>
            <View style={styles.rescheduleCardHeader}>
              <View style={styles.rescheduleHeaderLeft}>
                <Clock color="#D97706" size={18} style={{ marginRight: 8 }} />
                <Text style={[TYPOGRAPHY.title, { color: '#92400E' }]}>
                  Thông tin hẹn giao lại
                </Text>
              </View>
              <View style={styles.rescheduleBadge}>
                <Text style={styles.rescheduleBadgeText}>Tạm hoãn</Text>
              </View>
            </View>

            <View style={styles.rescheduleInfoRow}>
              <Calendar color="#D97706" size={16} style={{ marginRight: 8, marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rescheduleFieldLabel}>Thời gian hẹn giao lại:</Text>
                <Text style={[styles.rescheduleFieldValue, { fontVariant: ['tabular-nums'] }]}>
                  {rescheduleDateText || 'Chưa xác định thời gian cụ thể'}
                </Text>
              </View>
            </View>

            {rescheduleReason ? (
              <View style={[styles.rescheduleInfoRow, { marginTop: 10 }]}>
                <AlertCircle color="#D97706" size={16} style={{ marginRight: 8, marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rescheduleFieldLabel}>Lý do / Ghi chú:</Text>
                  <Text style={styles.rescheduleFieldValue}>{rescheduleReason}</Text>
                </View>
              </View>
            ) : null}

            {confirmedAtText ? (
              <View
                style={[
                  styles.rescheduleInfoRow,
                  { marginTop: 10, borderTopWidth: 1, borderTopColor: '#FDE68A', paddingTop: 8 },
                ]}
              >
                <Text style={styles.rescheduleRecordedText}>
                  Thời điểm ghi nhận: {confirmedAtText}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        {/* Failed Information Card (if failed and not rescheduled) */}
        {!isRescheduled && isFailed && rescheduleReason && (
          <View style={[COMMON_STYLES.card, styles.failureCard]}>
            <View style={styles.failureCardHeader}>
              <AlertCircle color="#DC2626" size={18} style={{ marginRight: 8 }} />
              <Text style={[TYPOGRAPHY.title, { color: '#991B1B' }]}>
                Thông tin giao thất bại
              </Text>
            </View>

            <View style={[styles.rescheduleInfoRow, { marginTop: 8 }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rescheduleFieldLabel, { color: '#991B1B' }]}>
                  Lý do thất bại:
                </Text>
                <Text style={[styles.rescheduleFieldValue, { color: '#7F1D1D' }]}>
                  {rescheduleReason}
                </Text>
              </View>
            </View>

            {confirmedAtText ? (
              <View
                style={[
                  styles.rescheduleInfoRow,
                  { marginTop: 10, borderTopWidth: 1, borderTopColor: '#FECACA', paddingTop: 8 },
                ]}
              >
                <Text style={[styles.rescheduleRecordedText, { color: '#991B1B' }]}>
                  Thời điểm ghi nhận: {confirmedAtText}
                </Text>
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Action Buttons Footer */}
      <View style={styles.footer}>
        {isPendingSync ? (
          <View style={styles.terminalContainer}>
            <View style={[styles.terminalBanner, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
              <RotateCcw color="#D97706" size={16} />
              <Text style={[styles.terminalText, { color: '#B45309' }]}>
                Đơn hàng đang chờ đồng bộ tự động lên máy chủ
              </Text>
            </View>
          </View>
        ) : isArrived ? (
          <View style={styles.arrivedActions}>
            <TouchableOpacity 
              style={[COMMON_STYLES.successButton, styles.stickyBtn, { flex: 1, marginRight: 6, gap: 6 }]}
              onPress={() => navigation.navigate('PODCompletion', { stopId: stop.id })}
            >
              <CheckCircle2 color="#FFF" size={16} />
              <Text style={TYPOGRAPHY.buttonText}>Giao thành công</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={[COMMON_STYLES.dangerButton, styles.stickyBtn, { flex: 1, marginLeft: 6, gap: 6 }]}
              onPress={() => navigation.navigate('DeliveryFailure', { stopId: stop.id })}
            >
              <XCircle color={COLORS.danger} size={16} />
              <Text style={COMMON_STYLES.dangerButtonText}>Báo thất bại</Text>
            </TouchableOpacity>
          </View>
        ) : isTerminal ? (
          <View style={styles.terminalContainer}>
            {stop.status === 'COMPLETED' ? (
              <View style={[styles.terminalBanner, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                <CheckCircle2 color={COLORS.success} size={18} />
                <Text style={[styles.terminalText, { color: '#059669' }]}>
                  Đơn hàng đã được giao thành công
                </Text>
              </View>
            ) : stop.status === 'FAILED' && !isRescheduled ? (
              <View style={[styles.terminalBanner, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
                <XCircle color={COLORS.danger} size={18} />
                <Text style={[styles.terminalText, { color: '#DC2626' }]}>
                  Đơn hàng giao thất bại
                </Text>
              </View>
            ) : isRescheduled ? (
              <View style={[styles.terminalBanner, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
                <Clock color="#D97706" size={18} />
                <Text style={[styles.terminalText, { color: '#B45309', fontVariant: ['tabular-nums'] }]}>
                  {rescheduleDateText
                    ? `Đã hẹn giao lại: ${rescheduleDateText} (Chưa đến giờ)`
                    : 'Đơn hàng đã được hẹn giao lại'}
                </Text>
              </View>
            ) : (
              <View style={[styles.terminalBanner, { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }]}>
                <Text style={[styles.terminalText, { color: '#475569' }]}>
                  Đơn hàng đã được bỏ qua
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.footerActions}>
            {/* Chỉ đường button */}
            <TouchableOpacity
              style={[
                COMMON_STYLES.primaryButton,
                styles.directionsButton,
                styles.stickyBtn,
                isNavDisabled && styles.directionsButtonDisabled,
              ]}
              onPress={handleDirections}
              disabled={isArriving || isNavDisabled}
            >
              <Navigation color="#FFF" size={17} style={{ marginRight: 6 }} />
              <Text style={TYPOGRAPHY.buttonText}>Chỉ đường</Text>
            </TouchableOpacity>

            {/* Mark arrived button */}
            <TouchableOpacity
              style={[COMMON_STYLES.primaryButton, styles.arrivedButton, styles.stickyBtn, isArriving && { opacity: 0.7 }]}
              onPress={handleMarkArrived}
              disabled={isArriving}
            >
              {isArriving ? (
                <ActivityIndicator color="#FFF" size="small" style={{ marginRight: 6 }} />
              ) : (
                <MapPin color="#FFF" size={17} style={{ marginRight: 6 }} />
              )}
              <Text style={TYPOGRAPHY.buttonText}>{isArriving ? 'ĐANG GỬI...' : 'ĐÃ ĐẾN NƠI'}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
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
  headerTitleContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    color: '#D97706',
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  accentCard: {
    borderLeftWidth: 3,
  },
  customerInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    marginTop: 8,
  },
  receiverNameText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  receiverPhoneText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  contactActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionCircle: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  callBtnBox: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  smsBtnBox: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  addressContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    borderRadius: 8,
    marginBottom: 14,
  },
  addressValueText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  mapFrame: {
    marginTop: 2,
    width: '100%',
    height: 250,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
    position: 'relative',
  },
  missingCoordBanner: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 251, 235, 0.96)',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  missingCoordText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#B45309',
    flex: 1,
  },
  openMapsBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 6,
    elevation: 2,
  },
  openMapsBtnDisabled: {
    backgroundColor: 'rgba(100, 116, 139, 0.92)',
    elevation: 1,
  },
  openMapsBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  openMapsBtnTextDisabled: {
    color: '#F8FAFC',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  infoIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoTitleText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  codAmountDisplay: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: SIZES.padding_md,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingBottom: Platform.OS === 'ios' ? 26 : 16,
  },
  stickyBtn: {
    minHeight: 52,
    borderRadius: 8,
  },
  footerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  directionsButton: {
    flex: 1,
    backgroundColor: '#2563EB',
  },
  directionsButtonDisabled: {
    backgroundColor: '#94A3B8',
    opacity: 0.6,
  },
  arrivedButton: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  arrivedActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  terminalContainer: {
    width: '100%',
  },
  terminalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
  },
  terminalText: {
    fontSize: 13,
    fontWeight: '700',
  },
  rescheduleCard: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    marginTop: 0,
  },
  rescheduleCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  rescheduleHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rescheduleBadge: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  rescheduleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
  },
  rescheduleInfoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  rescheduleFieldLabel: {
    fontSize: 12,
    color: '#78350F',
    fontWeight: '500',
    marginBottom: 2,
  },
  rescheduleFieldValue: {
    fontSize: 14,
    color: '#92400E',
    fontWeight: '700',
  },
  rescheduleRecordedText: {
    fontSize: 11,
    color: '#B45309',
    fontVariant: ['tabular-nums'],
  },
  failureCard: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    marginTop: 0,
  },
  failureCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  codSettlementBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 4,
  },
  codStatusPill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  codStatusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  codCollectedNote: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F172A',
    fontVariant: ['tabular-nums'],
  },
  codShortfallNote: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
    fontVariant: ['tabular-nums'],
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  senderNameText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  orderCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  tagChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaTagChip: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  metaTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  orderNoteBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  orderNoteTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
    marginBottom: 2,
  },
  orderNoteText: {
    fontSize: 13,
    color: '#78350F',
    lineHeight: 18,
  },
});
