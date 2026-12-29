import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomDateTimeModal } from '@/components/CustomDateTimeModal';
import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { RepeatRule } from '@/types';
import {
  formatReminderLabel,
  formatRepeatRuleLabel,
  getQuickReminderPresets,
  getRepeatOptions,
} from '@/utils/date';
import { triggerSelectionHaptic } from '@/utils/haptics';
import { getActiveTagQuery } from '@/utils/tags';

export function QuickComposerModal() {
  const {
    composerVisible,
    composerOptions,
    closeComposer,
    createNote,
    tags,
    settings,
    palette,
    resolvedLanguage,
    t,
  } = useApp();

  const repeatOptions = useMemo(() => getRepeatOptions(resolvedLanguage), [resolvedLanguage]);

  const insets = useSafeAreaInsets();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [text, setText] = useState('');
  const [selectedReminder, setSelectedReminder] = useState<Date | null>(null);
  const [isCustomReminder, setIsCustomReminder] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [repeatRule, setRepeatRule] = useState<RepeatRule>('none');
  const [showReminderBar, setShowReminderBar] = useState(false);
  const [showTagBar, setShowTagBar] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const presets = useMemo(
    () =>
      composerVisible
        ? getQuickReminderPresets(settings, new Date(), resolvedLanguage).filter(
            (p) => p.id !== 'in-1h'
          )
        : [],
    [composerVisible, settings, resolvedLanguage]
  );

  useEffect(() => {
    if (!composerVisible) return;

    if (composerOptions.initialTag) {
      setText(`#${composerOptions.initialTag} `);
    } else {
      setText('');
    }

    if (composerOptions.defaultReminder) {
      const defaultPresets = getQuickReminderPresets(settings).filter((p) => p.id !== 'in-1h');
      setSelectedReminder(defaultPresets[0]?.date ?? null);
      setIsCustomReminder(false);
      setShowReminderBar(true);
    } else {
      setSelectedReminder(null);
      setIsCustomReminder(false);
      setShowReminderBar(false);
    }
    setCustomModalOpen(false);
    setRepeatRule('none');
    setShowTagBar(false);

    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 120);

    return () => clearTimeout(focusTimer);
  }, [composerVisible, composerOptions, settings]);

  const activeTagQuery = getActiveTagQuery(text);
  const tagSuggestions = useMemo(() => {
    if (activeTagQuery !== null) {
      const lower = activeTagQuery.toLowerCase();
      return tags.filter((t) => t.name.toLowerCase().includes(lower)).slice(0, 10);
    }
    if (showTagBar) {
      return tags.slice(0, 10);
    }
    return [];
  }, [activeTagQuery, showTagBar, tags]);

  const handleInsertHash = () => {
    triggerSelectionHaptic();
    setShowTagBar(true);
    setShowReminderBar(false);
    if (!text.endsWith('#')) {
      const prefix = text.length > 0 && !/\s$/.test(text) ? ' ' : '';
      setText(`${text}${prefix}#`);
    }
    inputRef.current?.focus();
  };

  const handlePickTag = (tagName: string) => {
    triggerSelectionHaptic();
    if (activeTagQuery !== null) {
      const next = text.replace(
        /(^|[\s\u3000])#[\u4e00-\u9fff\u3400-\u4dbfA-Za-z0-9_\-]*$/,
        `$1#${tagName} `
      );
      setText(next);
    } else {
      const prefix = text.length > 0 && !/\s$/.test(text) ? ' ' : '';
      setText(`${text}${prefix}#${tagName} `);
    }
    inputRef.current?.focus();
  };

  const handleToggleReminderBar = () => {
    triggerSelectionHaptic();
    setShowReminderBar((prev) => !prev);
    setShowTagBar(false);
  };

  const handleSubmit = async () => {
    if (!text.trim() || submitting) return;
    setSubmitting(true);
    try {
      await createNote(text, selectedReminder, selectedReminder ? repeatRule : 'none');
      setText('');
      setSelectedReminder(null);
      setRepeatRule('none');
      Keyboard.dismiss();
      closeComposer();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismiss = () => {
    Keyboard.dismiss();
    closeComposer();
  };

  const canSend = text.trim().length > 0 && !submitting;
  const repeatShort = formatRepeatRuleLabel(repeatRule, resolvedLanguage);

  return (
    <Modal
      visible={composerVisible}
      transparent
      animationType="fade"
      onRequestClose={handleDismiss}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: palette.overlay }]}
          onPress={handleDismiss}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.border,
              paddingBottom: Math.max(insets.bottom, 14),
            },
          ]}>
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: palette.border }]} />
          </View>

          <View style={styles.headerRow}>
            <Text style={[styles.headerTitle, { color: palette.textSecondary }]}>
              {composerOptions.defaultReminder
                ? t('新建提醒事项', 'New Reminder')
                : t('记下此刻灵感', 'Quick Capture')}
            </Text>
            <Pressable onPress={handleDismiss} hitSlop={10}>
              <Ionicons name="close-circle" size={22} color={palette.textMuted} />
            </Pressable>
          </View>

          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={setText}
            placeholder={t('写下要提醒的内容… 输入 #标签 可自动归类', 'Write a reminder… add #tags to organize')}
            placeholderTextColor={palette.textMuted}
            multiline
            textAlignVertical="top"
            style={[styles.input, { color: palette.text }]}
          />

          {/* Selected reminder preview chip */}
          {selectedReminder ? (
            <View style={styles.selectedReminderRow}>
              <View style={[styles.selectedReminderChip, { backgroundColor: palette.accentSoft }]}>
                <Ionicons
                  name={repeatRule !== 'none' ? 'repeat' : 'notifications'}
                  size={13}
                  color={palette.accent}
                />
                <Text style={[styles.selectedReminderText, { color: palette.accent }]}>
                  {formatReminderLabel(selectedReminder.toISOString(), new Date(), resolvedLanguage)}
                  {repeatShort ? ` · ${repeatShort}` : ''}
                  {t(' 提醒', '')}
                </Text>
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setSelectedReminder(null);
                    setIsCustomReminder(false);
                    setRepeatRule('none');
                  }}
                  hitSlop={8}>
                  <Ionicons name="close" size={14} color={palette.accent} />
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Inline quick reminder preset & repeat strip */}
          {showReminderBar ? (
            <View style={styles.reminderBarGroup}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="always"
                contentContainerStyle={styles.suggestionRow}>
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    Keyboard.dismiss();
                    setCustomModalOpen(true);
                  }}
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: isCustomReminder ? palette.accent : palette.surfaceSubtle,
                      borderWidth: 1,
                      borderColor: isCustomReminder ? palette.accent : palette.border,
                    },
                  ]}>
                  <Ionicons
                    name="options-outline"
                    size={13}
                    color={isCustomReminder ? '#FFFFFF' : palette.accent}
                  />
                  <Text
                    style={[
                      styles.presetChipText,
                      { color: isCustomReminder ? '#FFFFFF' : palette.accent, fontWeight: '600' },
                    ]}>
                    {isCustomReminder && selectedReminder
                      ? `${t('自定义', 'Custom')} · ${formatReminderLabel(selectedReminder.toISOString(), new Date(), resolvedLanguage)}`
                      : t('自定义时间', 'Custom Time')}
                  </Text>
                </Pressable>

                {presets.map((preset) => {
                  const isSelected =
                    !isCustomReminder &&
                    selectedReminder !== null &&
                    Math.abs(selectedReminder.getTime() - preset.date.getTime()) < 60000;
                  return (
                    <Pressable
                      key={preset.id}
                      onPress={() => {
                        triggerSelectionHaptic();
                        if (isSelected) {
                          setSelectedReminder(null);
                          setIsCustomReminder(false);
                          setRepeatRule('none');
                        } else {
                          setSelectedReminder(preset.date);
                          setIsCustomReminder(false);
                        }
                      }}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: isSelected ? palette.accent : palette.surfaceSubtle,
                        },
                      ]}>
                      <Ionicons
                        name={preset.icon}
                        size={13}
                        color={isSelected ? '#FFFFFF' : palette.textSecondary}
                      />
                      <Text
                        style={[
                          styles.presetChipText,
                          { color: isSelected ? '#FFFFFF' : palette.text },
                        ]}>
                        {preset.label} · {preset.sublabel}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="always"
                contentContainerStyle={styles.repeatRow}>
                <View style={styles.repeatLabelWrap}>
                  <Ionicons name="repeat" size={13} color={palette.textMuted} />
                  <Text style={[styles.repeatPrefix, { color: palette.textMuted }]}>
                    {t('重复', 'Repeat')}
                  </Text>
                </View>
                {repeatOptions.map((opt) => {
                  const active = repeatRule === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setRepeatRule(opt.value);
                        if (opt.value !== 'none' && !selectedReminder) {
                          const defaultPresets = getQuickReminderPresets(settings, new Date(), resolvedLanguage);
                          setSelectedReminder(defaultPresets[0]?.date ?? null);
                        }
                      }}
                      style={[
                        styles.repeatChip,
                        {
                          backgroundColor: active ? palette.accentSoft : 'transparent',
                          borderColor: active ? palette.accent : palette.borderSubtle,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.repeatChipText,
                          { color: active ? palette.accent : palette.textSecondary },
                        ]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Tag suggestions bar */}
          {tagSuggestions.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              contentContainerStyle={styles.suggestionRow}>
              {tagSuggestions.map((tag) => (
                <Pressable
                  key={tag.id}
                  onPress={() => handlePickTag(tag.name)}
                  style={[styles.tagChip, { backgroundColor: palette.tagBg }]}>
                  <Text style={[styles.tagChipText, { color: palette.tagText }]}>#{tag.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {/* Bottom action toolbar */}
          <View style={[styles.toolbar, { borderTopColor: palette.borderSubtle }]}>
            <View style={styles.toolbarLeft}>
              <Pressable
                onPress={handleInsertHash}
                style={({ pressed }) => [
                  styles.toolButton,
                  {
                    backgroundColor: showTagBar ? palette.tagBg : palette.surfaceSubtle,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}>
                <Text
                  style={[
                    styles.hashGlyph,
                    { color: showTagBar ? palette.tagText : palette.textSecondary },
                  ]}>
                  #
                </Text>
                <Text
                  style={[
                    styles.toolButtonLabel,
                    { color: showTagBar ? palette.tagText : palette.textSecondary },
                  ]}>
                  {t('标签', 'Tag')}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleToggleReminderBar}
                style={({ pressed }) => [
                  styles.toolButton,
                  {
                    backgroundColor:
                      showReminderBar || selectedReminder
                        ? palette.accentSoft
                        : palette.surfaceSubtle,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}>
                <Ionicons
                  name={selectedReminder ? 'notifications' : 'notifications-outline'}
                  size={15}
                  color={
                    showReminderBar || selectedReminder ? palette.accent : palette.textSecondary
                  }
                />
                <Text
                  style={[
                    styles.toolButtonLabel,
                    {
                      color:
                        showReminderBar || selectedReminder
                          ? palette.accent
                          : palette.textSecondary,
                    },
                  ]}>
                  {t('提醒与重复', 'Schedule')}
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={handleSubmit}
              disabled={!canSend}
              style={({ pressed }) => [
                styles.sendButton,
                {
                  backgroundColor: canSend ? palette.accent : palette.surfaceSubtle,
                  opacity: pressed && canSend ? 0.85 : 1,
                },
              ]}>
              <Ionicons
                name="arrow-up"
                size={18}
                color={canSend ? palette.accentText : palette.textMuted}
              />
              <Text
                style={[
                  styles.sendButtonText,
                  { color: canSend ? palette.accentText : palette.textMuted },
                ]}>
                {t('存入', 'Save')}
              </Text>
            </Pressable>
          </View>
        </View>

        <CustomDateTimeModal
          visible={customModalOpen}
          initialDate={selectedReminder}
          onCancel={() => setCustomModalOpen(false)}
          onConfirm={(date) => {
            setSelectedReminder(date);
            setIsCustomReminder(true);
            setCustomModalOpen(false);
          }}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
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
    marginBottom: 8,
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
  headerTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  input: {
    minHeight: 100,
    maxHeight: 200,
    fontSize: 16,
    lineHeight: 24,
    paddingVertical: 4,
  },
  selectedReminderRow: {
    flexDirection: 'row',
    marginTop: 6,
    marginBottom: 4,
  },
  selectedReminderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  selectedReminderText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  reminderBarGroup: {
    gap: 2,
  },
  suggestionRow: {
    paddingVertical: 6,
    gap: 8,
  },
  repeatRow: {
    paddingBottom: 8,
    gap: 6,
    alignItems: 'center',
  },
  repeatLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginRight: 2,
  },
  repeatPrefix: {
    fontSize: 12,
    fontWeight: '600',
  },
  repeatChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  repeatChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  presetChipText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  tagChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  tagChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  hashGlyph: {
    fontSize: 15,
    fontWeight: '700',
  },
  toolButtonLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  sendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  sendButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
