import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline, PROVIDER_DEFAULT } from 'react-native-maps';
import * as Location from 'expo-location';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import {
  ArrowLeft,
  MapPin,
  User,
  Locate,
  Clock,
  CheckCircle2,
  Layers,
  Phone,
} from 'lucide-react-native';
import { SIZES } from '../theme/theme';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { markStopArrivedApi } from '../lib/api';
import { emitLocation } from '../lib/socketClient';
import { OSMMapView, OSMMapViewRef } from '../components/OSMMapView';

export interface LiveNavigationParams {
  destination: {
    latitude: number;
    longitude: number;
  };
  address: string;
  customerName: string;
  customerPhone?: string;
  orderCode?: string;
  stopId?: string;
}

type LiveNavigationRouteProp = RouteProp<
  { LiveNavigationScreen: LiveNavigationParams },
  'LiveNavigationScreen'
>;

export const LiveNavigationScreen = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<LiveNavigationRouteProp>();
  const { markStopArrived, refreshRoute } = useAppContext();
  const { token } = useAuth();
  const toast = useToast();

  // Extract params safely
  const params = route.params || {};
  const destLat = params.destination?.latitude ?? 10.8222;
  const destLng = params.destination?.longitude ?? 106.6875;
  const destination = useMemo(
    () => ({
      latitude: destLat,
      longitude: destLng,
    }),
    [destLat, destLng]
  );
  const address = params.address || 'Địa chỉ đang tải...';
  const customerName = params.customerName || 'Khách hàng';
  const customerPhone = params.customerPhone;
  const orderCode = params.orderCode;
  const stopId = params.stopId;

  // ─── Map Ref & Camera Mode State ───────────────────────────────────────────
  const mapRef = useRef<MapView>(null);
  const osmMapRef = useRef<OSMMapViewRef>(null);

  // 3D Driving perspective vs 2D Overview perspective
  const [is3DMode, setIs3DMode] = useState<boolean>(true);
  const is3DModeRef = useRef<boolean>(true);
  const followsUserRef = useRef<boolean>(true);
  const prevLocationRef = useRef<{ latitude: number; longitude: number } | null>(null);

  const [currentLocation, setCurrentLocation] = useState<{
    latitude: number;
    longitude: number;
    heading: number;
  } | null>(null);

  const [polylineCoords, setPolylineCoords] = useState<
    Array<{ latitude: number; longitude: number }>
  >([]);
  const [distanceKm, setDistanceKm] = useState<string | null>(null);
  const [durationMin, setDurationMin] = useState<number | null>(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState<boolean>(false);
  const [followsUser, setFollowsUser] = useState<boolean>(true);
  const [isArriving, setIsArriving] = useState<boolean>(false);

  // ─── Calculate Bearing / Heading Fallback ──────────────────────────────────
  const calculateHeading = (
    prev: { latitude: number; longitude: number } | null,
    curr: { latitude: number; longitude: number },
    rawHeading?: number | null
  ): number => {
    if (rawHeading !== undefined && rawHeading !== null && rawHeading >= 0) {
      return rawHeading;
    }
    if (prev && (prev.latitude !== curr.latitude || prev.longitude !== curr.longitude)) {
      const lat1 = (prev.latitude * Math.PI) / 180;
      const lat2 = (curr.latitude * Math.PI) / 180;
      const dLon = ((curr.longitude - prev.longitude) * Math.PI) / 180;
      const y = Math.sin(dLon) * Math.cos(lat2);
      const x =
        Math.cos(lat1) * Math.sin(lat2) -
        Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
      const brng = (Math.atan2(y, x) * 180) / Math.PI;
      return (brng + 360) % 360;
    }
    return 0;
  };

  // ─── 1. Fetch OSRM Road Route ───────────────────────────────────────────────
  const fetchRoute = useCallback(
    async (
      origin: { latitude: number; longitude: number },
      dest: { latitude: number; longitude: number }
    ) => {
      setIsLoadingRoute(true);
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${origin.longitude},${origin.latitude};${dest.longitude},${dest.latitude}?overview=full&geometries=geojson`;
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
            const r = data.routes[0];
            const coordinates = r.geometry.coordinates.map(
              (c: [number, number]) => ({
                latitude: c[1],
                longitude: c[0],
              })
            );
            setPolylineCoords(coordinates);
            setDistanceKm((r.distance / 1000).toFixed(1));
            setDurationMin(Math.round(r.duration / 60));
            return;
          }
        }
      } catch (err) {
        console.warn('[LiveNavigation] OSRM route fetch failed, using straight line fallback:', err);
      } finally {
        setIsLoadingRoute(false);
      }

      // Fallback: Straight line
      setPolylineCoords([
        { latitude: origin.latitude, longitude: origin.longitude },
        { latitude: dest.latitude, longitude: dest.longitude },
      ]);
    },
    []
  );

  // ─── 2. Setup GPS Tracking & 3D Navigation Camera ──────────────────────────
  useEffect(() => {
    let watcher: Location.LocationSubscription | null = null;
    let isMounted = true;

    const setupLocationTracking = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert(
            'Quyền truy cập vị trí',
            'Ứng dụng cần quyền định vị GPS để theo dõi và chỉ đường 3D trực tiếp.'
          );
          return;
        }

        // Get initial location
        const initialPos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });

        if (!isMounted) return;

        const rawHeading = initialPos.coords.heading;
        const initialHeading =
          rawHeading !== null && rawHeading !== undefined && rawHeading >= 0
            ? rawHeading
            : 0;

        const origin = {
          latitude: initialPos.coords.latitude,
          longitude: initialPos.coords.longitude,
          heading: initialHeading,
        };
        prevLocationRef.current = origin;
        setCurrentLocation(origin);

        // Fetch route from current pos to destination
        await fetchRoute(origin, destination);

        // Initial 3D camera setup
        if (Platform.OS === 'android') {
          if (is3DModeRef.current) {
            osmMapRef.current?.recenterTo(origin.latitude, origin.longitude, 18);
            osmMapRef.current?.setViewMode('3D');
          }
        } else if (mapRef.current && is3DModeRef.current) {
          mapRef.current.animateCamera(
            {
              center: {
                latitude: origin.latitude,
                longitude: origin.longitude,
              },
              pitch: 60,
              heading: origin.heading,
              zoom: 18,
              altitude: 100,
            },
            { duration: 1000 }
          );
        }

        // Start continuous watcher for real-time 3D camera updates
        watcher = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            distanceInterval: 5,
            timeInterval: 2000,
          },
          (newPos) => {
            if (!isMounted) return;
            const { latitude, longitude } = newPos.coords;
            const userHeading = calculateHeading(
              prevLocationRef.current,
              { latitude, longitude },
              newPos.coords.heading
            );

            const updated = {
              latitude,
              longitude,
              heading: userHeading,
            };
            prevLocationRef.current = updated;
            setCurrentLocation(updated);

            // Emit live GPS coordinates to backend and dispatchers
            emitLocation({
              latitude,
              longitude,
            });

            // STEP 2: 3D Navigation Camera update on every location tick
            if (followsUserRef.current && mapRef.current) {
              if (is3DModeRef.current) {
                mapRef.current.animateCamera(
                  {
                    center: { latitude, longitude },
                    pitch: 60,
                    heading: userHeading,
                    zoom: 18,
                    altitude: 100,
                  },
                  { duration: 800 }
                );
              } else {
                mapRef.current.animateCamera(
                  {
                    center: { latitude, longitude },
                    pitch: 0,
                    heading: 0,
                    zoom: 16,
                  },
                  { duration: 800 }
                );
              }
            }
          }
        );
      } catch (error) {
        console.warn('[LiveNavigation] Location tracking error:', error);
      }
    };

    setupLocationTracking();

    return () => {
      isMounted = false;
      if (watcher) {
        watcher.remove();
      }
    };
  }, [destination, fetchRoute]);

  // ─── 3. Toggle Button: 3D Navigation Camera ↔ 2D Overview ─────────────────
  const toggleCameraMode = () => {
    const nextMode = !is3DMode;
    setIs3DMode(nextMode);
    is3DModeRef.current = nextMode;

    if (Platform.OS === 'android') {
      setFollowsUser(nextMode);
      followsUserRef.current = nextMode;
      osmMapRef.current?.setViewMode(nextMode ? '3D' : '2D');
      return;
    }

    setFollowsUser(true);
    followsUserRef.current = true;

    if (!mapRef.current) return;

    if (nextMode) {
      // Switch to 3D Navigation Camera: Tilted driving view
      if (currentLocation) {
        mapRef.current.animateCamera(
          {
            center: {
              latitude: currentLocation.latitude,
              longitude: currentLocation.longitude,
            },
            pitch: 60,
            heading: currentLocation.heading ?? 0,
            zoom: 18,
            altitude: 100,
          },
          { duration: 800 }
        );
      }
    } else {
      // Switch to 2D Overview: Fit route between driver & destination
      if (currentLocation && destination) {
        mapRef.current.fitToCoordinates([currentLocation, destination], {
          edgePadding: {
            top: insets.top + 80,
            right: 50,
            bottom: insets.bottom + 240,
            left: 50,
          },
          animated: true,
        });
      } else if (currentLocation) {
        mapRef.current.animateCamera(
          {
            center: {
              latitude: currentLocation.latitude,
              longitude: currentLocation.longitude,
            },
            pitch: 0,
            heading: 0,
            zoom: 16,
          },
          { duration: 800 }
        );
      }
    }
  };

  // ─── 4. Recenter Handler ───────────────────────────────────────────────────
  const handleRecenter = () => {
    setFollowsUser(true);
    followsUserRef.current = true;

    if (Platform.OS === 'android') {
      const targetLat = currentLocation?.latitude ?? destination.latitude;
      const targetLng = currentLocation?.longitude ?? destination.longitude;
      osmMapRef.current?.recenterTo(
        targetLat,
        targetLng,
        is3DModeRef.current ? 18 : 17
      );
      return;
    }

    if (!mapRef.current) return;

    if (is3DMode && currentLocation) {
      mapRef.current.animateCamera(
        {
          center: {
            latitude: currentLocation.latitude,
            longitude: currentLocation.longitude,
          },
          pitch: 60,
          heading: currentLocation.heading ?? 0,
          zoom: 18,
          altitude: 100,
        },
        { duration: 800 }
      );
    } else if (currentLocation && destination) {
      mapRef.current.fitToCoordinates([currentLocation, destination], {
        edgePadding: {
          top: insets.top + 80,
          right: 50,
          bottom: insets.bottom + 240,
          left: 50,
        },
        animated: true,
      });
    } else if (currentLocation) {
      mapRef.current.animateCamera(
        {
          center: {
            latitude: currentLocation.latitude,
            longitude: currentLocation.longitude,
          },
          pitch: 0,
          heading: 0,
          zoom: 16,
        },
        { duration: 800 }
      );
    }
  };

  // ─── 5. Handle Call Customer ───────────────────────────────────────────────
  const handleCallCustomer = async () => {
    if (!customerPhone) return;
    const cleanPhone = customerPhone.replace(/[^0-9+]/g, '');
    const telUrl = `tel:${cleanPhone}`;
    try {
      const canOpen = await Linking.canOpenURL(telUrl);
      if (canOpen) {
        await Linking.openURL(telUrl);
      } else {
        Alert.alert('Thông báo', `Không thể quay số trực tiếp đến ${cleanPhone}.`);
      }
    } catch {
      Alert.alert('Lỗi', 'Không thể khởi chạy ứng dụng gọi điện thoại.');
    }
  };

  // ─── 6. STEP 3: Handle "ĐÃ ĐẾN NƠI" (Arrived) Flow ──────────────────────────
  const handleArrived = () => {
    Alert.alert(
      'Xác nhận đến nơi',
      `Bạn xác nhận đã có mặt tại địa chỉ giao hàng của "${customerName}"?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'ĐÃ ĐẾN NƠI',
          onPress: async () => {
            if (!stopId) {
              Alert.alert('Thành công', 'Đã đến điểm giao hàng.');
              navigation.goBack();
              return;
            }

            setIsArriving(true);
            try {
              if (token) {
                await markStopArrivedApi(stopId, token);
              }
              markStopArrived(stopId);
              await refreshRoute();
              toast.success('Đã đến nơi', 'Cập nhật trạng thái điểm dừng thành công.');
            } catch (err: any) {
              console.warn('[LiveNavigation] markStopArrived error:', err);
              markStopArrived(stopId);
              toast.info('Đã ghi nhận', 'Đã cập nhật trạng thái đến nơi (ngoại tuyến).');
            } finally {
              setIsArriving(false);
              // Route driver directly to StopDetail screen to complete POD and COD
              navigation.navigate('StopDetail', { stopId });
            }
          },
        },
      ]
    );
  };

  const osmNavPolyline = useMemo<Array<[number, number]>>(
    () => polylineCoords.map((p) => [p.latitude, p.longitude]),
    [polylineCoords]
  );

  return (
    <View style={styles.container}>
      {/* MAP VIEW: OSM/Google WebView tiles on Android (no Google Maps API key crash), native MapView on iOS */}
      {Platform.OS === 'android' ? (
        <OSMMapView
          ref={osmMapRef}
          style={styles.map}
          latitude={currentLocation?.latitude ?? destination.latitude}
          longitude={currentLocation?.longitude ?? destination.longitude}
          zoom={18}
          driverCoords={currentLocation}
          targetCoord={destination}
          navPolyline={osmNavPolyline}
          isNavigating={true}
          initialViewMode="3D"
          onUserPan={() => {
            setFollowsUser(false);
            followsUserRef.current = false;
          }}
        />
      ) : (
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={PROVIDER_DEFAULT}
          showsUserLocation={true}
          showsMyLocationButton={false}
          showsCompass={true}
          showsScale={false}
          showsBuildings={true}
          pitchEnabled={true}
          rotateEnabled={true}
          initialCamera={{
            center: destination,
            pitch: 60,
            heading: 0,
            zoom: 18,
            altitude: 100,
          }}
          onPanDrag={() => {
            setFollowsUser(false);
            followsUserRef.current = false;
          }}
        >
          {/* Destination Marker */}
          <Marker
            coordinate={destination}
            title={customerName}
            description={address}
            pinColor="#EF4444"
          />

          {/* Navigation Polyline Route */}
          {polylineCoords.length > 0 && (
            <Polyline
              coordinates={polylineCoords}
              strokeColor="#2563EB"
              strokeWidth={5}
              lineCap="round"
              lineJoin="round"
            />
          )}
        </MapView>
      )}

      {/* FLOATING TOP BAR CONTROLS */}
      <View style={[styles.topBar, { top: insets.top + 12 }]} pointerEvents="box-none">
        {/* Back Button */}
        <TouchableOpacity
          style={styles.floatingRoundButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft color="#0F172A" size={20} />
        </TouchableOpacity>

        {/* Right Action Group: 3D/2D Toggle + Recenter */}
        <View style={styles.topRightControls}>
          {/* 3D / 2D Mode Toggle Button */}
          <TouchableOpacity
            style={[
              styles.modeTogglePill,
              is3DMode ? styles.modeToggle3D : styles.modeToggle2D,
            ]}
            onPress={toggleCameraMode}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={is3DMode ? 'Chuyển sang Chế độ 2D' : 'Chuyển sang Chế độ 3D'}
          >
            <Layers color={is3DMode ? '#FFFFFF' : '#0F172A'} size={16} style={{ marginRight: 6 }} />
            <Text
              style={[
                styles.modeToggleText,
                is3DMode ? styles.modeToggleText3D : styles.modeToggleText2D,
              ]}
            >
              {is3DMode ? 'Chế độ 3D' : 'Chế độ 2D'}
            </Text>
          </TouchableOpacity>

          {/* Recenter Button */}
          <TouchableOpacity
            style={styles.floatingRoundButton}
            onPress={handleRecenter}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Căn giữa bản đồ"
          >
            <Locate color={followsUser ? '#2563EB' : '#475569'} size={20} />
          </TouchableOpacity>
        </View>
      </View>

      {/* FLOATING BOTTOM CARD (ENTERPRISE MASTER-DETAIL / GRAB STYLE) */}
      <View style={[styles.floatingCard, { bottom: insets.bottom + 14 }]}>
        {/* Header: Live Badge + ETA */}
        <View style={styles.cardHeader}>
          <View style={[styles.badgeLive, is3DMode && styles.badgeLive3D]}>
            <View style={[styles.pulsingDot, is3DMode && styles.pulsingDot3D]} />
            <Text style={[styles.badgeLiveText, is3DMode && styles.badgeLiveText3D]}>
              {is3DMode ? 'ĐANG DẪN ĐƯỜNG 3D' : 'TỔNG QUAN LỘ TRÌNH 2D'}
            </Text>
          </View>

          {isLoadingRoute ? (
            <ActivityIndicator size="small" color="#2563EB" />
          ) : distanceKm && durationMin ? (
            <View style={styles.etaContainer}>
              <Clock color="#2563EB" size={13} style={{ marginRight: 4 }} />
              <Text style={styles.etaText}>
                {durationMin} phút ({distanceKm} km)
              </Text>
            </View>
          ) : null}
        </View>

        {/* Customer Information & Order Code */}
        <View style={styles.customerRow}>
          <View style={styles.iconCircle}>
            <User color="#0F172A" size={17} />
          </View>
          <View style={styles.textColumn}>
            <View style={styles.nameAndCodeRow}>
              <Text style={styles.customerName} numberOfLines={1}>
                {customerName}
              </Text>
              {orderCode ? (
                <View style={styles.orderCodeBadge}>
                  <Text style={styles.orderCodeText}>{orderCode}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.customerSubtitle}>Khách hàng nhận đơn</Text>
          </View>

          {customerPhone ? (
            <TouchableOpacity
              style={styles.callButtonCircle}
              onPress={handleCallCustomer}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Gọi cho khách hàng"
            >
              <Phone color="#059669" size={18} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Address Information */}
        <View style={styles.addressRow}>
          <View style={[styles.iconCircle, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
            <MapPin color="#D92D20" size={17} />
          </View>
          <View style={styles.textColumn}>
            <Text style={styles.addressText} numberOfLines={2}>
              {address}
            </Text>
          </View>
        </View>

        {/* Prominent "ĐÃ ĐẾN NƠI" Button */}
        <TouchableOpacity
          style={styles.arrivedButton}
          onPress={handleArrived}
          disabled={isArriving}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Đã đến nơi"
        >
          {isArriving ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <>
              <CheckCircle2 color="#FFFFFF" size={18} style={{ marginRight: 8 }} />
              <Text style={styles.arrivedButtonText}>ĐÃ ĐẾN NƠI</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  map: {
    ...StyleSheet.absoluteFill,
  },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  topRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  floatingRoundButton: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.08,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  modeTogglePill: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.08,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  modeToggle3D: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#0F172A',
  },
  modeToggle2D: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modeToggleText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modeToggleText3D: {
    color: '#FFFFFF',
  },
  modeToggleText2D: {
    color: '#0F172A',
  },
  floatingCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: SIZES.padding_md || 16,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
      android: {
        elevation: 3,
      },
    }),
    zIndex: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  badgeLive: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeLive3D: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  pulsingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#059669',
    marginRight: 6,
  },
  pulsingDot3D: {
    backgroundColor: '#2563EB',
  },
  badgeLiveText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
    letterSpacing: 0.4,
  },
  badgeLiveText3D: {
    color: '#2563EB',
  },
  etaContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  etaText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
    fontVariant: ['tabular-nums'],
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  textColumn: {
    flex: 1,
  },
  nameAndCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  customerName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginRight: 8,
  },
  orderCodeBadge: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  orderCodeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    fontVariant: ['tabular-nums'],
  },
  customerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  callButtonCircle: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  addressText: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 18,
  },
  arrivedButton: {
    backgroundColor: '#059669',
    minHeight: 52,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  arrivedButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
