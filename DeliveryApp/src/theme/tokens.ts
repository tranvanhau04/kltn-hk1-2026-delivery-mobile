import { Platform, ViewStyle, TextStyle } from 'react-native';

/**
 * SmartExpress Unified Enterprise Design Tokens
 * Synced 1:1 with Web Admin (Linear / Uber Driver / Grab Driver aesthetic)
 */
export const TOKENS = {
  colors: {
    // Surfaces & Canvas
    canvas: '#F8FAFC', // Slate-50
    surface: '#FFFFFF', // Pure White
    surfaceSubtle: '#F1F5F9', // Slate-100
    border: '#E2E8F0', // Slate-200
    borderStrong: '#CBD5E1', // Slate-300

    // Typography
    textPrimary: '#0F172A', // Slate-900
    textSecondary: '#475569', // Slate-600
    textMuted: '#94A3B8', // Slate-400
    textInverse: '#FFFFFF',
    tabInactive: '#64748B', // Slate-500

    // Brand & Primary Actions
    primary: '#0F172A', // Deep Slate CTA
    primaryPressed: '#1E293B', // Slate-800
    brand: '#D92D20', // Brand Crimson (accents, active tab, urgent)
    brandDark: '#B42318',
    brandBg: '#FEF2F2',
    brandBorder: '#FECACA',

    // Semantic Status (Muted surfaces, high-contrast text & borders)
    status: {
      success: {
        text: '#059669',
        bg: '#ECFDF5',
        border: '#A7F3D0',
        dot: '#059669',
      },
      warning: {
        text: '#D97706',
        bg: '#FFFBEB',
        border: '#FDE68A',
        dot: '#D97706',
      },
      danger: {
        text: '#DC2626',
        bg: '#FEF2F2',
        border: '#FECACA',
        dot: '#DC2626',
      },
      info: {
        text: '#2563EB',
        bg: '#EFF6FF',
        border: '#BFDBFE',
        dot: '#2563EB',
      },
      neutral: {
        text: '#475569',
        bg: '#F1F5F9',
        border: '#E2E8F0',
        dot: '#94A3B8',
      },
    },
  },

  radii: {
    badge: 6,
    control: 8,
    card: 10,
    sheet: 14,
  },

  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
  },

  touch: {
    buttonMinHeight: 48,
    stickyActionMinHeight: 52,
  },

  elevation: {
    card: Platform.select<ViewStyle>({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: {
        elevation: 1,
      },
      default: {},
    }) as ViewStyle,
    floating: Platform.select<ViewStyle>({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
      default: {},
    }) as ViewStyle,
  },

  numeric: {
    fontVariant: ['tabular-nums'],
  } as TextStyle,
} as const;
