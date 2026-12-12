/**
 * AuthContext — Manages authentication state, secure token storage,
 * and driver profile for the mobile app.
 *
 * Flow:
 *   App opens → checkStoredToken() → isAuthenticated?
 *     Yes → fetch driver profile → HomeScreen
 *     No  → LoginScreen
 *
 * Token storage uses expo-secure-store (encrypted on device).
 */
import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import * as SecureStore from 'expo-secure-store';
import { loginApi, fetchDriverProfile, updateShiftStatusApi, openShiftApi, ApiLoginResponse } from '../lib/api';

// ─── Storage Keys ─────────────────────────────────────────────────────────────
const STORE_KEY_ACCESS = 'auth_access_token';
const STORE_KEY_REFRESH = 'auth_refresh_token';
const STORE_KEY_USER = 'auth_user';

// ─── Types ────────────────────────────────────────────────────────────────────
export type AuthUser = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  status: string;
};

export type DriverProfile = {
  userId: string;
  licensePlate: string;
  vehicleType: string;
  maxWeightKg: number;
  maxVolumeM3: number;
  currentShiftStatus: 'OFFLINE' | 'ONLINE_READY' | 'BUSY' | 'ON_DUTY';
};

type AuthContextType = {
  // Auth state
  isAuthenticated: boolean;
  isLoading: boolean;
  user: AuthUser | null;
  accessToken: string | null;
  token: string | null; // Alias for accessToken

  // Driver profile
  driverProfile: DriverProfile | null;
  isLoadingDriver: boolean;

  // Actions
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshDriverProfile: () => Promise<void>;
  toggleShiftStatus: (coords?: { latitude?: number; longitude?: number }) => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [driverProfile, setDriverProfile] = useState<DriverProfile | null>(null);
  const [isLoadingDriver, setIsLoadingDriver] = useState(false);

  const isAuthenticated = !!accessToken && !!user;

  // ─── Helpers ─────────────────────────────────────────────────────────────────
  const clearStorage = useCallback(async () => {
    await SecureStore.deleteItemAsync(STORE_KEY_ACCESS);
    await SecureStore.deleteItemAsync(STORE_KEY_REFRESH);
    await SecureStore.deleteItemAsync(STORE_KEY_USER);
  }, []);

  // ─── Load driver profile from backend ────────────────────────────────────────
  const loadDriverProfile = useCallback(async (userId: string, token: string) => {
    setIsLoadingDriver(true);
    try {
      const profile = await fetchDriverProfile(userId, token);
      setDriverProfile({
        userId: profile.userId,
        licensePlate: profile.licensePlate,
        vehicleType: profile.vehicleType,
        maxWeightKg: profile.maxWeightKg,
        maxVolumeM3: profile.maxVolumeM3,
        currentShiftStatus: profile.currentShiftStatus as DriverProfile['currentShiftStatus'],
      });
    } catch (err: any) {
      console.warn('[AuthContext] Failed to load driver profile:', err);
      if (err?.status === 401 || err?.message?.includes('401') || err?.message?.includes('Unauthorized')) {
        await clearStorage();
        setAccessToken(null);
        setUser(null);
        setDriverProfile(null);
      }
    } finally {
      setIsLoadingDriver(false);
    }
  }, [clearStorage]);

  // ─── Boot: check stored token ────────────────────────────────────────────────
  const checkStoredToken = useCallback(async () => {
    try {
      const storedToken = await SecureStore.getItemAsync(STORE_KEY_ACCESS);
      const storedUser = await SecureStore.getItemAsync(STORE_KEY_USER);

      if (storedToken && storedUser) {
        const parsedUser: AuthUser = JSON.parse(storedUser);
        setAccessToken(storedToken);
        setUser(parsedUser);

        // If this user is a driver, fetch their driver profile
        if (parsedUser.role !== 'DRIVER') {
          await clearStorage();
          setAccessToken(null);
          setUser(null);
          setDriverProfile(null);
          return;
        }
        await loadDriverProfile(parsedUser.id, storedToken);
      }
    } catch (err) {
      // Token corrupt or expired — force re-login
      console.warn('[AuthContext] Failed to restore session:', err);
      await clearStorage();
    } finally {
      setIsLoading(false);
    }
  }, [loadDriverProfile, clearStorage]);

  useEffect(() => {
    checkStoredToken();
  }, [checkStoredToken]);

  // ─── Login ───────────────────────────────────────────────────────────────────
  const login = useCallback(async (email: string, password: string) => {
    const response: ApiLoginResponse = await loginApi(email, password);

    if (response.user?.role !== 'DRIVER') {
      await clearStorage();
      setAccessToken(null);
      setUser(null);
      setDriverProfile(null);
      throw new Error('Ứng dụng này chỉ dành cho tài xế');
    }

    // Save tokens + user to SecureStore
    await SecureStore.setItemAsync(STORE_KEY_ACCESS, response.accessToken);
    await SecureStore.setItemAsync(STORE_KEY_REFRESH, response.refreshToken);
    await SecureStore.setItemAsync(STORE_KEY_USER, JSON.stringify(response.user));

    setAccessToken(response.accessToken);
    setUser(response.user);

    // Fetch driver profile (vehicle info, shift status)
    await loadDriverProfile(response.user.id, response.accessToken);
  }, [loadDriverProfile, clearStorage]);

  // ─── Logout ──────────────────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    await clearStorage();
    setAccessToken(null);
    setUser(null);
    setDriverProfile(null);
  }, [clearStorage]);

  // ─── Refresh driver profile ──────────────────────────────────────────────────
  const refreshDriverProfile = useCallback(async () => {
    if (user && accessToken) {
      await loadDriverProfile(user.id, accessToken);
    }
  }, [user, accessToken, loadDriverProfile]);

  // ─── Toggle Shift Status (OFFLINE ↔ ONLINE_READY) ───────────────────────────
  const toggleShiftStatus = useCallback(async (coords?: { latitude?: number; longitude?: number }) => {
    if (!user || !accessToken || !driverProfile) return;

    const currentStatus = driverProfile.currentShiftStatus;
    if (currentStatus === 'BUSY' || currentStatus === 'ON_DUTY') {
      throw new Error('Bạn đang trong ca giao hàng, không thể thay đổi trạng thái ca.');
    }

    const newStatus = currentStatus === 'ONLINE_READY' ? 'OFFLINE' : 'ONLINE_READY';

    try {
      if (newStatus === 'ONLINE_READY') {
        // Mở ca làm việc thực tế trong CSDL (Task KLTN-130)
        await openShiftApi(
          {
            latitude: coords?.latitude,
            longitude: coords?.longitude,
          },
          accessToken,
        );
      } else {
        await updateShiftStatusApi(user.id, newStatus, accessToken);
      }
      setDriverProfile(prev => prev ? { ...prev, currentShiftStatus: newStatus } : null);
    } catch (err) {
      console.error('[AuthContext] toggleShiftStatus failed, state unchanged:', err);
      throw err; // Re-throw so UI can show error Alert/Toast
    }
  }, [user, accessToken, driverProfile]);

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isLoading,
        user,
        accessToken,
        token: accessToken,
        driverProfile,
        isLoadingDriver,
        login,
        logout,
        refreshDriverProfile,
        toggleShiftStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
