import type { ApiShiftSummaryResponse } from '../lib/api';

export type CodSettlementStatus =
  | 'NONE'
  | 'PENDING_COLLECTION'
  | 'COLLECTED_BY_DRIVER'
  | 'SHORTFALL_PENDING_REVIEW'
  | 'RECONCILED_AT_HUB'
  | 'RETURN_FEE_PENDING'
  | 'PAYOUT_PROCESSING'
  | 'PAID_TO_SENDER'
  | 'SETTLED_BY_OFFSET';

export interface DriverCodSummary {
  expectedCodAmount: number;
  collectedCodAmount: number;
  submittedCodAmount: number;
  discrepancyAmount: number;
  podShortfallAmount: number;
  shortfallOrdersCount: number;
  pendingCodAmount: number;
  assignedOrdersCount: number;
  deliveredOrdersCount: number;
  failedOrdersCount: number;
}

function safeMoney(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

/**
 * Extracts authoritative COD summary metrics directly from Backend GET /api/driver/shift/summary.
 * Never recomputes authoritative COD by summing order.cod_amount on the client.
 */
export function normalizeDriverCodSummary(
  summary?: ApiShiftSummaryResponse | null,
): DriverCodSummary {
  if (!summary) {
    return {
      expectedCodAmount: 0,
      collectedCodAmount: 0,
      submittedCodAmount: 0,
      discrepancyAmount: 0,
      podShortfallAmount: 0,
      shortfallOrdersCount: 0,
      pendingCodAmount: 0,
      assignedOrdersCount: 0,
      deliveredOrdersCount: 0,
      failedOrdersCount: 0,
    };
  }

  const collectedCodAmount =
    summary.collectedCodAmount !== undefined && summary.collectedCodAmount !== null
      ? safeMoney(summary.collectedCodAmount)
      : summary.activeShift?.codCollected !== undefined && summary.activeShift?.codCollected !== null
      ? safeMoney(summary.activeShift.codCollected)
      : safeMoney(summary.pendingCodAmount);

  const submittedCodAmount =
    summary.submittedCodAmount !== undefined && summary.submittedCodAmount !== null
      ? safeMoney(summary.submittedCodAmount)
      : safeMoney(summary.activeShift?.codSubmitted);

  const discrepancyAmount =
    summary.discrepancyAmount !== undefined && summary.discrepancyAmount !== null
      ? safeMoney(summary.discrepancyAmount)
      : collectedCodAmount - submittedCodAmount;

  return {
    expectedCodAmount: safeMoney(summary.expectedCodAmount),
    collectedCodAmount,
    submittedCodAmount,
    discrepancyAmount,
    podShortfallAmount: Math.max(0, safeMoney(summary.podShortfallAmount)),
    shortfallOrdersCount: Math.max(0, Math.trunc(safeMoney(summary.shortfallOrdersCount))),
    pendingCodAmount: Math.max(0, safeMoney(summary.pendingCodAmount, Math.max(0, discrepancyAmount))),
    assignedOrdersCount: Math.max(0, Math.trunc(safeMoney(summary.assignedOrdersCount))),
    deliveredOrdersCount: Math.max(0, Math.trunc(safeMoney(summary.deliveredOrdersCount))),
    failedOrdersCount: Math.max(0, Math.trunc(safeMoney(summary.failedOrdersCount))),
  };
}

export function formatVnd(amount: number): string {
  const safe = safeMoney(amount);
  return `${Math.abs(safe).toLocaleString('vi-VN')} ₫`;
}

export interface CodDiscrepancyDisplay {
  kind: 'MATCH' | 'DEFICIT' | 'SURPLUS';
  /** Standardized human-readable text: "0 ₫ (Khớp)", "Thiếu -₫50.000", "Dư +₫20.000" */
  label: string;
  /** Compact signed value for metric grids: "0 ₫ (Khớp)", "-50.000 ₫", "+20.000 ₫" */
  signedText: string;
  color: string;
  bgColor: string;
  borderColor: string;
}

/**
 * Canonical discrepancy sign convention matching Backend & ShiftHistoryScreen:
 *   codDifference = codCollected - codSubmitted
 *   - codDifference > 0 => Driver collected MORE than submitted => DEFICIT ("Thiếu -₫X", red)
 *   - codDifference < 0 => Driver submitted MORE than collected => SURPLUS ("Dư +₫X", blue)
 *   - codDifference === 0 => MATCH ("0 ₫ (Khớp)", green)
 */
export function formatCodDiscrepancy(codDifference: number): CodDiscrepancyDisplay {
  const diff = safeMoney(codDifference);
  if (diff === 0) {
    return {
      kind: 'MATCH',
      label: '0 ₫ (Khớp)',
      signedText: '0 ₫ (Khớp)',
      color: '#059669',
      bgColor: '#ECFDF5',
      borderColor: '#A7F3D0',
    };
  }
  const absFormatted = Math.abs(diff).toLocaleString('vi-VN');
  if (diff > 0) {
    return {
      kind: 'DEFICIT',
      label: `Thiếu -₫${absFormatted}`,
      signedText: `-${absFormatted} ₫`,
      color: '#DC2626',
      bgColor: '#FEF2F2',
      borderColor: '#FECACA',
    };
  }
  return {
    kind: 'SURPLUS',
    label: `Dư +₫${absFormatted}`,
    signedText: `+${absFormatted} ₫`,
    color: '#2563EB',
    bgColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  };
}

export interface CodSettlementBadgeMeta {
  label: string;
  color: string;
  bgColor: string;
  borderColor: string;
  isShortfall: boolean;
}

export function getCodSettlementStatusMeta(
  status?: string | null,
): CodSettlementBadgeMeta | null {
  switch (status) {
    case 'SHORTFALL_PENDING_REVIEW':
      return {
        label: 'Thiếu COD · Chờ duyệt',
        color: '#DC2626',
        bgColor: '#FEF2F2',
        borderColor: '#FECACA',
        isShortfall: true,
      };
    case 'COLLECTED_BY_DRIVER':
      return {
        label: 'Đã thu đủ COD',
        color: '#059669',
        bgColor: '#ECFDF5',
        borderColor: '#A7F3D0',
        isShortfall: false,
      };
    case 'RECONCILED_AT_HUB':
      return {
        label: 'Đã đối soát tại Hub',
        color: '#2563EB',
        bgColor: '#EFF6FF',
        borderColor: '#BFDBFE',
        isShortfall: false,
      };
    case 'PAYOUT_PROCESSING':
      return {
        label: 'Đang đối soát chi trả',
        color: '#4F46E5',
        bgColor: '#EEF2FF',
        borderColor: '#C7D2FE',
        isShortfall: false,
      };
    case 'PAID_TO_SENDER':
      return {
        label: 'Đã chi trả Shop',
        color: '#059669',
        bgColor: '#ECFDF5',
        borderColor: '#A7F3D0',
        isShortfall: false,
      };
    case 'SETTLED_BY_OFFSET':
      return {
        label: 'Đã cấn trừ công nợ',
        color: '#0D9488',
        bgColor: '#F0FDFA',
        borderColor: '#99F6E4',
        isShortfall: false,
      };
    case 'RETURN_FEE_PENDING':
      return {
        label: 'Chờ khấu trừ phí hoàn',
        color: '#D97706',
        bgColor: '#FFFBEB',
        borderColor: '#FDE68A',
        isShortfall: false,
      };
    default:
      return null;
  }
}

export const MIN_DISCREPANCY_REASON_LENGTH = 5;

export interface EndShiftValidationResult {
  valid: boolean;
  errorTitle?: string;
  errorMessage?: string;
}

/**
 * Validates EndShift COD submission strictly per Phase 5.6 rules:
 * - Submitted cash must be entered.
 * - If shiftDiscrepancy === 0 (collectedCodAmount - codSubmitted === 0): reason is optional.
 * - If shiftDiscrepancy !== 0: reason is REQUIRED (at least 5 non-whitespace characters).
 */
export function validateEndShiftSubmission(params: {
  hasEnteredCod: boolean;
  shiftDiscrepancy: number;
  notes: string;
}): EndShiftValidationResult {
  if (!params.hasEnteredCod) {
    return {
      valid: false,
      errorTitle: 'Chưa nhập số tiền',
      errorMessage: 'Vui lòng nhập số tiền COD thực tế bạn nộp về két thủ quỹ.',
    };
  }

  if (params.shiftDiscrepancy !== 0) {
    const trimmed = params.notes.trim();
    if (!trimmed) {
      return {
        valid: false,
        errorTitle: 'Bắt buộc nhập lý do chênh lệch',
        errorMessage:
          'Số tiền thực nộp đang chênh lệch so với COD đã thu qua POD. Vui lòng nhập lý do giải trình rõ ràng trước khi đóng ca.',
      };
    }
    if (trimmed.length < MIN_DISCREPANCY_REASON_LENGTH) {
      return {
        valid: false,
        errorTitle: 'Lý do giải trình quá ngắn',
        errorMessage: `Vui lòng nhập lý do giải trình tối thiểu ${MIN_DISCREPANCY_REASON_LENGTH} ký tự khi có chênh lệch COD.`,
      };
    }
  }

  return { valid: true };
}

export interface PodCompletionAlertContent {
  isShortfall: boolean;
  toastTitle: string;
  toastMessage: string;
  alertTitle: string;
  alertMessage: string;
}

/**
 * Builds driver-facing notification after Backend confirms POST /api/stops/:id/pod.
 * Clearly highlights SHORTFALL_PENDING_REVIEW whenever collected < expected or backend flags shortfall.
 */
export function buildPodCompletionMessage(params: {
  orderCode: string;
  collectedAmount: number;
  expectedAmount: number;
  codSettlementStatus?: string | null;
  shortfallAmount?: number | null;
}): PodCompletionAlertContent {
  const collected = safeMoney(params.collectedAmount);
  const expected = safeMoney(params.expectedAmount);
  const backendShortfall =
    params.shortfallAmount !== undefined && params.shortfallAmount !== null
      ? Math.max(0, safeMoney(params.shortfallAmount))
      : Math.max(0, expected - collected);

  const isShortfall =
    params.codSettlementStatus === 'SHORTFALL_PENDING_REVIEW' ||
    (expected > 0 && collected < expected) ||
    backendShortfall > 0;

  if (isShortfall) {
    return {
      isShortfall: true,
      toastTitle: 'Đã ghi nhận giao hàng (Thiếu COD)',
      toastMessage: `Đơn ${params.orderCode} thiếu ${backendShortfall.toLocaleString('vi-VN')} ₫ — chuyển trạng thái SHORTFALL_PENDING_REVIEW.`,
      alertTitle: 'Giao hàng thành công — Có thiếu COD',
      alertMessage: `Đơn ${params.orderCode} đã ghi nhận POD.\n• Cần thu: ${expected.toLocaleString('vi-VN')} ₫\n• Thực thu: ${collected.toLocaleString('vi-VN')} ₫\n• Thiếu COD: ${backendShortfall.toLocaleString('vi-VN')} ₫\n\nĐơn hàng đã chuyển sang trạng thái SHORTFALL_PENDING_REVIEW để Quản trị viên (ADMIN) kiểm tra và xử lý đối soát.`,
    };
  }

  return {
    isShortfall: false,
    toastTitle: 'Giao hàng thành công!',
    toastMessage: `Đơn ${params.orderCode} đã hoàn tất. COD: ${collected.toLocaleString('vi-VN')} ₫`,
    alertTitle: 'Giao hàng thành công!',
    alertMessage: `Đã ghi nhận minh chứng cho đơn ${params.orderCode}.\nCOD đã thu: ${collected.toLocaleString('vi-VN')} ₫`,
  };
}
