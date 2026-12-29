import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { getDatePickerLocaleForLanguage } from '@/i18n';
import type { RepeatRule } from '@/types';
import {
  formatFullDateTime,
  formatReminderLabel,
  formatRepeatRuleLabel,
  getQuickReminderPresets,
  getRepeatOptions,
  pad2,
} from '@/utils/date';
import { triggerSelectionHaptic } from '@/utils/haptics';

export function ReminderPickerModal() {
  const {
    reminderPickerNote,
    closeReminderPicker,
    setNoteReminder,
    snoozeNoteReminder,
    clearNoteReminder,
    toggleReminderComplete,
    stopRepeatAndComplete,
    settings,
    palette,
    resolvedTheme,
    resolvedLanguage,
    t,
  } = useApp();

  const repeatOptions = useMemo(() => getRepeatOptions(resolvedLanguage), [resolvedLanguage]);

  const insets = useSafeAreaInsets();
  const visible = reminderPickerNote !== null;

  const [customDate, setCustomDate] = useState<Date>(() => new Date(Date.now() + 60 * 60 * 1000));
  const [repeatRule, setRepeatRule] = useState<RepeatRule>('none');
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [androidMode, setAndroidMode] = useState<'date' | 'time' | null>(null);

  const presets = useMemo(
    () => (visible ? getQuickReminderPresets(settings, new Date(), resolvedLanguage) : []),
    [visible, settings, resolvedLanguage]
  );

  useEffect(() => {
    if (!reminderPickerNote) return;
    setShowCustomPicker(false);
    setAndroidMode(null);
    setRepeatRule(reminderPickerNote.repeatRule ?? 'none');

    if (reminderPickerNote.reminderAt) {
      const existing = new Date(reminderPickerNote.reminderAt);
      setCustomDate(
        existing.getTime() > Date.now() ? existing : new Date(Date.now() + 60 * 60 * 1000)
      );
    } else {
      const nextHour = new Date(Date.now() + 60 * 60 * 1000);
      nextHour.setSeconds(0, 0);
      setCustomDate(nextHour);
    }
  }, [reminderPickerNote]);

  if (!reminderPickerNote) return null;

  const hasReminder =
    reminderPickerNote.reminderStatus !== 'none' && reminderPickerNote.reminderAt !== null;
  const repeatChanged = hasReminder && repeatRule !== reminderPickerNote.repeatRule;

  const handleApplyDate = async (date: Date, rule: RepeatRule = repeatRule) => {
    await setNoteReminder(reminderPickerNote.id, date, rule);
    closeReminderPicker();
  };

  const handleClear = async () => {
    await clearNoteReminder(reminderPickerNote.id);
    closeReminderPicker();
  };

  const handleToggleComplete = async () => {
    await toggleReminderComplete(reminderPickerNote.id);
    closeReminderPicker();
  };

  const handleStopRepeat = async () => {
    await stopRepeatAndComplete(reminderPickerNote.id);
    closeReminderPicker();
  };

  const handleSnooze15m = async () => {
    await snoozeNoteReminder(reminderPickerNote.id, 15);
    closeReminderPicker();
  };

  const handleNativePickerChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setAndroidMode(null);
      if (event.type !== 'set' || !selected) return;
      if (androidMode === 'date') {
        const merged = new Date(customDate);
        merged.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
        setCustomDate(merged);
      } else if (androidMode === 'time') {
        const merged = new Date(customDate);
        merged.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
        setCustomDate(merged);
      }
      return;
    }

    if (selected) {
      setCustomDate(selected);
    }
  };

  const adjustWebDate = (patch: { days?: number; hours?: number; minutes?: number }) => {
    triggerSelectionHaptic();
    const next = new Date(customDate);
    if (patch.days) next.setDate(next.getDate() + patch.days);
    if (patch.hours) next.setHours(next.getHours() + patch.hours);
    if (patch.minutes) next.setMinutes(next.getMinutes() + patch.minutes);
    next.setSeconds(0, 0);
    setCustomDate(next);
  };

  const repeatShort = formatRepeatRuleLabel(repeatRule, resolvedLanguage);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={closeReminderPicker}>
      <View style={styles.container}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: palette.overlay }]}
          onPress={closeReminderPicker}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.border,
              paddingBottom: Math.max(insets.bottom + 8, 22),
            },
          ]}>
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: palette.border }]} />
          </View>

          <View style={styles.headerRow}>
            <View style={styles.headerTitleWrap}>
              <Text style={[styles.title, { color: palette.text }]}>
                {hasReminder
                  ? t('调整提醒与重复周期', 'Edit Reminder & Repeat')
                  : t('转化为提醒事项', 'Set Reminder')}
              </Text>
              <Text style={[styles.notePreview, { color: palette.textSecondary }]} numberOfLines={1}>
                {reminderPickerNote.content.replace(/\s+/g, ' ')}
              </Text>
            </View>
            <Pressable onPress={closeReminderPicker} hitSlop={10}>
              <Ionicons name="close-circle" size={24} color={palette.textMuted} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            {/* Repeat Frequency Selector */}
            <View style={styles.repeatHeaderRow}>
              <Ionicons name="repeat" size={14} color={palette.accent} />
              <Text style={[styles.sectionLabelInline, { color: palette.textSecondary }]}>
                {t('周期性重复', 'Repeat')}
              </Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.repeatRow}>
              {repeatOptions.map((opt) => {
                const active = repeatRule === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setRepeatRule(opt.value);
                    }}
                    style={[
                      styles.repeatPill,
                      {
                        backgroundColor: active ? palette.accent : palette.surfaceSubtle,
                        borderColor: active ? palette.accent : palette.borderSubtle,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.repeatPillText,
                        { color: active ? palette.accentText : palette.text },
                      ]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Quick apply button if user only changed repeat rule on an existing reminder */}
            {repeatChanged && reminderPickerNote.reminderAt ? (
              <Pressable
                onPress={() => handleApplyDate(new Date(reminderPickerNote.reminderAt!), repeatRule)}
                style={({ pressed }) => [
                  styles.applyRepeatBanner,
                  {
                    backgroundColor: palette.accentSoft,
                    borderColor: palette.accent,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}>
                <Ionicons name="checkmark-circle-outline" size={17} color={palette.accent} />
                <Text style={[styles.applyRepeatText, { color: palette.accent }]}>
                  {t(
                    `保持原时间（${formatReminderLabel(reminderPickerNote.reminderAt, new Date(), resolvedLanguage)}），仅更新为「${repeatShort || '不重复'}」`,
                    `Keep time (${formatReminderLabel(reminderPickerNote.reminderAt, new Date(), resolvedLanguage)}), update repeat to "${repeatShort || 'No Repeat'}"`
                  )}
                </Text>
              </Pressable>
            ) : null}

            {/* 2x2 Quick Presets */}
            <Text style={[styles.sectionLabel, { color: palette.textMuted }]}>
              {t(
                `快捷预设（点选即设${repeatShort ? ` · 将按${repeatShort}重复` : ''}）`,
                `Quick Presets (tap to set${repeatShort ? ` · ${repeatShort}` : ''})`
              )}
            </Text>
            <View style={styles.presetGrid}>
              {presets.map((preset) => (
                <Pressable
                  key={preset.id}
                  onPress={() => handleApplyDate(preset.date, repeatRule)}
                  style={({ pressed }) => [
                    styles.presetCard,
                    {
                      backgroundColor: palette.surfaceSubtle,
                      borderColor: palette.borderSubtle,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}>
                  <View style={[styles.presetIconWrap, { backgroundColor: palette.accentSoft }]}>
                    <Ionicons name={preset.icon} size={17} color={palette.accent} />
                  </View>
                  <Text style={[styles.presetTitle, { color: palette.text }]}>{preset.label}</Text>
                  <Text style={[styles.presetSub, { color: palette.textSecondary }]}>
                    {preset.sublabel}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Custom Date/Time Toggle */}
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setShowCustomPicker((prev) => !prev);
              }}
              style={({ pressed }) => [
                styles.customToggleRow,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.borderSubtle,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <View style={styles.customToggleLeft}>
                <Ionicons name="options-outline" size={18} color={palette.accent} />
                <Text style={[styles.customToggleText, { color: palette.text }]}>
                  {t('自定义日期与时间', 'Custom Date & Time')}
                </Text>
              </View>
              <Ionicons
                name={showCustomPicker ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={palette.textMuted}
              />
            </Pressable>

            {showCustomPicker ? (
              <View
                style={[
                  styles.customBox,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.borderSubtle,
                  },
                ]}>
                {Platform.OS === 'ios' ? (
                  <DateTimePicker
                    value={customDate}
                    mode="datetime"
                    display="spinner"
                    locale={getDatePickerLocaleForLanguage(resolvedLanguage)}
                    minimumDate={new Date()}
                    themeVariant={resolvedTheme}
                    onChange={handleNativePickerChange}
                    style={styles.iosSpinner}
                  />
                ) : Platform.OS === 'android' ? (
                  <View style={styles.androidPickerRow}>
                    <Pressable
                      onPress={() => setAndroidMode('date')}
                      style={[styles.androidBtn, { backgroundColor: palette.surfaceSubtle }]}>
                      <Ionicons name="calendar-outline" size={16} color={palette.accent} />
                      <Text style={[styles.androidBtnText, { color: palette.text }]}>
                        {customDate.getFullYear()}/{pad2(customDate.getMonth() + 1)}/
                        {pad2(customDate.getDate())}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setAndroidMode('time')}
                      style={[styles.androidBtn, { backgroundColor: palette.surfaceSubtle }]}>
                      <Ionicons name="time-outline" size={16} color={palette.accent} />
                      <Text style={[styles.androidBtnText, { color: palette.text }]}>
                        {pad2(customDate.getHours())}:{pad2(customDate.getMinutes())}
                      </Text>
                    </Pressable>
                    {androidMode ? (
                      <DateTimePicker
                        value={customDate}
                        mode={androidMode}
                        is24Hour
                        minimumDate={new Date()}
                        onChange={handleNativePickerChange}
                      />
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.webSteppers}>
                    <Text style={[styles.webDatePreview, { color: palette.text }]}>
                      {formatFullDateTime(customDate.toISOString(), resolvedLanguage)}
                    </Text>
                    <View style={styles.webStepperRow}>
                      <StepperGroup
                        label={t('日期', 'Day')}
                        onMinus={() => adjustWebDate({ days: -1 })}
                        onPlus={() => adjustWebDate({ days: 1 })}
                      />
                      <StepperGroup
                        label={t('小时', 'Hour')}
                        onMinus={() => adjustWebDate({ hours: -1 })}
                        onPlus={() => adjustWebDate({ hours: 1 })}
                      />
                      <StepperGroup
                        label={t('15分', '15m')}
                        onMinus={() => adjustWebDate({ minutes: -15 })}
                        onPlus={() => adjustWebDate({ minutes: 15 })}
                      />
                    </View>
                  </View>
                )}

                <Pressable
                  onPress={() => handleApplyDate(customDate, repeatRule)}
                  style={({ pressed }) => [
                    styles.confirmBtn,
                    {
                      backgroundColor: palette.accent,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}>
                  <Text style={styles.confirmBtnText}>
                    {t('确认提醒', 'Confirm')} ({pad2(customDate.getMonth() + 1)}/
                    {pad2(customDate.getDate())} {pad2(customDate.getHours())}:
                    {pad2(customDate.getMinutes())}
                    {repeatShort ? ` · ${repeatShort}` : ''})
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {/* Subtle persistent follow-up hint */}
            {settings.persistentReminderEnabled ? (
              <View
                style={[
                  styles.persistentHintRow,
                  {
                    backgroundColor: palette.surfaceSubtle,
                    borderColor: palette.borderSubtle,
                  },
                ]}>
                <Ionicons name="alarm-outline" size={14} color={palette.accent} />
                <Text style={[styles.persistentHintText, { color: palette.textSecondary }]}>
                  {t(
                    `到点未点完成时，将每隔 ${settings.persistentReminderIntervalMin} 分钟持续提醒，直到标记完成`,
                    `Repeats every ${settings.persistentReminderIntervalMin}m after due time until marked complete`
                  )}
                </Text>
              </View>
            ) : null}

            {/* Quick 15-minute snooze bar when editing an active reminder */}
            {hasReminder && reminderPickerNote.reminderStatus === 'pending' ? (
              <Pressable
                onPress={handleSnooze15m}
                style={({ pressed }) => [
                  styles.snoozeBar,
                  {
                    backgroundColor: palette.pinSoft,
                    borderColor: palette.borderSubtle,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}>
                <Ionicons name="hourglass-outline" size={16} color={palette.pin} />
                <Text style={[styles.snoozeBarText, { color: palette.pin }]}>
                  {t('推迟 15 分钟再提醒', 'Snooze 15 Minutes')}
                </Text>
              </Pressable>
            ) : null}

            {/* Existing reminder secondary actions */}
            {hasReminder ? (
              <View style={styles.existingActions}>
                <Pressable
                  onPress={handleToggleComplete}
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    {
                      backgroundColor: palette.successSoft,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}>
                  <Ionicons
                    name={
                      reminderPickerNote.reminderStatus === 'completed'
                        ? 'refresh-outline'
                        : 'checkmark-circle-outline'
                    }
                    size={17}
                    color={palette.success}
                  />
                  <Text style={[styles.secondaryBtnText, { color: palette.success }]}>
                    {reminderPickerNote.reminderStatus === 'completed'
                      ? t('重新激活', 'Reactivate')
                      : reminderPickerNote.repeatRule !== 'none'
                        ? t('完成本次', 'Done Today')
                        : t('标记完成', 'Complete')}
                  </Text>
                </Pressable>

                {reminderPickerNote.reminderStatus === 'pending' &&
                reminderPickerNote.repeatRule !== 'none' ? (
                  <Pressable
                    onPress={handleStopRepeat}
                    style={({ pressed }) => [
                      styles.secondaryBtn,
                      {
                        backgroundColor: palette.surfaceSubtle,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}>
                    <Ionicons name="stop-circle-outline" size={17} color={palette.textSecondary} />
                    <Text style={[styles.secondaryBtnText, { color: palette.textSecondary }]}>
                      {t('结束重复', 'End Repeat')}
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={handleClear}
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    {
                      backgroundColor: palette.dangerSoft,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}>
                  <Ionicons name="notifications-off-outline" size={17} color={palette.danger} />
                  <Text style={[styles.secondaryBtnText, { color: palette.danger }]}>
                    {t('移除', 'Clear')}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function StepperGroup({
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
    <View style={styles.stepperCol}>
      <Text style={[styles.stepperLabel, { color: palette.textMuted }]}>{label}</Text>
      <View style={styles.stepperBtns}>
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
  container: {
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
    maxHeight: '88%',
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  headerTitleWrap: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  notePreview: {
    fontSize: 13,
  },
  repeatHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 8,
  },
  sectionLabelInline: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  repeatRow: {
    gap: 8,
    paddingBottom: 14,
  },
  repeatPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  repeatPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  applyRepeatBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
    marginBottom: 14,
  },
  applyRepeatText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 10,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  presetCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 13,
    gap: 5,
  },
  presetIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  presetTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  presetSub: {
    fontSize: 12.5,
  },
  customToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: Radii.lg,
    borderWidth: 1,
    marginBottom: 10,
  },
  customToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  customToggleText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  customBox: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  iosSpinner: {
    height: 170,
  },
  androidPickerRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  androidBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: Radii.md,
  },
  androidBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  webSteppers: {
    gap: 12,
    marginBottom: 12,
  },
  webDatePreview: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  webStepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    gap: 8,
  },
  stepperCol: {
    alignItems: 'center',
    gap: 6,
  },
  stepperLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  stepperBtns: {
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
  confirmBtn: {
    borderRadius: Radii.md,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '600',
  },
  existingActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  persistentHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
  persistentHintText: {
    fontSize: 12,
    lineHeight: 16,
    flex: 1,
  },
  snoozeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: Radii.md,
    borderWidth: 1,
    marginBottom: 8,
  },
  snoozeBarText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: Radii.md,
  },
  secondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
