import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

export type OSMViewMode = '2D' | '3D';

export interface OSMMapViewRef {
  recenterTo: (lat: number, lng: number, zoom?: number) => void;
  fitRouteBounds: () => void;
  setViewMode: (mode: OSMViewMode) => void;
}

export interface OSMMapViewProps {
  latitude?: number; // Initial fallback lat
  longitude?: number; // Initial fallback lng
  zoom?: number;
  style?: any;
  driverCoords?: { latitude: number; longitude: number; heading?: number | null } | null;
  stops?: Array<{ id: string; lat: number; lng: number; stopNumber: number; status: string }>;
  routePolyline?: Array<[number, number]>;
  navPolyline?: Array<[number, number]>;
  targetCoord?: { latitude: number; longitude: number };
  isNavigating?: boolean;
  initialViewMode?: OSMViewMode;
  onUserPan?: () => void;
}

const DEFAULT_DEPOT_LAT = 10.822205;
const DEFAULT_DEPOT_LNG = 106.687498;

function isValidCoord(lat: unknown, lng: unknown): boolean {
  const nLat = Number(lat);
  const nLng = Number(lng);
  return (
    Number.isFinite(nLat) &&
    Number.isFinite(nLng) &&
    nLat !== 0 &&
    nLng !== 0 &&
    Math.abs(nLat) <= 90 &&
    Math.abs(nLng) <= 180
  );
}

