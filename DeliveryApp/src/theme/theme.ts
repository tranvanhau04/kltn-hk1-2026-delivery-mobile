import { StyleSheet } from 'react-native';
import { TOKENS } from './tokens';

export { TOKENS };

export const COLORS: {
  primary: string;
  brand: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  background: string;
  surface: string;
  surfaceSubtle: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
  borderStrong: string;
  inactive: string;
} = {
  primary: TOKENS.colors.primary, // Deep Slate #0F172A
  brand: TOKENS.colors.brand, // Brand Crimson #D92D20
  success: TOKENS.colors.status.success.text, // #059669
  warning: TOKENS.colors.status.warning.text, // #D97706
  danger: TOKENS.colors.status.danger.text, // #DC2626
  info: TOKENS.colors.status.info.text, // #2563EB
  background: TOKENS.colors.canvas, // #F8FAFC
  surface: TOKENS.colors.surface, // #FFFFFF
  surfaceSubtle: TOKENS.colors.surfaceSubtle, // #F1F5F9
  textPrimary: TOKENS.colors.textPrimary, // #0F172A
  textSecondary: TOKENS.colors.textSecondary, // #475569
  border: TOKENS.colors.border, // #E2E8F0
  borderStrong: TOKENS.colors.borderStrong, // #CBD5E1
  inactive: TOKENS.colors.textMuted, // #94A3B8
};

export const SIZES = {
  radius_sm: TOKENS.radii.badge, // 6px for badges/tags
  radius_md: TOKENS.radii.control, // 8px for buttons/inputs
  radius_lg: TOKENS.radii.card, // 10px for cards/modals
  padding_sm: 8,
  padding_md: 16,
  padding_lg: 24,
  button_height: 48, // Minimum 48px thumb-friendly tap target
};

export const TYPOGRAPHY = StyleSheet.create({
  header: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  bodySecondary: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
});

export const COMMON_STYLES = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.radius_lg,
    padding: SIZES.padding_md,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
    marginBottom: SIZES.padding_md,
  },
  primaryButton: {
    backgroundColor: COLORS.primary,
    minHeight: SIZES.button_height,
    paddingHorizontal: 16,
    borderRadius: SIZES.radius_md,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  brandButton: {
    backgroundColor: COLORS.brand,
    minHeight: SIZES.button_height,
    paddingHorizontal: 16,
    borderRadius: SIZES.radius_md,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  successButton: {
    backgroundColor: COLORS.success,
    minHeight: SIZES.button_height,
    paddingHorizontal: 16,
    borderRadius: SIZES.radius_md,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  dangerButton: {
    backgroundColor: '#FEF2F2',
    minHeight: SIZES.button_height,
    paddingHorizontal: 16,
    borderRadius: SIZES.radius_md,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FECACA',
    flexDirection: 'row',
  },
  dangerButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.danger,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  dotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: SIZES.radius_sm,
    borderWidth: 1,
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
