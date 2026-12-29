import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { getDatePickerLocaleForLanguage } from '@/i18n';
import { formatFullDateTime, pad2 } from '@/utils/date';
import { triggerSelectionHaptic } from '@/utils/haptics';

interface CustomDateTimeModalProps {
  visible: boolean;
  initialDate: Date | null;
  onCancel: () => void;
  onConfirm: (date: Date) => void;
}

export function CustomDateTimeModal({
  visible,
  initialDate,
  onCancel,
  onConfirm,
}: CustomDateTimeModalProps) {
  const { palette, resolvedTheme, resolvedLanguage, t } = useApp();
  const insets = useSafeAreaInsets();

  const [pickedDate, setPickedDate] = useState<Date>(() => new Date(Date.now() + 30 * 60 * 1000));
  const [androidMode, setAndroidMode] = useState<'date' | 'time' | null>(null);

  useEffect(() => {
    if (!visible) return;
    setAndroidMode(null);
    if (initialDate && initialDate.getTime() > Date.now()) {
      setPickedDate(new Date(initialDate));
    } else {
      const next = new Date(Date.now() + 30 * 60 * 1000);
      next.setSeconds(0, 0);
      setPickedDate(next);
    }
  }, [visible, initialDate]);

  const handleNativeChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setAndroidMode(null);
      if (event.type !== 'set' || !selected) return;
      if (androidMode === 'date') {
        const merged = new Date(pickedDate);
        merged.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
        setPickedDate(merged);
      } else if (androidMode === 'time') {
        const merged = new Date(pickedDate);
        merged.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
        setPickedDate(merged);
      }
      return;
    }

    if (selected) {
      setPickedDate(selected);
    }
  };

  const adjustWebDate = (patch: { days?: number; hours?: number; minutes?: number }) => {
    triggerSelectionHaptic();
    const next = new Date(pickedDate);
    if (patch.days) next.setDate(next.getDate() + patch.days);
    if (patch.hours) next.setHours(next.getHours() + patch.hours);
    if (patch.minutes) next.setMinutes(next.getMinutes() + patch.minutes);
    next.setSeconds(0, 0);
    setPickedDate(next);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.root}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: palette.overlay }]}
          onPress={onCancel}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.border,
              paddingBottom: Math.max(insets.bottom + 12, 22),
            },
          ]}>
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: palette.border }]} />
          </View>

          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: palette.text }]}>
              {t('自定义提醒时间', 'Custom Reminder Time')}
            </Text>
            <Pressable onPress={onCancel} hitSlop={10}>
              <Ionicons name="close-circle" size={23} color={palette.textMuted} />
            </Pressable>
          </View>

          {Platform.OS === 'ios' ? (
            <DateTimePicker
              value={pickedDate}
              mode="datetime"
              display="spinner"
              locale={getDatePickerLocaleForLanguage(resolvedLanguage)}
              minimumDate={new Date()}
              themeVariant={resolvedTheme}
              onChange={handleNativeChange}
              style={styles.iosSpinner}
            />
          ) : Platform.OS === 'android' ? (
            <View style={styles.androidRow}>
              <Pressable
                onPress={() => setAndroidMode('date')}
                style={[styles.androidBtn, { backgroundColor: palette.surfaceSubtle }]}>
                <Ionicons name="calendar-outline" size={16} color={palette.accent} />
                <Text style={[styles.androidBtnText, { color: palette.text }]}>
                  {pickedDate.getFullYear()}/{pad2(pickedDate.getMonth() + 1)}/
                  {pad2(pickedDate.getDate())}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setAndroidMode('time')}
                style={[styles.androidBtn, { backgroundColor: palette.surfaceSubtle }]}>
                <Ionicons name="time-outline" size={16} color={palette.accent} />
                <Text style={[styles.androidBtnText, { color: palette.text }]}>
                  {pad2(pickedDate.getHours())}:{pad2(pickedDate.getMinutes())}
                </Text>
              </Pressable>
              {androidMode ? (
                <DateTimePicker
                  value={pickedDate}
                  mode={androidMode}
                  is24Hour
                  minimumDate={new Date()}
                  onChange={handleNativeChange}
                />
              ) : null}
            </View>
          ) : (
            <View style={styles.webBox}>
              <Text style={[styles.webPreview, { color: palette.text }]}>
                {formatFullDateTime(pickedDate.toISOString(), resolvedLanguage)}
              </Text>
              <View style={styles.webRow}>
                <StepControl
                  label={t('日期', 'Day')}
                  onMinus={() => adjustWebDate({ days: -1 })}
                  onPlus={() => adjustWebDate({ days: 1 })}
                />
                <StepControl
                  label={t('小时', 'Hour')}
                  onMinus={() => adjustWebDate({ hours: -1 })}
                  onPlus={() => adjustWebDate({ hours: 1 })}
                />
                <StepControl
                  label={t('15分', '15m')}
                  onMinus={() => adjustWebDate({ minutes: -15 })}
                  onPlus={() => adjustWebDate({ minutes: 15 })}
                />
              </View>
            </View>
          )}

          <View style={styles.footerRow}>
            <Pressable
              onPress={onCancel}
              style={({ pressed }) => [
                styles.cancelBtn,
                {
                  backgroundColor: palette.surfaceSubtle,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}>
              <Text style={[styles.cancelText, { color: palette.textSecondary }]}>
                {t('取消', 'Cancel')}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                onConfirm(pickedDate);
              }}
              style={({ pressed }) => [
                styles.confirmBtn,
                {
                  backgroundColor: palette.accent,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}>
              <Text style={[styles.confirmText, { color: palette.accentText }]}>
                {t('确定', 'Confirm')} ({pad2(pickedDate.getMonth() + 1)}/
                {pad2(pickedDate.getDate())} {pad2(pickedDate.getHours())}:
                {pad2(pickedDate.getMinutes())})
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function StepControl({
  label,
  onMinus,
  onPlus,
}: {
  label: string;
  onMinus: () => void;
  onPlus: () => void;
}) {
  const { palette } = useApp();
  return (
    <View style={styles.stepCol}>
      <Text style={[styles.stepLabel, { color: palette.textMuted }]}>{label}</Text>
      <View style={styles.stepBtns}>
        <Pressable
          onPress={onMinus}
          style={[styles.stepBtn, { backgroundColor: palette.surfaceSubtle }]}>
          <Ionicons name="remove" size={16} color={palette.text} />
        </Pressable>
        <Pressable
          onPress={onPlus}
          style={[styles.stepBtn, { backgroundColor: palette.surfaceSubtle }]}>
          <Ionicons name="add" size={16} color={palette.text} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  sheet: {
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  handleRow: {
    alignItems: 'center',
    marginBottom: 10,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
  },
  iosSpinner: {
    height: 180,
  },
  androidRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 14,
  },
  androidBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: Radii.md,
  },
  androidBtnText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  webBox: {
    paddingVertical: 14,
    gap: 14,
  },
  webPreview: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  webRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  stepCol: {
    alignItems: 'center',
    gap: 6,
  },
  stepLabel: {
    fontSize: 12,
  },
  stepBtns: {
    flexDirection: 'row',
    gap: 6,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  cancelBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
});
