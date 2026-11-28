import React, { useRef, useEffect, useState, useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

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

export const OSMMapView: React.FC<OSMMapViewProps> = ({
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
}) => {
  const webViewRef = useRef<any>(null);
  const [isReady, setIsReady] = useState(false);
  const WebViewComponent = WebView as any;

  const initialLat = isValidCoord(latitude, longitude) ? Number(latitude) : DEFAULT_DEPOT_LAT;
  const initialLng = isValidCoord(latitude, longitude) ? Number(longitude) : DEFAULT_DEPOT_LNG;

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
        html, body { padding: 0; margin: 0; width: 100%; height: 100%; background: #F1F5F9; overflow: hidden; }
        #map { width: 100%; height: 100%; }
      </style>
    </head>
    <body>
      <div id="map"></div>
      <script>
        var map = L.map('map', { zoomControl: false }).setView([${initialLat}, ${initialLng}], ${zoom});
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

        // Recalculate container size after React Native WebView finishes layout
        setTimeout(function() { map.invalidateSize(); }, 300);
        setTimeout(function() { map.invalidateSize(); }, 800);
        window.addEventListener('resize', function() { map.invalidateSize(); });

        var driverMarker = null;
        var targetMarker = null;
        var stopsLayer = L.layerGroup().addTo(map);
        var routeLayer = null;
        var navLayer = null;

        function isFiniteCoord(lat, lng) {
          return typeof lat === 'number' && typeof lng === 'number' && isFinite(lat) && isFinite(lng) && lat !== 0 && lng !== 0;
        }

        function updateMap(data) {
          try {
            map.invalidateSize();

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
              var heading = data.driverCoords.heading || 0;
              var navActive = data.isNavigating;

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
                map.setView([dLat, dLng], 18);
              }
            }

            // Target Pin (e.g. Stop Detail)
            if (data.targetCoord && isFiniteCoord(Number(data.targetCoord.latitude), Number(data.targetCoord.longitude))) {
              var tLat = Number(data.targetCoord.latitude);
              var tLng = Number(data.targetCoord.longitude);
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
              if (!data.isNavigating) {
                map.setView([tLat, tLng], data.zoom || 15);
              }
            } else if (data.zoom) {
              map.setZoom(data.zoom);
            }
          } catch(e) {
            window.ReactNativeWebView.postMessage("Error: " + e.message);
          }
        }

        window.ReactNativeWebView.postMessage("READY");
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
      const script = `updateMap(${JSON.stringify(data)}); true;`;
      webViewRef.current.injectJavaScript(script);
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
          if (isReady && webViewRef.current) {
            webViewRef.current.injectJavaScript(
              'setTimeout(function(){ if (window.map) window.map.invalidateSize(); }, 300); true;',
            );
          }
        }}
        onMessage={(event: any) => {
          if (event.nativeEvent.data === 'READY') {
            setIsReady(true);
          }
        }}
      />
    </View>
  );
};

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
