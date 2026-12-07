import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertTriangle, CheckCircle2, AlertCircle, Info } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { COLORS, SIZES, TYPOGRAPHY, COMMON_STYLES } from '../../theme/theme';
import { useAppContext } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { RootStackParamList } from '../../navigation/RootNavigator';
import { stopTracking } from '../../services/LocationService';
import {
  closeShiftApi,
  fetchShiftSummaryApi,
  isApiError,
  ApiShiftSummaryResponse,
} from '../../lib/api';
import {
  formatCodDiscrepancy,
  formatVnd,
  normalizeDriverCodSummary,
  validateEndShiftSubmission,
} from '../../utils/codUtils';

export const EndShiftModal = () => {
  const {
    shift,
    shiftSummary: contextSummary,
    stops,
    setDriver,
    setShift,
    refreshShift,
    refreshRoute,
    refreshPickups,
  } = useAppContext();
  const { token, refreshDriverProfile } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const toast = useToast();

  const [codSubmittedText, setCodSubmittedText] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isLoadingSummary, setIsLoadingSummary] = useState<boolean>(false);
  const [summary, setSummary] = useState<ApiShiftSummaryResponse | null>(null);

  // Load live shift summary from backend on mount
  useEffect(() => {
    let isMounted = true;
    if (token) {
      setIsLoadingSummary(true);
      fetchShiftSummaryApi(token)
        .then((data) => {
          if (isMounted) {
            setSummary(data);
          }
        })
        .catch((err) => {
          console.warn('[EndShiftModal] Error fetching shift summary:', err);
        })
        .finally(() => {
          if (isMounted) {
            setIsLoadingSummary(false);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [token]);

  // Authoritative Backend COD summary (NEVER recompute by summing order.cod_amount)
  const codSummary = useMemo(() => {
    if (summary) return normalizeDriverCodSummary(summary);
    if (contextSummary) return contextSummary;
    return {
      expectedCodAmount: 0,
      collectedCodAmount: shift?.cod_collected ?? 0,
      submittedCodAmount: shift?.cod_submitted ?? 0,
      discrepancyAmount: (shift?.cod_collected ?? 0) - (shift?.cod_submitted ?? 0),
      podShortfallAmount: 0,
      shortfallOrdersCount: 0,
      pendingCodAmount: shift?.cod_collected ?? 0,
      assignedOrdersCount: stops.length,
      deliveredOrdersCount: stops.filter((s) => s.status === 'COMPLETED').length,
      failedOrdersCount: stops.filter((s) => s.status === 'FAILED').length,
    };
  }, [summary, contextSummary, shift?.cod_collected, shift?.cod_submitted, stops]);

  // Order performance metrics
  const assigned = codSummary.assignedOrdersCount;
  const delivered = codSummary.deliveredOrdersCount;
  const failed = codSummary.failedOrdersCount;
  const pendingStops = stops.filter((s) => s.status === 'PENDING' || s.status === 'ARRIVED').length;

  // Authoritative POD collected COD (read-only; driver cannot edit cod_collected)
  const expectedCod = codSummary.expectedCodAmount;
  const collectedCod = codSummary.collectedCodAmount;
  const podShortfall = codSummary.podShortfallAmount;
  const shortfallOrdersCount = codSummary.shortfallOrdersCount;

  // Real-time parsed submitted COD & shift discrepancy: collectedCodAmount - codSubmitted
  const numericSubmitted = useMemo(() => {
    const cleaned = codSubmittedText.replace(/\D/g, '');
    return cleaned ? parseInt(cleaned, 10) : 0;
  }, [codSubmittedText]);

  const hasEnteredCod = codSubmittedText.trim().length > 0;
  const codDifference = collectedCod - numericSubmitted; // > 0: thiếu, < 0: dư, 0: khớp
  const discrepancyDisplay = useMemo(() => formatCodDiscrepancy(codDifference), [codDifference]);

  const handleCodInputChange = (text: string) => {
    setValidationError(null);
    const digitsOnly = text.replace(/\D/g, '');
    if (!digitsOnly) {
      setCodSubmittedText('');
      return;
    }
    const num = parseInt(digitsOnly, 10);
    setCodSubmittedText(num.toLocaleString('vi-VN'));
  };

  const executeCloseShift = async () => {
    // Ưu tiên ID thật từ activeShift của backend, fallback sang shift context (nếu không phải mock) hoặc để undefined để backend tự tìm ca mở
    const targetShiftId =
      summary?.activeShift?.id ||
      (shift?.id && shift.id !== 'shift_123' ? shift.id : undefined);

    if (!token) {
      Alert.alert('Lỗi phiên đăng nhập', 'Không tìm thấy token xác thực. Vui lòng đăng nhập lại.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await closeShiftApi(targetShiftId, numericSubmitted, notes, token);

      // Dừng theo dõi GPS ngay khi ca làm việc đã đóng thành công
      try {
        await stopTracking();
      } catch {
        // Non-blocking GPS teardown
      }

      // Cập nhật trạng thái tài xế sang OFFLINE
      setDriver((prev) => ({
        ...prev,
        current_shift_status: 'OFFLINE',
      }));

      // Cập nhật trạng thái ca làm việc sang PENDING_SETTLEMENT
      setShift((prev) => ({
        ...(prev || {}),
        id: result.shift?.id || prev?.id || '',
        driver_id: result.shift?.driverId || prev?.driver_id || '',
        start_time: result.shift?.startTime || prev?.start_time || new Date().toISOString(),
        end_time: result.shift?.endTime || new Date().toISOString(),
        status: 'PENDING_SETTLEMENT',
        cod_collected: result.summary?.codCollected ?? collectedCod,
        cod_submitted: numericSubmitted,
      }));

      try {
        await Promise.allSettled([
          refreshDriverProfile(),
          refreshShift(),
          typeof refreshRoute === 'function' ? refreshRoute() : Promise.resolve(),
          typeof refreshPickups === 'function' ? refreshPickups() : Promise.resolve(),
        ]);
      } catch {
        // Non-blocking refresh
      }

      toast.success(
        'Đóng ca thành công',
        result.message || 'Ca làm việc đã chuyển sang trạng thái chờ đối soát.',
      );

      Alert.alert(
        'Đóng ca thành công',
        result.message || 'Ca làm việc đã chuyển sang trạng thái chờ đối soát thủ quỹ.',
        [
          {
            text: 'Đồng ý',
            onPress: () => navigation.goBack(),
          },
        ],
      );
    } catch (err) {
      const msg = isApiError(err) ? err.message : 'Không thể đóng ca trên hệ thống. Vui lòng thử lại sau.';
      toast.error('Đóng ca thất bại', msg);
      Alert.alert('Đóng ca thất bại', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirm = () => {
    if (isSubmitting) return;

    const validation = validateEndShiftSubmission({
      hasEnteredCod,
      shiftDiscrepancy: codDifference,
      notes,
    });
    if (!validation.valid) {
      setValidationError(validation.errorMessage || 'Dữ liệu đóng ca chưa hợp lệ.');
      toast.warning(
        validation.errorTitle || 'Thiếu thông tin',
        validation.errorMessage || 'Vui lòng kiểm tra lại số tiền và lý do giải trình.',
      );
      Alert.alert(
        validation.errorTitle || 'Thiếu thông tin',
        validation.errorMessage || 'Vui lòng kiểm tra lại số tiền và lý do giải trình.',
      );
      return;
    }

    setValidationError(null);

    if (codDifference !== 0) {
      const isDeficit = codDifference > 0;
      const title = isDeficit ? '⚠️ CẢNH BÁO NỘP THIẾU TIỀN COD' : 'Xác nhận chênh lệch COD (Nộp vượt)';
      const message = isDeficit
        ? `Số tiền thực nộp đang ${discrepancyDisplay.label} so với COD đã thu qua POD (${formatVnd(collectedCod)}).\n\nLý do giải trình: "${notes.trim()}"\n\nBạn có chắc chắn muốn gửi yêu cầu đóng ca với số tiền này không?`
        : `Số tiền thực nộp đang ${discrepancyDisplay.label} so với COD đã thu qua POD (${formatVnd(collectedCod)}).\n\nLý do giải trình: "${notes.trim()}"\n\nBạn có chắc chắn muốn xác nhận đóng ca không?`;

      Alert.alert(title, message, [
        { text: 'Kiểm tra lại', style: 'cancel' },
        {
          text: isDeficit ? 'Xác nhận nộp thiếu' : 'Xác nhận nộp dư',
          style: isDeficit ? 'destructive' : 'default',
          onPress: () => {
            executeCloseShift();
          },
        },
      ]);
    } else {
      executeCloseShift();
    }
  };

  return (
    <SafeAreaView style={COMMON_STYLES.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={TYPOGRAPHY.header}>Chốt ca làm việc</Text>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={{ padding: SIZES.padding_md, paddingBottom: 130 }}>
          {/* Card 1: Performance Summary */}
          <View style={COMMON_STYLES.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={TYPOGRAPHY.title}>Hiệu suất ca làm</Text>
              {isLoadingSummary && <ActivityIndicator size="small" color={COLORS.primary} />}
            </View>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statMetricNum}>{assigned}</Text>
                <Text style={TYPOGRAPHY.bodySecondary}>Đã phân công</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statBox}>
                <Text style={[styles.statMetricNum, { color: COLORS.success }]}>{delivered}</Text>
                <Text style={TYPOGRAPHY.bodySecondary}>Đã giao</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statBox}>
                <Text style={[styles.statMetricNum, { color: COLORS.danger }]}>{failed}</Text>
                <Text style={TYPOGRAPHY.bodySecondary}>Thất bại</Text>
              </View>
            </View>
          </View>

          {/* Card 2: COD Reconciliation */}
          <View style={COMMON_STYLES.card}>
            <Text style={TYPOGRAPHY.title}>Đối soát COD Cuối ca</Text>

            <View style={styles.codRow}>
              <Text style={TYPOGRAPHY.bodySecondary}>1. COD dự kiến phải thu</Text>
              <Text style={styles.codSecondaryVal} testID="endshift-expected-cod">
                {formatVnd(expectedCod)}
              </Text>
            </View>

            <View style={styles.codRow}>
              <Text style={TYPOGRAPHY.bodySecondary}>2. COD thực tế đã thu qua POD</Text>
              <Text style={styles.systemCodText} testID="endshift-collected-cod">
                {formatVnd(collectedCod)}
              </Text>
            </View>

            <View style={styles.codRow}>
              <Text style={TYPOGRAPHY.bodySecondary}>3. Thu thiếu tại POD (Shortfall)</Text>
              <Text
                style={[
                  styles.codSecondaryVal,
                  podShortfall > 0 ? styles.codDangerText : styles.codOkText,
                ]}
                testID="endshift-pod-shortfall"
              >
                {podShortfall > 0
                  ? `-${formatVnd(podShortfall)} (${shortfallOrdersCount} đơn)`
                  : '0 ₫ (0 đơn)'}
              </Text>
            </View>

            {shortfallOrdersCount > 0 && (
              <View style={styles.podShortfallNotice} testID="endshift-shortfall-banner">
                <AlertTriangle color={COLORS.danger} size={16} style={styles.inlineIcon} />
                <Text style={styles.podShortfallNoticeText}>
                  {`Ca hiện có ${shortfallOrdersCount} đơn thu thiếu COD (${formatVnd(podShortfall)}) ở trạng thái SHORTFALL_PENDING_REVIEW. Tài xế không thể tự sửa COD đã thu.`}
                </Text>
              </View>
            )}

            <Text style={styles.inputFieldLabel}>
              4. Tiền mặt thực tế nộp về két thủ quỹ <Text style={styles.requiredMark}>*</Text>
            </Text>
            <TextInput
              testID="input-cod-submitted"
              style={[
                styles.input,
                hasEnteredCod &&
                  (codDifference > 0
                    ? styles.inputMissing
                    : codDifference === 0
                    ? styles.inputMatch
                    : styles.inputSurplus),
              ]}
              keyboardType="numeric"
              placeholder="Nhập số tiền thực nộp (VNĐ)"
              placeholderTextColor="#94A3B8"
              value={codSubmittedText}
              onChangeText={handleCodInputChange}
              editable={!isSubmitting}
            />

            {/* Realtime Difference Indicator */}
            {hasEnteredCod && (
              <View
                testID="endshift-discrepancy-badge"
                style={[
                  styles.diffBadge,
                  codDifference === 0
                    ? styles.diffMatch
                    : codDifference > 0
                    ? styles.diffMissing
                    : styles.diffSurplus,
                ]}
              >
                {codDifference === 0 ? (
                  <>
                    <CheckCircle2 color={COLORS.success} size={16} style={styles.inlineIcon} />
                    <Text style={[styles.diffText, { color: COLORS.success }]}>
                      5. Chênh lệch nộp ca: {discrepancyDisplay.label}
                    </Text>
                  </>
                ) : codDifference > 0 ? (
                  <>
                    <AlertCircle color={COLORS.danger} size={16} style={styles.inlineIcon} />
                    <Text style={[styles.diffText, styles.diffTextDeficit]}>
                      5. Chênh lệch nộp ca: {discrepancyDisplay.label}
                    </Text>
                  </>
                ) : (
                  <>
                    <Info color="#2563EB" size={16} style={styles.inlineIcon} />
                    <Text style={[styles.diffText, styles.diffTextSurplus]}>
                      5. Chênh lệch nộp ca: {discrepancyDisplay.label}
                    </Text>
                  </>
                )}
              </View>
            )}

            {/* Red Warning Card when driver enters deficient COD */}
            {hasEnteredCod && codDifference > 0 && (
              <View style={styles.deficitBanner}>
                <AlertTriangle color={COLORS.danger} size={18} style={styles.deficitIcon} />
                <View style={styles.flexOne}>
                  <Text style={styles.deficitTitle}>
                    CẢNH BÁO NỘP THIẾU TIỀN COD
                  </Text>
                  <Text style={styles.deficitBody}>
                    COD đã thu qua POD là{' '}
                    <Text style={styles.boldTabular}>{formatVnd(collectedCod)}</Text>, bạn khai báo nộp{' '}
                    <Text style={styles.boldTabular}>{formatVnd(numericSubmitted)}</Text>. Chênh lệch:{' '}
                    <Text style={[styles.boldTabular, styles.codDangerText]}>
                      {discrepancyDisplay.label}
                    </Text>
                    . Bắt buộc nhập lý do giải trình rõ ràng bên dưới.
                  </Text>
                </View>
              </View>
            )}

            <Text style={styles.inputFieldLabel}>
              Lý do giải trình{' '}
              {hasEnteredCod && codDifference !== 0 ? (
                <Text style={styles.requiredMark}>* (Bắt buộc khi có chênh lệch)</Text>
              ) : (
                <Text style={styles.optionalMark}>(Tùy chọn khi khớp 0 ₫)</Text>
              )}
            </Text>
            <TextInput
              testID="input-shift-notes"
              style={[
                styles.textArea,
                validationError && hasEnteredCod && codDifference !== 0 ? styles.inputMissing : null,
              ]}
              placeholder="Nhập lý do chênh lệch hoặc ghi chú bàn giao (tối thiểu 5 ký tự khi lệch)..."
              placeholderTextColor="#94A3B8"
              multiline
              numberOfLines={3}
              value={notes}
              onChangeText={(val) => {
                setNotes(val);
                if (validationError) setValidationError(null);
              }}
              editable={!isSubmitting}
              textAlignVertical="top"
            />
            {validationError && (
              <Text style={styles.validationErrorText} testID="endshift-validation-error">
                {validationError}
              </Text>
            )}
          </View>

          {/* Pending stops warning */}
          {pendingStops > 0 && (
            <View style={[styles.warningBanner, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
              <AlertTriangle color={COLORS.danger} size={20} style={{ marginRight: 10 }} />
              <Text style={[styles.warningText, { color: '#991B1B' }]}>
                Cảnh báo: Bạn còn {pendingStops} điểm dừng chưa hoàn thành. Các đơn chưa giao sẽ được chuyển trạng thái xử lý sau.
              </Text>
            </View>
          )}

          {/* Shift Close Info Banner */}
          <View style={styles.warningBanner}>
            <AlertTriangle color="#D97706" size={20} style={{ marginRight: 10 }} />
            <Text style={styles.warningText}>
              Sau khi xác nhận đóng ca, trạng thái chuyển sang PENDING_SETTLEMENT (Chờ thủ quỹ đối soát). Bạn sẽ chuyển sang trạng thái OFFLINE.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Footer CTA */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          disabled={isSubmitting}
        >
          <Text style={styles.backButtonText}>QUAY LẠI</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="btn-confirm-close-shift"
          style={[
            COMMON_STYLES.primaryButton,
            styles.confirmShiftBtn,
            { flex: 2, opacity: isSubmitting || !hasEnteredCod ? 0.55 : 1 },
          ]}
          onPress={handleConfirm}
          disabled={isSubmitting || !hasEnteredCod}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <Text style={TYPOGRAPHY.buttonText}>XÁC NHẬN & ĐÓNG CA</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  header: {
    padding: SIZES.padding_md,
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  statBox: {
    alignItems: 'center',
    flex: 1,
  },
  statMetricNum: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
    marginBottom: 2,
  },
  statDivider: {
    width: 1,
    height: 32,
    backgroundColor: '#E2E8F0',
  },
  codRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  systemCodText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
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
    backgroundColor: '#FFFFFF',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  inputMissing: {
    borderColor: COLORS.danger,
    borderWidth: 1.5,
    backgroundColor: '#FEF2F2',
  },
  inputMatch: {
    borderColor: COLORS.success,
    borderWidth: 1.5,
    backgroundColor: '#ECFDF5',
  },
  inputSurplus: {
    borderColor: '#2563EB',
    borderWidth: 1.5,
    backgroundColor: '#EFF6FF',
  },
  deficitBanner: {
    flexDirection: 'row',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    padding: 12,
    marginTop: 12,
  },
  deficitTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#991B1B',
    marginBottom: 4,
    letterSpacing: 0.2,
  },
  deficitBody: {
    fontSize: 12,
    color: '#7F1D1D',
    lineHeight: 18,
  },
  diffBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 10,
    borderWidth: 1,
  },
  diffMatch: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  diffMissing: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  diffSurplus: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  diffText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
  textArea: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    padding: 12,
    backgroundColor: '#FFFFFF',
    minHeight: 80,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  warningBanner: {
    flexDirection: 'row',
    backgroundColor: '#FFFBEB',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  warningText: {
    flex: 1,
    color: '#92400E',
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    padding: SIZES.padding_md,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  backButton: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    minHeight: 52,
    backgroundColor: '#FFFFFF',
  },
  confirmShiftBtn: {
    minHeight: 52,
    borderRadius: 8,
  },
  backButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
    letterSpacing: 0.3,
  },
  codSecondaryVal: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  codDangerText: {
    color: COLORS.danger,
  },
  codOkText: {
    color: COLORS.success,
  },
  podShortfallNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
  },
  podShortfallNoticeText: {
    flex: 1,
    fontSize: 12,
    color: '#991B1B',
    fontWeight: '600',
    lineHeight: 17,
  },
  inputFieldLabel: {
    marginTop: 16,
    marginBottom: 8,
    fontWeight: '600',
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  requiredMark: {
    color: COLORS.danger,
    fontWeight: '700',
  },
  optionalMark: {
    color: COLORS.textSecondary,
    fontWeight: '500',
    fontSize: 12,
  },
  inlineIcon: {
    marginRight: 8,
  },
  deficitIcon: {
    marginRight: 10,
    marginTop: 2,
  },
  flexOne: {
    flex: 1,
  },
  boldTabular: {
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  diffTextDeficit: {
    color: COLORS.danger,
    fontWeight: '700',
  },
  diffTextSurplus: {
    color: '#2563EB',
    fontWeight: '700',
  },
  validationErrorText: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.danger,
  },
});
