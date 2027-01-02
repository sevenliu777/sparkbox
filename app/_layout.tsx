import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { QuickComposerModal } from '@/components/QuickComposerModal';
import { ReminderPickerModal } from '@/components/ReminderPickerModal';
import { ToastBanner } from '@/components/ToastBanner';
import { AppProvider, useApp } from '@/context/AppContext';
import {
  NOTIFICATION_ACTION_COMPLETE,
  NOTIFICATION_ACTION_SNOOZE_15M,
} from '@/services/notifications';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync().catch(() => {});

function AppShell() {
  const {
    isReady,
    resolvedTheme,
    palette,
    t,
    completeReminder,
    snoozeNoteReminder,
    showToast,
  } = useApp();

  const handledResponseKeysRef = useRef<Set<string>>(new Set());
  const actionHandlersRef = useRef({
    completeReminder,
    snoozeNoteReminder,
    showToast,
    t,
  });
  actionHandlersRef.current = {
    completeReminder,
    snoozeNoteReminder,
    showToast,
    t,
  };

  useEffect(() => {
    if (isReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isReady]);

  // Handle notification taps & iOS long-press quick actions ("标记完成" / "推迟 15 分钟")
  // Registered once after ready; reads latest handlers from ref to avoid listener churn.
  useEffect(() => {
    if (Platform.OS === 'web' || !isReady) return;

    const handleNotificationResponse = async (
      response: Notifications.NotificationResponse | null
    ) => {
      if (!response) return;

      const reqId = response.notification.request.identifier;
      const notifDate = response.notification.date ?? 0;
      const actionId = response.actionIdentifier;
      const dedupeKey = `${reqId}:${notifDate}:${actionId}`;
      if (handledResponseKeysRef.current.has(dedupeKey)) return;
      handledResponseKeysRef.current.add(dedupeKey);

      const rawNoteId = response.notification.request.content.data?.noteId;
      const noteId = typeof rawNoteId === 'string' && rawNoteId.length > 0 ? rawNoteId : null;
      const handlers = actionHandlersRef.current;

      try {
        Notifications.clearLastNotificationResponse();
      } catch {
        // Ignore on platforms where clearLastNotificationResponse is unavailable
      }

      if (actionId === NOTIFICATION_ACTION_COMPLETE) {
        if (noteId) {
          await handlers.completeReminder(noteId);
        } else {
          handlers.showToast(
            handlers.t('测试提醒：已触发「标记完成」快捷操作', 'Test notification: "Mark Complete" triggered'),
            'success'
          );
        }
        return;
      }

      if (actionId === NOTIFICATION_ACTION_SNOOZE_15M) {
        if (noteId) {
          await handlers.snoozeNoteReminder(noteId, 15);
        } else {
          handlers.showToast(
            handlers.t('测试提醒：已触发「推迟 15 分钟」快捷操作', 'Test notification: "Snooze 15m" triggered'),
            'success'
          );
        }
        return;
      }

      // Default notification tap -> open the note directly
      if (actionId === Notifications.DEFAULT_ACTION_IDENTIFIER && noteId) {
        router.push({ pathname: '/note/[id]', params: { id: noteId } });
      }
    };

    try {
      const lastRes = Notifications.getLastNotificationResponse();
      if (lastRes) {
        handleNotificationResponse(lastRes).catch(() => {});
      }
    } catch {
      Notifications.getLastNotificationResponseAsync()
        .then((res) => handleNotificationResponse(res))
        .catch(() => {});
    }

    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      handleNotificationResponse(res).catch(() => {});
    });
    return () => sub.remove();
  }, [isReady]);

  const navTheme =
    resolvedTheme === 'dark'
      ? {
          ...DarkTheme,
          colors: {
            ...DarkTheme.colors,
            background: palette.background,
            card: palette.surface,
            text: palette.text,
            border: palette.borderSubtle,
            primary: palette.accent,
          },
        }
      : {
          ...DefaultTheme,
          colors: {
            ...DefaultTheme.colors,
            background: palette.background,
            card: palette.surface,
            text: palette.text,
            border: palette.borderSubtle,
            primary: palette.accent,
          },
        };

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={resolvedTheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: palette.background },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="quick-capture" options={{ headerShown: false, animation: 'none' }} />
        <Stack.Screen name="note/[id]" options={{ title: t('灵感详情', 'Note Details') }} />
        <Stack.Screen name="search" options={{ headerShown: false }} />
        <Stack.Screen name="tags" options={{ title: t('标签管理', 'Manage Tags') }} />
        <Stack.Screen name="trash" options={{ title: t('回收站', 'Trash') }} />
        <Stack.Screen name="sync" options={{ title: t('Supabase 云端同步', 'Supabase Cloud Sync') }} />
        <Stack.Screen name="settings" options={{ title: t('设置', 'Settings') }} />
      </Stack>

      <QuickComposerModal />
      <ReminderPickerModal />
      <ToastBanner />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppProvider>
          <AppShell />
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