export const OSMMapView = forwardRef<OSMMapViewRef, OSMMapViewProps>(
  (
    {
      latitude = DEFAULT_DEPOT_LAT,
      longitude = DEFAULT_DEPOT_LNG,
      zoom = 15,
      style,
      driverCoords,
      stops,
      routePolyline,
      navPolyline,
      targetCoord,
      isNavigating,
      initialViewMode = '2D',
      onUserPan,
    },
    ref,
  ) => {
    const webViewRef = useRef<any>(null);
    const [isReady, setIsReady] = useState(false);
    const isReadyRef = useRef(false);
    const pendingScriptsRef = useRef<string[]>([]);
    const onUserPanRef = useRef(onUserPan);
    const WebViewComponent = WebView as any;

    useEffect(() => {
      onUserPanRef.current = onUserPan;
    }, [onUserPan]);

    const initialLat = isValidCoord(latitude, longitude) ? Number(latitude) : DEFAULT_DEPOT_LAT;
    const initialLng = isValidCoord(latitude, longitude) ? Number(longitude) : DEFAULT_DEPOT_LNG;
    const initialMode: OSMViewMode = initialViewMode === '3D' ? '3D' : '2D';

    const injectScript = useCallback((script: string) => {
      const wrapped = `${script}; true;`;
      if (isReadyRef.current && webViewRef.current) {
        webViewRef.current.injectJavaScript(wrapped);
      } else {
        pendingScriptsRef.current.push(wrapped);
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        recenterTo: (lat: number, lng: number, zoomLevel: number = 18) => {
          const safeLat = Number(lat);
          const safeLng = Number(lng);
          const safeZoom = Number.isFinite(zoomLevel) ? zoomLevel : 18;
          injectScript(
            `if (window.recenterTo) window.recenterTo(${JSON.stringify(safeLat)}, ${JSON.stringify(safeLng)}, ${JSON.stringify(safeZoom)});`,
          );
        },
        fitRouteBounds: () => {
          injectScript('if (window.fitRouteBounds) window.fitRouteBounds();');
        },
        setViewMode: (mode: OSMViewMode) => {
          const safeMode: OSMViewMode = mode === '3D' ? '3D' : '2D';
          injectScript(
            `if (window.setViewMode) window.setViewMode(${JSON.stringify(safeMode)});`,
          );
        },
      }),
      [injectScript],
    );

    // Generate HTML shell once per mount to avoid WebView reload flicker
    const mapHtml = useMemo(
      () => `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
      <style>
        html, body {
          padding: 0;
          margin: 0;
          width: 100%;
          height: 100%;
          background: #F1F5F9;
          overflow: hidden;
        }
        #map-viewport {
          position: relative;
          width: 100%;
          height: 100%;
          overflow: hidden;
          background: #F1F5F9;
        }
        #map {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          transform-origin: 50% 50%;
          transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
          will-change: transform;
        }
        #map.mode-3d {
          width: 150vmax;
          height: 150vmax;
          top: 50%;
          left: 50%;
          margin-left: -75vmax;
          margin-top: -75vmax;
        }
      </style>
    </head>
    <body>
      <div id="map-viewport">
        <div id="map"></div>
      </div>
      <script>
        var mapEl = document.getElementById('map');
        var map = L.map('map', { zoomControl: false }).setView([${initialLat}, ${initialLng}], ${zoom});
        window.map = map;

        var googleTiles = L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
          subdomains: ['0', '1', '2', '3'],
          maxZoom: 20,
          attribution: '&copy; Google Maps'
        });
        var tileErrorCount = 0;
        var esriFallbackAdded = false;
        googleTiles.on('tileerror', function() {
          tileErrorCount += 1;
          if (!esriFallbackAdded && tileErrorCount >= 4) {
            esriFallbackAdded = true;
            map.removeLayer(googleTiles);
            L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
              maxZoom: 19,
              attribution: '&copy; Esri'
            }).addTo(map);
          }
        });
        googleTiles.addTo(map);

        var driverMarker = null;
        var targetMarker = null;
        var stopsLayer = L.layerGroup().addTo(map);
        var routeLayer = null;
        var navLayer = null;

        var currentViewMode = '${initialMode}';
        var followDriver = ${isNavigating ? 'true' : 'false'};
        var hasCenteredDriver = false;
        var userDragged = false;
        var lastDriverLat = ${isValidCoord(driverCoords?.latitude, driverCoords?.longitude) ? Number(driverCoords?.latitude) : 'null'};
        var lastDriverLng = ${isValidCoord(driverCoords?.latitude, driverCoords?.longitude) ? Number(driverCoords?.longitude) : 'null'};
        var lastTargetLat = ${isValidCoord(targetCoord?.latitude, targetCoord?.longitude) ? Number(targetCoord?.latitude) : 'null'};
        var lastTargetLng = ${isValidCoord(targetCoord?.latitude, targetCoord?.longitude) ? Number(targetCoord?.longitude) : 'null'};
        var lastRawHeading = 0;
        var cumulativeHeading = 0;

        function isFiniteCoord(lat, lng) {
          return typeof lat === 'number' && typeof lng === 'number' && isFinite(lat) && isFinite(lng) && lat !== 0 && lng !== 0;
        }

        function updateCumulativeHeading(newHeading) {
          if (typeof newHeading !== 'number' || !isFinite(newHeading)) return;
          var normalized = ((newHeading % 360) + 360) % 360;
          var delta = ((normalized - lastRawHeading + 540) % 360) - 180;
          cumulativeHeading += delta;
          lastRawHeading = normalized;
        }

        function apply3DTransform(immediate) {
          if (currentViewMode === '3D') {
            if (immediate) {
              mapEl.style.transition = 'none';
            }
            mapEl.style.transform =
              'perspective(900px) rotateX(28deg) scale(1.18) rotateZ(' + (-cumulativeHeading) + 'deg)';
            if (immediate) {
              void mapEl.offsetWidth;
              mapEl.style.transition = 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)';
            }
          } else {
            mapEl.style.transform = 'none';
          }
        }

        if (currentViewMode === '3D') {
          mapEl.classList.add('mode-3d');
          apply3DTransform(true);
          map.invalidateSize({ animate: false });
        }

        // Recalculate container size after React Native WebView finishes layout
        setTimeout(function() { map.invalidateSize({ animate: false }); }, 300);
        setTimeout(function() { map.invalidateSize({ animate: false }); }, 800);
        window.addEventListener('resize', function() { map.invalidateSize({ animate: false }); });

        map.on('dragstart', function() {
          followDriver = false;
          userDragged = true;
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage('USER_PAN');
          }
        });

        window.recenterTo = function(lat, lng, zoom) {
          try {
            var nLat = Number(lat);
            var nLng = Number(lng);
            var nZoom = (typeof zoom === 'number' && isFinite(zoom)) ? zoom : 18;
            if (!isFiniteCoord(nLat, nLng)) {
              if (lastDriverLat !== null && lastDriverLng !== null && isFiniteCoord(lastDriverLat, lastDriverLng)) {
                nLat = lastDriverLat;
                nLng = lastDriverLng;
              } else {
                return;
              }
            }
            lastDriverLat = nLat;
            lastDriverLng = nLng;
            followDriver = true;
            userDragged = false;
            hasCenteredDriver = true;
            map.invalidateSize({ animate: false });
            map.flyTo([nLat, nLng], nZoom, { animate: true, duration: 0.6 });
          } catch (e) {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage('Error: ' + e.message);
            }
          }
        };

        window.fitRouteBounds = function() {
          try {
            map.invalidateSize({ animate: false });
            var bounds = null;
            if (navLayer && navLayer.getBounds && navLayer.getBounds().isValid()) {
              bounds = L.latLngBounds(navLayer.getBounds());
            }
            if (routeLayer && routeLayer.getBounds && routeLayer.getBounds().isValid()) {
              if (bounds) bounds.extend(routeLayer.getBounds());
              else bounds = L.latLngBounds(routeLayer.getBounds());
            }
            if (lastDriverLat !== null && lastDriverLng !== null && isFiniteCoord(lastDriverLat, lastDriverLng)) {
              if (bounds) bounds.extend([lastDriverLat, lastDriverLng]);
              else bounds = L.latLngBounds([[lastDriverLat, lastDriverLng]]);
            }
            if (lastTargetLat !== null && lastTargetLng !== null && isFiniteCoord(lastTargetLat, lastTargetLng)) {
              if (bounds) bounds.extend([lastTargetLat, lastTargetLng]);
              else bounds = L.latLngBounds([[lastTargetLat, lastTargetLng]]);
            }

            if (bounds && bounds.isValid()) {
              followDriver = false;
              var ne = bounds.getNorthEast();
              var sw = bounds.getSouthWest();
              if (ne.lat === sw.lat && ne.lng === sw.lng) {
                map.flyTo(bounds.getCenter(), 16, { animate: true, duration: 0.6 });
              } else {
                var mapHeight = map.getSize().y || 0;
                var fitOptions = mapHeight > 500
                  ? { paddingTopLeft: [50, 85], paddingBottomRight: [50, 230], animate: true, duration: 0.6 }
                  : { padding: [50, 50], animate: true, duration: 0.6 };
                map.fitBounds(bounds, fitOptions);
              }
            }
          } catch (e) {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage('Error: ' + e.message);
            }
          }
        };

        window.setViewMode = function(mode) {
          try {
            var nextMode = mode === '3D' ? '3D' : '2D';
            currentViewMode = nextMode;

            if (nextMode === '2D') {
              followDriver = false;
              mapEl.classList.remove('mode-3d');
              mapEl.style.transform = 'none';
              map.invalidateSize({ animate: false });
              window.fitRouteBounds();
            } else {
              followDriver = true;
              userDragged = false;
              var was3D = mapEl.classList.contains('mode-3d');
              if (!was3D) {
                mapEl.classList.add('mode-3d');
                map.invalidateSize({ animate: false });
                mapEl.style.transition = 'none';
                mapEl.style.transform = 'perspective(900px) rotateX(0deg) scale(1) rotateZ(0deg)';
                void mapEl.offsetWidth;
                mapEl.style.transition = 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)';
              }
              apply3DTransform(false);

              var targetLat = isFiniteCoord(lastDriverLat, lastDriverLng)
                ? lastDriverLat
                : (isFiniteCoord(lastTargetLat, lastTargetLng) ? lastTargetLat : null);
              var targetLng = isFiniteCoord(lastDriverLat, lastDriverLng)
                ? lastDriverLng
                : (isFiniteCoord(lastTargetLat, lastTargetLng) ? lastTargetLng : null);

              if (targetLat !== null && targetLng !== null) {
                hasCenteredDriver = true;
                map.flyTo([targetLat, targetLng], 18, { animate: true, duration: 0.6 });
              } else {
                map.setZoom(18, { animate: true });
              }
            }
          } catch (e) {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage('Error: ' + e.message);
            }
          }
        };

        window.updateMap = function(data) {
          try {
            var curSize = map.getSize();
            if (curSize.x !== mapEl.clientWidth || curSize.y !== mapEl.clientHeight) {
              map.invalidateSize({ animate: false });
            }

            // Update Stops
            if (data.stops) {
              stopsLayer.clearLayers();
              data.stops.forEach(function(stop) {
                var sLat = Number(stop.lat);
                var sLng = Number(stop.lng);
                if (!isFiniteCoord(sLat, sLng)) return;

                var color = stop.status === 'COMPLETED' ? '#059669' : (stop.status === 'PENDING' ? '#D97706' : '#64748B');
                if (stop.status === 'ARRIVED') color = '#2563EB';
                if (stop.status === 'FAILED') color = '#DC2626';

                var iconHtml = '<div style="background:' + color + ';color:white;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-family:sans-serif;font-weight:bold;border:2px solid white;box-shadow:0 1px 3px rgba(0,0,0,0.3);">' + stop.stopNumber + '</div>';

                var icon = L.divIcon({ html: iconHtml, className: '', iconSize: [24, 24], iconAnchor: [12, 12] });
                L.marker([sLat, sLng], { icon: icon }).addTo(stopsLayer);
              });
            }

            // Update Route Polyline (Background)
            if (data.routePolyline && data.routePolyline.length > 0) {
              if (routeLayer) map.removeLayer(routeLayer);
              routeLayer = L.polyline(data.routePolyline, { color: '#94A3B8', weight: 4, dashArray: '8, 8' }).addTo(map);
            } else if (routeLayer) {
              map.removeLayer(routeLayer);
              routeLayer = null;
            }

            // Update Nav Polyline (Active)
            if (data.navPolyline && data.navPolyline.length > 0) {
              if (navLayer) map.removeLayer(navLayer);
              navLayer = L.polyline(data.navPolyline, { color: '#2563EB', weight: 6 }).addTo(map);
            } else if (navLayer) {
              map.removeLayer(navLayer);
              navLayer = null;
            }

            // Update Driver Location & Center Map
            if (data.driverCoords && isFiniteCoord(Number(data.driverCoords.latitude), Number(data.driverCoords.longitude))) {
              var dLat = Number(data.driverCoords.latitude);
              var dLng = Number(data.driverCoords.longitude);
              var heading = Number(data.driverCoords.heading) || 0;
              var navActive = Boolean(data.isNavigating);

              lastDriverLat = dLat;
              lastDriverLng = dLng;
              updateCumulativeHeading(heading);

              var dIconHtml = '';
              if (navActive) {
                dIconHtml = '<div style="transform: rotate(' + heading + 'deg); width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;"><svg viewBox="0 0 24 24" width="24" height="24"><polygon points="12 2 19 21 12 17 5 21" fill="#2563EB" stroke="#FFFFFF" stroke-width="2"/></svg></div>';
              } else {
                dIconHtml = '<div style="background:#D92D20;width:18px;height:18px;border-radius:50%;border:3px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.4);"></div>';
              }

              var iconSize = navActive ? [24, 24] : [18, 18];
              var iconAnchor = navActive ? [12, 12] : [9, 9];
              var dIcon = L.divIcon({ html: dIconHtml, className: '', iconSize: iconSize, iconAnchor: iconAnchor });

              if (!driverMarker) {
                driverMarker = L.marker([dLat, dLng], { icon: dIcon }).addTo(map);
              } else {
                driverMarker.setLatLng([dLat, dLng]);
                driverMarker.setIcon(dIcon);
              }

              if (navActive) {
                if (followDriver) {
                  if (!hasCenteredDriver) {
                    hasCenteredDriver = true;
                    map.setView([dLat, dLng], 18);
                  } else {
                    map.panTo([dLat, dLng], { animate: true, duration: 0.5 });
                  }
                }
                if (currentViewMode === '3D') {
                  apply3DTransform(false);
                }
              }
            }

            // Target Pin (e.g. Stop Detail)
            if (data.targetCoord && isFiniteCoord(Number(data.targetCoord.latitude), Number(data.targetCoord.longitude))) {
              var tLat = Number(data.targetCoord.latitude);
              var tLng = Number(data.targetCoord.longitude);
              lastTargetLat = tLat;
              lastTargetLng = tLng;
              var tIcon = L.divIcon({
                className: 'custom-destination-pin',
                html: '<div style="background-color: #D92D20; width: 24px; height: 24px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 6px rgba(15,23,42,0.35);"></div>',
                iconSize: [24, 24],
                iconAnchor: [12, 12]
              });
              if (!targetMarker) {
                targetMarker = L.marker([tLat, tLng], { icon: tIcon }).addTo(map);
              } else {
                targetMarker.setLatLng([tLat, tLng]);
                targetMarker.setIcon(tIcon);
              }
              if (!data.isNavigating && !userDragged) {
                map.setView([tLat, tLng], data.zoom || 15);
              }
            } else if (!data.isNavigating && !userDragged && data.zoom) {
              map.setZoom(data.zoom);
            }
          } catch(e) {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage('Error: ' + e.message);
            }
          }
        };

        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage('READY');
        }
      </script>
    </body>
    </html>
  `,
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    );

    useEffect(() => {
      if (isReady && webViewRef.current) {
        const data = {
          driverCoords,
          stops,
          routePolyline,
          navPolyline,
          targetCoord,
          zoom,
          isNavigating,
        };
        const script = `if (window.updateMap) window.updateMap(${JSON.stringify(data)}); true;`;
        webViewRef.current.injectJavaScript(script);

        if (pendingScriptsRef.current.length > 0) {
          const queued = pendingScriptsRef.current.splice(0, pendingScriptsRef.current.length);
          queued.forEach((queuedScript) => {
            webViewRef.current?.injectJavaScript(queuedScript);
          });
        }
      }
    }, [driverCoords, stops, routePolyline, navPolyline, targetCoord, zoom, isReady, isNavigating]);

    return (
      <View style={[styles.container, style]}>
        <WebViewComponent
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: mapHtml, baseUrl: 'https://smartexpress.local' }}
          style={styles.webview}
          scrollEnabled={false}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          mixedContentMode="always"
          onLayout={() => {
            if (isReadyRef.current && webViewRef.current) {
              webViewRef.current.injectJavaScript(
                'setTimeout(function(){ if (window.map) window.map.invalidateSize({ animate: false }); }, 300); true;',
              );
            }
          }}
          onMessage={(event: any) => {
            const msg = event?.nativeEvent?.data;
            if (msg === 'READY') {
              isReadyRef.current = true;
              setIsReady(true);
            } else if (msg === 'USER_PAN') {
              onUserPanRef.current?.();
            }
          }}
        />
      </View>
    );
  },
);

OSMMapView.displayName = 'OSMMapView';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
