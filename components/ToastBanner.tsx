import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Radii } from '@/constants/theme';
import { useApp, useToastState } from '@/context/AppContext';

export function ToastBanner() {
  const { palette } = useApp();
  const toast = useToastState();
  const insets = useSafeAreaInsets();

  if (!toast) return null;

  const iconName: keyof typeof Ionicons.glyphMap =
    toast.tone === 'success'
      ? 'checkmark-circle'
      : toast.tone === 'danger'
        ? 'alert-circle'
        : 'sparkles';

  const iconColor =
    toast.tone === 'success'
      ? palette.success
      : toast.tone === 'danger'
        ? palette.danger
        : palette.accent;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top + 8, 16),
        },
      ]}>
      <View
        style={[
          styles.pill,
          {
            backgroundColor: palette.surfaceElevated,
            borderColor: palette.border,
            shadowColor: palette.shadow,
          },
        ]}>
        <Ionicons name={iconName} size={17} color={iconColor} />
        <Text style={[styles.text, { color: palette.text }]} numberOfLines={2}>
          {toast.message}
        </Text>
        {toast.action ? (
          <Pressable
            onPress={toast.action.onPress}
            hitSlop={8}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: palette.accentSoft,
                opacity: pressed ? 0.72 : 1,
              },
            ]}>
            <Text style={[styles.actionText, { color: palette.accent }]}>
              {toast.action.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 380,
    ...Platform.select({
      ios: {
        shadowOpacity: 0.14,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
      },
      android: {
        elevation: 6,
      },
      default: {
        shadowOpacity: 0.12,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      },
    }),
  },
  text: {
    fontSize: 13.5,
    fontWeight: '500',
    flexShrink: 1,
  },
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    marginLeft: 2,
  },
  actionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
