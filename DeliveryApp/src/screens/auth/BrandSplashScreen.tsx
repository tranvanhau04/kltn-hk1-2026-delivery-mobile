import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, StatusBar, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandLogo } from '../../components/BrandLogo';

export const BrandSplashScreen: React.FC = () => {
  // Animated progress bar (0% -> 100%)
  const progressAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Fade in whole screen
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 600,
      useNativeDriver: true,
    }).start();

    // Progress bar animation
    Animated.timing(progressAnim, {
      toValue: 1,
      duration: 1200,
      useNativeDriver: false,
    }).start();
  }, [fadeAnim, progressAnim]);

  const progressInterpolation = progressAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: ['15%', '75%', '100%'],
  });

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" {...({ backgroundColor: '#0F172A' } as any)} />
      <View style={styles.topAccentBar} />

      <SafeAreaView style={styles.safeArea}>
        <Animated.View style={[styles.centerContent, { opacity: fadeAnim }]}>
          <BrandLogo
            size="large"
            variant="dark"
            animated={true}
            showSlogan={true}
            showPills={true}
          />
        </Animated.View>

        <View style={styles.bottomSection}>
          <View style={styles.progressBarTrack}>
            <Animated.View
              style={[
                styles.progressBarFill,
                {
                  width: progressInterpolation,
                },
              ]}
            />
          </View>

          <Text style={styles.syncStatusText}>Đang đồng bộ dữ liệu hệ thống...</Text>
          <Text style={styles.copyrightText}>IUH Logistics Technology • v1.0.0</Text>
        </View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  topAccentBar: {
    height: 3,
    width: '100%',
    backgroundColor: '#D92D20',
  },
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Platform.OS === 'ios' ? 20 : 16,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  bottomSection: {
    width: '100%',
    alignItems: 'center',
    paddingBottom: 24,
  },
  progressBarTrack: {
    width: 180,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#D92D20',
    borderRadius: 2,
  },
  syncStatusText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 12,
    letterSpacing: 0.2,
  },
  copyrightText: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
    marginTop: 16,
    fontVariant: ['tabular-nums'],
  },
});
