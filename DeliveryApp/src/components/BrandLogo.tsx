import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { Truck, Zap, MapPin, Package } from 'lucide-react-native';
import { TOKENS } from '../theme/tokens';

export interface BrandLogoProps {
  size?: 'large' | 'medium' | 'small';
  variant?: 'dark' | 'light';
  animated?: boolean;
  showBadgeOnly?: boolean;
  showSlogan?: boolean;
  showPills?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'medium',
  variant = 'dark',
  animated = false,
  showBadgeOnly = false,
  showSlogan = true,
  showPills = false,
}) => {
  const isDark = variant === 'dark';

  let badgeSize = 60;
  let borderRadius = 10;
  let truckSize = 30;
  let zapSize = 10;
  let miniBadgeSize = 20;
  let titleFontSize = 22;
  let sloganFontSize = 12;

  if (size === 'large') {
    badgeSize = 72;
    borderRadius = 12;
    truckSize = 36;
    zapSize = 11;
    miniBadgeSize = 22;
    titleFontSize = 24;
    sloganFontSize = 13;
  } else if (size === 'small') {
    badgeSize = 44;
    borderRadius = 8;
    truckSize = 22;
    zapSize = 9;
    miniBadgeSize = 16;
    titleFontSize = 17;
    sloganFontSize = 11;
  }

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseOpacity = useRef(new Animated.Value(0.25)).current;

  useEffect(() => {
    if (!animated) return;

    const pulse = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.08,
            duration: 1600,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1600,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(pulseOpacity, {
            toValue: 0.08,
            duration: 1600,
            useNativeDriver: true,
          }),
          Animated.timing(pulseOpacity, {
            toValue: 0.25,
            duration: 1600,
            useNativeDriver: true,
          }),
        ]),
      ]),
    );

    pulse.start();

    return () => pulse.stop();
  }, [animated, pulseAnim, pulseOpacity]);

  return (
    <View style={styles.container}>
      <View style={styles.badgeWrapper}>
        {animated && (
          <Animated.View
            style={[
              styles.pulseRing,
              {
                width: badgeSize + 16,
                height: badgeSize + 16,
                borderRadius: borderRadius + 4,
                transform: [{ scale: pulseAnim }],
                opacity: pulseOpacity,
              },
            ]}
          />
        )}

        <View
          style={[
            styles.badge,
            isDark ? styles.badgeDark : styles.badgeLight,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius,
            },
          ]}
        >
          <Truck color="#FFFFFF" size={truckSize} strokeWidth={2.2} />

          <View
            style={[
              styles.miniBadge,
              {
                width: miniBadgeSize,
                height: miniBadgeSize,
                borderRadius: 6,
                borderColor: isDark ? '#0F172A' : '#FFFFFF',
              },
            ]}
          >
            <Zap color="#FFFFFF" size={zapSize} strokeWidth={2.5} />
          </View>
        </View>
      </View>

      {!showBadgeOnly && (
        <View style={styles.typographyContainer}>
          <View style={styles.titleRow}>
            <Text
              style={[
                styles.titleSmart,
                { fontSize: titleFontSize },
                isDark ? styles.textWhite : styles.textDark,
              ]}
            >
              SMART
            </Text>
            <Text style={[styles.titleExpress, { fontSize: titleFontSize }]}>EXPRESS</Text>
            <View style={[styles.proBadge, !isDark && styles.proBadgeLight]}>
              <Text style={[styles.proText, !isDark && styles.proTextLight]}>DRIVER</Text>
            </View>
          </View>

          {showSlogan && (
            <Text
              style={[
                styles.sloganText,
                { fontSize: sloganFontSize },
                !isDark && { color: TOKENS.colors.textSecondary },
              ]}
            >
              Nền tảng Điều phối & Giao vận Thông minh
            </Text>
          )}

          {showPills && (
            <View style={[styles.pillsRow, !isDark && styles.pillsRowLight]}>
              <View style={styles.pillItem}>
                <Zap size={11} color="#D92D20" style={{ marginRight: 4 }} />
                <Text style={[styles.pillText, !isDark && styles.pillTextLight]}>Định tuyến VRP</Text>
              </View>
              <View style={styles.pillDivider} />
              <View style={styles.pillItem}>
                <MapPin size={11} color="#2563EB" style={{ marginRight: 4 }} />
                <Text style={[styles.pillText, !isDark && styles.pillTextLight]}>Live GPS</Text>
              </View>
              <View style={styles.pillDivider} />
              <View style={styles.pillItem}>
                <Package size={11} color="#059669" style={{ marginRight: 4 }} />
                <Text style={[styles.pillText, !isDark && styles.pillTextLight]}>e-POD</Text>
              </View>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  pulseRing: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: '#D92D20',
    backgroundColor: 'transparent',
  },
  badge: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    position: 'relative',
  },
  badgeDark: {
    backgroundColor: '#1E293B',
    borderColor: '#334155',
  },
  badgeLight: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  miniBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: '#D92D20',
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  typographyContainer: {
    alignItems: 'center',
    marginTop: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleSmart: {
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  textWhite: {
    color: '#F8FAFC',
  },
  textDark: {
    color: '#0F172A',
  },
  titleExpress: {
    fontWeight: '800',
    color: '#D92D20',
    letterSpacing: 1.2,
    marginLeft: 3,
  },
  proBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 8,
    alignSelf: 'center',
  },
  proBadgeLight: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
  },
  proText: {
    color: '#E2E8F0',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  proTextLight: {
    color: '#475569',
  },
  sloganText: {
    color: '#94A3B8',
    letterSpacing: 0.2,
    marginTop: 4,
    textAlign: 'center',
    fontWeight: '500',
  },
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  pillsRowLight: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  pillItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pillText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
  },
  pillTextLight: {
    color: '#475569',
  },
  pillDivider: {
    width: 1,
    height: 10,
    backgroundColor: '#475569',
    marginHorizontal: 8,
  },
});
