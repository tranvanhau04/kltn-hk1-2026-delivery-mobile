import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Camera,
  CheckCircle2,
  ArrowLeft,
  RotateCcw,
  Image as ImageIcon,
  AlertTriangle,
  Banknote,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { COLORS, SIZES, TYPOGRAPHY, COMMON_STYLES } from '../../theme/theme';
import { useAppContext } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { submitStopPodApi, isApiError } from '../../lib/api';
import { TaskStackParamList } from '../../navigation/TaskStackNavigator';
import { compressImageUnder1MB } from '../../lib/imageCompressor';
import { enqueue, persistPhotoForOffline } from '../../lib/offlineQueue';
import { getOrderDriverCollectAmount } from '../../types/mobile';
import { buildPodCompletionMessage } from '../../utils/codUtils';

export const PODCompletionScreen = () => {
  const { stops, refreshRoute, refreshShift } = useAppContext();
  const { token, logout } = useAuth();
  const toast = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<TaskStackParamList>>();
  const route = useRoute<RouteProp<TaskStackParamList, 'PODCompletion'>>();

  const stopId = route.params.stopId;
  const stop = stops.find((s) => s.id === stopId);
  const baseCodAmount = Number(stop?.order.cod_amount) || 0;
  const deliveryFee = Number(stop?.order.delivery_fee) || 0;
  const insuranceFee = Number(stop?.order.insurance_fee) || 0;
  const feePayer = stop?.order.fee_payer || 'SENDER';
  const expectedCod = getOrderDriverCollectAmount(stop?.order);

  // Form states
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [collectedAmount, setCollectedAmount] = useState<string>(
    expectedCod > 0 ? String(expectedCod) : '0',
  );
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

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

  // ─── Chụp ảnh từ Camera (Ưu tiên chính) ──────────────────────────────────
  const handleTakePhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Quyền truy cập Camera',
          'Vui lòng cấp quyền truy cập Camera trong Cài đặt thiết bị để chụp ảnh kiện hàng làm minh chứng giao hàng.',
          [{ text: 'Đã hiểu' }],
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        try {
          const compressed = await compressImageUnder1MB(result.assets[0].uri);
          setPhotoUri(compressed);
        } catch {
          setPhotoUri(result.assets[0].uri);
        }
      }
    } catch {
      Alert.alert('Lỗi Camera', 'Không thể khởi động camera. Vui lòng thử lại.');
    }
  };

  // ─── Chọn ảnh từ Thư viện (Tùy chọn phụ) ──────────────────────────────────
  const handlePickFromGallery = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Quyền truy cập Thư viện',
          'Vui lòng cấp quyền truy cập Thư viện ảnh trong Cài đặt thiết bị.',
          [{ text: 'Đã hiểu' }],
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        try {
          const compressed = await compressImageUnder1MB(result.assets[0].uri);
          setPhotoUri(compressed);
        } catch {
          setPhotoUri(result.assets[0].uri);
        }
      }
    } catch {
      Alert.alert('Lỗi Thư viện', 'Không thể mở thư viện ảnh. Vui lòng thử lại.');
    }
  };

  // ─── Xử lý gửi POD lên máy chủ ───────────────────────────────────────────
  const executeSubmit = async (finalAmount: number) => {
    if (!token) {
      Alert.alert('Lỗi xác thực', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', [
        { text: 'Đồng ý', onPress: () => logout() },
      ]);
      return;
    }

    if (!photoUri) {
      toast.warning('Thiếu ảnh minh chứng', 'Vui lòng chụp ảnh kiện hàng trước khi hoàn thành.');
      Alert.alert('Thiếu ảnh minh chứng', 'Vui lòng chụp ảnh kiện hàng trước khi hoàn thành.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitStopPodApi(
        stop.id,
        photoUri,
        finalAmount,
        notes,
        token,
      );

      if (res.success) {
        await Promise.all([
          refreshRoute(),
          typeof refreshShift === 'function' ? refreshShift() : Promise.resolve(),
        ]);
        const completionNotice = buildPodCompletionMessage({
          orderCode: stop.order.code,
          collectedAmount: finalAmount,
          expectedAmount: res.data?.expectedCollectAmount ?? expectedCod,
          codSettlementStatus: res.data?.codSettlementStatus,
          shortfallAmount: res.data?.shortfallAmount,
        });
        if (completionNotice.isShortfall) {
          toast.warning(completionNotice.toastTitle, completionNotice.toastMessage);
        } else {
          toast.success(completionNotice.toastTitle, completionNotice.toastMessage);
        }
        Alert.alert(completionNotice.alertTitle, completionNotice.alertMessage, [
          {
            text: 'Xong',
            onPress: () => navigation.navigate('StopList'),
          },
        ]);
      }
    } catch (err: unknown) {
      if (isApiError(err)) {
        if (err.status === 401) {
          Alert.alert('Phiên làm việc hết hạn', 'Vui lòng đăng nhập lại.', [
            { text: 'Đồng ý', onPress: () => logout() },
          ]);
          return;
        }
        if (err.status === 409) {
          Alert.alert(
            'Đơn hàng đã được xử lý',
            err.message || 'Điểm giao này đã được xử lý hoàn thành trước đó.',
            [
              {
                text: 'Quay lại',
                onPress: async () => {
                  await refreshRoute();
                  navigation.navigate('StopList');
                },
              },
            ],
          );
          return;
        }
        Alert.alert('Lỗi gửi POD', err.message);
      } else {
        // ── Lỗi kết nối / mất mạng → Lưu ngoại tuyến với persistent photo ──
        try {
          const persistentUri = await persistPhotoForOffline(photoUri);
          await enqueue({
            type: 'SUBMIT_POD',
            stopId: stop.id,
            orderCode: stop.order.code,
            payload: {
              photoUri: persistentUri,
              codCollected: finalAmount,
              notes,
            },
          });
          toast.info(
            'Đã lưu ngoại tuyến',
            'Dữ liệu POD sẽ tự động đẩy lên máy chủ khi có kết nối mạng.',
          );
          Alert.alert(
            'Đã lưu ngoại tuyến 📦',
            `Không có kết nối mạng. Minh chứng giao hàng cho đơn ${stop.order.code} đã được lưu trên máy và sẽ tự động đồng bộ khi có Internet.`,
            [
              {
                text: 'Đồng ý',
                onPress: () => navigation.navigate('StopList'),
              },
            ],
          );
        } catch (offlineErr) {
          const msg = offlineErr instanceof Error ? offlineErr.message : String(offlineErr);
          Alert.alert('Lỗi lưu ngoại tuyến', `Không thể lưu dữ liệu ngoại tuyến: ${msg}`);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmSubmit = () => {
    if (isSubmitting) return;

    if (!photoUri) {
      Alert.alert('Cần ảnh kiện hàng', 'Vui lòng chụp ảnh kiện hàng thực tế để làm bằng chứng giao hàng.');
      return;
    }

    const numericAmount = expectedCod > 0 ? parseInt(collectedAmount.replace(/\D/g, ''), 10) || 0 : 0;

    if (numericAmount < 0 || numericAmount > expectedCod) {
      Alert.alert(
        'Số tiền không hợp lệ',
        `Số tiền thực thu không được vượt quá số tiền COD yêu cầu (${expectedCod.toLocaleString('vi-VN')} ₫).`,
      );
      return;
    }

    // Cảnh báo nếu thu thiếu COD
    if (expectedCod > 0 && numericAmount < expectedCod) {
      Alert.alert(
        '⚠️ Cảnh báo thu thiếu COD',
        `Số tiền thực thu (${numericAmount.toLocaleString('vi-VN')} ₫) nhỏ hơn số tiền COD cần thu (${expectedCod.toLocaleString('vi-VN')} ₫).\n\nBạn có chắc chắn muốn xác nhận giao hàng và ghi nhận số tiền này?`,
        [
          { text: 'Kiểm tra lại', style: 'cancel' },
          {
            text: 'Xác nhận thu thiếu',
            style: 'destructive',
            onPress: () => showFinalConfirmation(numericAmount),
          },
        ],
      );
      return;
    }

    showFinalConfirmation(numericAmount);
  };

  const showFinalConfirmation = (finalAmount: number) => {
    Alert.alert(
      'Xác nhận hoàn thành giao hàng',
      `Đơn hàng: ${stop.order.code}\nKhách hàng: ${stop.order.receiver_name}\nTiền COD thu: ${finalAmount.toLocaleString('vi-VN')} ₫\n\nBạn xác nhận thông tin trên là chính xác?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xác nhận giao',
          onPress: () => executeSubmit(finalAmount),
        },
      ],
    );
  };

  const currentNumericCod = parseInt(collectedAmount.replace(/\D/g, ''), 10) || 0;
  const isMatchExpected = expectedCod === 0 || currentNumericCod === expectedCod;

  return (
    <SafeAreaView style={COMMON_STYLES.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
          disabled={isSubmitting}
        >
          <ArrowLeft color={COLORS.textPrimary} size={20} />
        </TouchableOpacity>
        <View style={styles.headerTextWrapper}>
          <Text style={TYPOGRAPHY.header}>Bằng chứng giao hàng (POD)</Text>
          <Text style={styles.headerSubtitle}>Đơn hàng: {stop.order.code}</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView contentContainerStyle={{ padding: SIZES.padding_md, paddingBottom: 120 }}>
          {/* ─── Vùng Chụp / Xem trước ảnh Kiện hàng ─────────────────────── */}
          <Text style={[TYPOGRAPHY.title, { marginBottom: SIZES.padding_sm }]}>
            Ảnh chụp kiện hàng thực tế <Text style={{ color: COLORS.danger }}>*</Text>
          </Text>

          {photoUri ? (
            <View style={styles.previewContainer}>
              <Image source={{ uri: photoUri }} style={styles.previewImage} resizeMode="cover" />
              <View style={styles.previewOverlay}>
                <TouchableOpacity
                  style={styles.retakeBtn}
                  onPress={handleTakePhoto}
                  disabled={isSubmitting}
                  activeOpacity={0.8}
                >
                  <RotateCcw color="#FFF" size={15} />
                  <Text style={styles.retakeText}>Chụp lại</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.galleryChangeBtn}
                  onPress={handlePickFromGallery}
                  disabled={isSubmitting}
                  activeOpacity={0.8}
                >
                  <ImageIcon color="#FFF" size={15} />
                  <Text style={styles.retakeText}>Đổi ảnh khác</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.cameraBox}>
              <TouchableOpacity
                style={styles.cameraMainAction}
                onPress={handleTakePhoto}
                disabled={isSubmitting}
                activeOpacity={0.75}
              >
                <View style={styles.cameraIconCircle}>
                  <Camera color="#FFF" size={26} />
                </View>
                <Text style={styles.cameraMainText}>Chụp ảnh kiện hàng</Text>
                <Text style={styles.cameraSubText}>
                  Khuyên dùng: Chụp rõ gói hàng tại địa chỉ của khách
                </Text>
              </TouchableOpacity>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>hoặc</Text>
                <View style={styles.dividerLine} />
              </View>

              <TouchableOpacity
                style={styles.galleryAltBtn}
                onPress={handlePickFromGallery}
                disabled={isSubmitting}
                activeOpacity={0.75}
              >
                <ImageIcon color={COLORS.primary} size={17} />
                <Text style={styles.galleryAltText}>Chọn từ thư viện ảnh</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ─── Khối Thu tiền tại điểm giao (driverCollectAmount) ───────── */}
          {expectedCod > 0 ? (
            <View style={[COMMON_STYLES.card, { marginTop: SIZES.padding_md }]}>
              <View style={styles.codHeaderRow}>
                <Text style={TYPOGRAPHY.title}>Thu tiền khi giao hàng</Text>
                <TouchableOpacity
                  style={styles.quickFillBtn}
                  onPress={() => setCollectedAmount(String(expectedCod))}
                  disabled={isSubmitting}
                >
                  <Text style={styles.quickFillText}>✓ Thu đủ</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.codSummary}>
                <View style={styles.feeBreakdownRow}>
                  <Text style={styles.feeBreakdownLabel}>Tiền hàng COD:</Text>
                  <Text style={styles.feeBreakdownValue}>
                    {baseCodAmount.toLocaleString('vi-VN')} ₫
                  </Text>
                </View>
                <View style={styles.feeBreakdownRow}>
                  <Text style={styles.feeBreakdownLabel}>Phí vận chuyển:</Text>
                  <Text style={styles.feeBreakdownValue}>
                    {deliveryFee.toLocaleString('vi-VN')} ₫
                  </Text>
                </View>
                {insuranceFee > 0 && (
                  <View style={styles.feeBreakdownRow}>
                    <Text style={styles.feeBreakdownLabel}>Phí bảo hiểm:</Text>
                    <Text style={styles.feeBreakdownValue}>
                      {insuranceFee.toLocaleString('vi-VN')} ₫
                    </Text>
                  </View>
                )}
                <View style={styles.feeBreakdownRow}>
                  <Text style={styles.feeBreakdownLabel}>Người trả phí:</Text>
                  <Text
                    style={[
                      styles.feeBreakdownValue,
                      { color: feePayer === 'RECEIVER' ? '#D92D20' : '#059669' },
                    ]}
                  >
                    {feePayer === 'RECEIVER' ? 'Người nhận trả phí' : 'Người gửi trả phí'}
                  </Text>
                </View>
                <View style={styles.totalCollectDivider} />
                <Text style={TYPOGRAPHY.bodySecondary}>Tổng tiền cần thu từ người nhận:</Text>
                <Text style={styles.expectedCodValue}>
                  {expectedCod.toLocaleString('vi-VN')} ₫
                </Text>
              </View>

              <Text style={[TYPOGRAPHY.body, { marginBottom: 6, marginTop: 14, fontWeight: '600', fontSize: 14 }]}>
                Số tiền thực tế đã thu:
              </Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                placeholder="Nhập số tiền đã nhận (VNĐ)"
                placeholderTextColor="#94A3B8"
                value={collectedAmount}
                onChangeText={setCollectedAmount}
                editable={!isSubmitting}
              />

              {collectedAmount.length > 0 && (
                <View style={styles.validationRow}>
                  {isMatchExpected ? (
                    <>
                      <CheckCircle2 color={COLORS.success} size={16} style={{ marginRight: 6 }} />
                      <Text style={{ color: COLORS.success, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                        Số tiền khớp với COD yêu cầu ({expectedCod.toLocaleString('vi-VN')} ₫)
                      </Text>
                    </>
                  ) : currentNumericCod < expectedCod ? (
                    <>
                      <AlertTriangle color="#D97706" size={16} style={{ marginRight: 6 }} />
                      <Text style={{ color: '#D97706', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                        Đang thu thiếu: {(expectedCod - currentNumericCod).toLocaleString('vi-VN')} ₫
                      </Text>
                    </>
                  ) : (
                    <Text style={{ color: COLORS.danger, fontSize: 13, fontWeight: '600' }}>
                      Số tiền vượt quá COD đơn hàng!
                    </Text>
                  )}
                </View>
              )}
            </View>
          ) : (
            <View style={[COMMON_STYLES.card, styles.noCodCard, { marginTop: SIZES.padding_md }]}>
              <Banknote color={COLORS.success} size={22} />
              <View style={{ marginLeft: 10, flex: 1 }}>
                <Text style={[TYPOGRAPHY.body, { fontWeight: '700', color: COLORS.success }]}>
                  Đơn không thu COD
                </Text>
                <Text style={TYPOGRAPHY.bodySecondary}>Khách hàng đã thanh toán trước toàn bộ.</Text>
              </View>
            </View>
          )}

          {/* ─── Ghi chú giao hàng ───────────────────────────────────────── */}
          <View style={[COMMON_STYLES.card, { marginTop: 0 }]}>
            <Text style={[TYPOGRAPHY.title, { marginBottom: 8 }]}>Ghi chú giao hàng (tùy chọn)</Text>
            <TextInput
              style={styles.textArea}
              placeholder="VD: Gửi lễ tân tầng 1, khách kiểm hàng nguyên vẹn..."
              placeholderTextColor="#94A3B8"
              multiline
              numberOfLines={3}
              value={notes}
              onChangeText={setNotes}
              editable={!isSubmitting}
              textAlignVertical="top"
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* ─── Sticky Bottom Action Bar ───────────────────────────────────── */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[
            COMMON_STYLES.primaryButton,
            styles.confirmPodBtn,
            (!photoUri || isSubmitting) && { opacity: 0.45 },
          ]}
          onPress={handleConfirmSubmit}
          disabled={!photoUri || isSubmitting}
          activeOpacity={0.85}
        >
          {isSubmitting ? (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <ActivityIndicator color="#FFF" size="small" style={{ marginRight: 8 }} />
              <Text style={TYPOGRAPHY.buttonText}>ĐANG TẢI LÊN MINH CHỨNG...</Text>
            </View>
          ) : (
            <Text style={TYPOGRAPHY.buttonText}>XÁC NHẬN GIAO THÀNH CÔNG</Text>
          )}
        </TouchableOpacity>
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
  headerTextWrapper: {
    flex: 1,
  },
  headerSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  cameraBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 20,
    alignItems: 'center',
  },
  cameraMainAction: {
    alignItems: 'center',
    width: '100%',
    paddingVertical: 8,
  },
  cameraIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 10,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  cameraMainText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cameraSubText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '85%',
    marginVertical: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  dividerText: {
    marginHorizontal: 10,
    fontSize: 12,
    color: COLORS.inactive,
  },
  galleryAltBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    width: '100%',
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  galleryAltText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  previewContainer: {
    height: 240,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#0F172A',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  retakeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 6,
  },
  galleryChangeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 6,
  },
  retakeText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  codHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  quickFillBtn: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  quickFillText: {
    color: '#059669',
    fontSize: 12,
    fontWeight: '700',
  },
  codSummary: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    borderRadius: 8,
    marginTop: 10,
  },
  feeBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  feeBreakdownLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  feeBreakdownValue: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  totalCollectDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 8,
  },
  expectedCodValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#D92D20',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: '700',
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  validationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  noCodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  textArea: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    minHeight: 80,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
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
  confirmPodBtn: {
    minHeight: 52,
    borderRadius: 8,
    backgroundColor: '#059669',
  },
});
