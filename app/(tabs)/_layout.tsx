import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '@/context/AppContext';

export default function TabLayout() {
  const { palette, pendingBadgeCount, t } = useApp();
  const insets = useSafeAreaInsets();

  // Sit comfortably low right above the iOS home indicator without excessive blank padding
  const bottomPad = Platform.OS === 'ios' ? Math.max(insets.bottom - 18, 6) : 6;
  const barHeight = 46 + bottomPad;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.tabBarBg,
          borderTopColor: palette.borderSubtle,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: barHeight,
          paddingTop: 4,
          paddingBottom: bottomPad,
        },
        tabBarItemStyle: {
          paddingVertical: 0,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: -2,
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: t('收集箱', 'Inbox'),
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'file-tray-full' : 'file-tray-full-outline'}
              size={22}
              color={focused ? palette.accent : palette.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="reminders"
        options={{
          title: t('提醒', 'Reminders'),
          tabBarBadge: pendingBadgeCount > 0 ? pendingBadgeCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: palette.danger,
            color: '#FFFFFF',
            fontSize: 11,
            fontWeight: '700',
          },
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'notifications' : 'notifications-outline'}
              size={22}
              color={focused ? palette.accent : palette.textMuted}
            />
          ),
        }}
      />
    </Tabs>
  );
}
