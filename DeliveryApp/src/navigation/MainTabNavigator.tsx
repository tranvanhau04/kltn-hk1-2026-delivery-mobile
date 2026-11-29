import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Home, Truck, ClipboardList, User } from 'lucide-react-native';
import { TOKENS } from '../theme/tokens';
import { HomeScreen } from '../screens/tabs/HomeScreen';
import { FleetScreen } from '../screens/tabs/FleetScreen';
import { AccountScreen } from '../screens/tabs/AccountScreen';
import { TaskStackNavigator } from './TaskStackNavigator';

export type MainTabParamList = {
  Home: undefined;
  Fleet: undefined;
  Tasks: undefined;
  Account: { openEarningsModal?: boolean } | undefined;
};

const Tab = createBottomTabNavigator<MainTabParamList>();

const renderTabBarIcon = (routeName: keyof MainTabParamList, color: string, size: number) => {
  if (routeName === 'Home') return <Home color={color} size={size} />;
  if (routeName === 'Fleet') return <Truck color={color} size={size} />;
  if (routeName === 'Tasks') return <ClipboardList color={color} size={size} />;
  if (routeName === 'Account') return <User color={color} size={size} />;
  return null;
};

export const MainTabNavigator = () => {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: TOKENS.colors.brand,
        tabBarInactiveTintColor: TOKENS.colors.tabInactive,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.1,
        },
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#E2E8F0',
          elevation: 0,
          shadowOpacity: 0,
          paddingBottom: 6,
          paddingTop: 6,
          height: 60,
        },
        tabBarIcon: ({ color, size }) => renderTabBarIcon(route.name, color, size),
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ tabBarLabel: 'Trang chủ' }} />
      <Tab.Screen name="Fleet" component={FleetScreen} options={{ tabBarLabel: 'Đội xe' }} />
      <Tab.Screen name="Tasks" component={TaskStackNavigator} options={{ tabBarLabel: 'Nhiệm vụ' }} />
      <Tab.Screen name="Account" component={AccountScreen} options={{ tabBarLabel: 'Tài khoản' }} />
    </Tab.Navigator>
  );
};

