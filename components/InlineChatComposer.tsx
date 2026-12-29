import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { CustomDateTimeModal } from '@/components/CustomDateTimeModal';
import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { getSpeechLocaleForLanguage } from '@/i18n';
import { pickImagesFromLibrary, takePhotoAttachment } from '@/services/media';
import {
  startNativeSpeechSession,
  type SpeechSessionHandle,
} from '@/services/nativeSpeech';
import { loadComposerDraft, saveComposerDraft } from '@/services/settings';
import type { NoteImageAttachment, RepeatRule } from '@/types';
import {
  formatReminderLabel,
  formatRepeatRuleLabel,
  getQuickReminderPresets,
  getRepeatOptions,
  pad2,
} from '@/utils/date';
import { triggerLightHaptic, triggerMediumHaptic, triggerSelectionHaptic } from '@/utils/haptics';
import { getActiveTagQuery } from '@/utils/tags';

export interface InlineChatComposerHandle {
  focusWithTag: (tag?: string) => void;
}

interface InlineChatComposerProps {
  activeTag?: string;
  onNoteCreated?: () => void;
}

const MAX_IMAGES_PER_NOTE = 4;

export const InlineChatComposer = forwardRef<InlineChatComposerHandle, InlineChatComposerProps>(
  function InlineChatComposer({ activeTag, onNoteCreated }, ref) {
    const { createNote, tags, settings, palette, resolvedLanguage, t, showToast } = useApp();
    const repeatOptions = useMemo(() => getRepeatOptions(resolvedLanguage), [resolvedLanguage]);
    const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

    const [text, setText] = useState('');
    const [pendingImages, setPendingImages] = useState<NoteImageAttachment[]>([]);
    const [focused, setFocused] = useState(false);
    const [showTagTray, setShowTagTray] = useState(false);
    const [showReminderTray, setShowReminderTray] = useState(false);
    const [showMediaTray, setShowMediaTray] = useState(false);
    const [customModalOpen, setCustomModalOpen] = useState(false);
    const [selectedReminder, setSelectedReminder] = useState<Date | null>(null);
    const [isCustomReminder, setIsCustomReminder] = useState(false);
    const [repeatRule, setRepeatRule] = useState<RepeatRule>('none');
    const [submitting, setSubmitting] = useState(false);

    // Native on-device streaming speech recognition states
    const [isListening, setIsListening] = useState(false);
    const [isOnDeviceMode, setIsOnDeviceMode] = useState(true);
    const [listenSeconds, setListenSeconds] = useState(0);

    const speechSessionRef = useRef<SpeechSessionHandle | null>(null);
    const isListeningRef = useRef(false);
    const baseTextRef = useRef('');
    const cancelledSpeechRef = useRef(false);
    const longPressTriggeredRef = useRef(false);
    const listenStartMsRef = useRef(0);
    const listenTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const textRef = useRef(text);
    textRef.current = text;

    const scheduleDraftSave = (value: string) => {
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = setTimeout(() => {
        draftSaveTimerRef.current = null;
        saveComposerDraft(value).catch(() => {});
      }, 500);
    };

    useEffect(() => {
      loadComposerDraft()
        .then((draft) => {
          if (draft) setText(draft);
        })
        .catch(() => {});
    }, []);

    useEffect(() => {
      return () => {
        if (listenTimerRef.current) clearInterval(listenTimerRef.current);
        if (draftSaveTimerRef.current) {
          clearTimeout(draftSaveTimerRef.current);
          draftSaveTimerRef.current = null;
          saveComposerDraft(textRef.current).catch(() => {});
        }
        if (speechSessionRef.current) {
          speechSessionRef.current.abort();
          speechSessionRef.current.cleanup();
          speechSessionRef.current = null;
        }
      };
    }, []);

    useImperativeHandle(ref, () => ({
      focusWithTag(tag?: string) {
        if (tag && !textRef.current.includes(`#${tag}`)) {
          const prefix = textRef.current.length > 0 && !/\s$/.test(textRef.current) ? ' ' : '';
          const next = `${textRef.current}${prefix}#${tag} `;
          setText(next);
          saveComposerDraft(next).catch(() => {});
        }
        setFocused(true);
        setTimeout(() => inputRef.current?.focus(), 60);
      },
    }));

    const presets = useMemo(
      () =>
        showReminderTray
          ? getQuickReminderPresets(settings, new Date(), resolvedLanguage).filter(
              (p) => p.id !== 'in-1h'
            )
          : [],
      [showReminderTray, settings, resolvedLanguage]
    );

    const handleTextChange = (value: string) => {
      setText(value);
      scheduleDraftSave(value);
    };

    const activeTagQuery = getActiveTagQuery(text);
    const tagSuggestions = useMemo(() => {
      if (activeTagQuery !== null) {
        const lower = activeTagQuery.toLowerCase();
        return tags.filter((t) => t.name.toLowerCase().includes(lower)).slice(0, 12);
      }
      if (showTagTray) {
        return tags.slice(0, 12);
      }
      return [];
    }, [activeTagQuery, showTagTray, tags]);

    const showTagStrip = showTagTray || activeTagQuery !== null;

    const handleToggleTagTray = () => {
      triggerSelectionHaptic();
      const nextOpen = !showTagTray;
      setShowTagTray(nextOpen);
      setShowReminderTray(false);
      setShowMediaTray(false);
      if (nextOpen && !text.endsWith('#') && text.length > 0 && activeTagQuery === null) {
        const prefix = !/\s$/.test(text) ? ' ' : '';
        handleTextChange(`${text}${prefix}#`);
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
        handleTextChange(next);
      } else {
        const prefix = text.length > 0 && !/\s$/.test(text) ? ' ' : '';
        handleTextChange(`${text}${prefix}#${tagName} `);
      }
      inputRef.current?.focus();
    };

    const handleToggleReminderTray = () => {
      triggerSelectionHaptic();
      setShowReminderTray((prev) => !prev);
      setShowTagTray(false);
      setShowMediaTray(false);
    };

    const handleToggleMediaTray = () => {
      triggerSelectionHaptic();
      setShowMediaTray((prev) => !prev);
      setShowTagTray(false);
      setShowReminderTray(false);
    };

    const handlePickFromLibrary = async () => {
      const remaining = MAX_IMAGES_PER_NOTE - pendingImages.length;
      if (remaining <= 0) {
        showToast(
          t(`每条灵感最多附带 ${MAX_IMAGES_PER_NOTE} 张图片`, `Up to ${MAX_IMAGES_PER_NOTE} images per note`)
        );
        return;
      }
      setShowMediaTray(false);
      const res = await pickImagesFromLibrary(remaining);
      if (!res.ok && res.error) {
        showToast(res.error, 'danger');
        return;
      }
      if (res.attachments.length > 0) {
        triggerLightHaptic();
        setPendingImages((prev) => [...prev, ...res.attachments].slice(0, MAX_IMAGES_PER_NOTE));
      }
    };

    const handleTakePhoto = async () => {
      if (pendingImages.length >= MAX_IMAGES_PER_NOTE) {
        showToast(
          t(`每条灵感最多附带 ${MAX_IMAGES_PER_NOTE} 张图片`, `Up to ${MAX_IMAGES_PER_NOTE} images per note`)
        );
        return;
      }
      setShowMediaTray(false);
      const res = await takePhotoAttachment();
      if (!res.ok && res.error) {
        showToast(res.error, 'danger');
        return;
      }
      if (res.attachment) {
        triggerLightHaptic();
        setPendingImages((prev) => [...prev, res.attachment!].slice(0, MAX_IMAGES_PER_NOTE));
      }
    };

    const handleRemovePendingImage = (id: string) => {
      triggerSelectionHaptic();
      setPendingImages((prev) => prev.filter((img) => img.id !== id));
    };

    const handleOpenCustomPicker = () => {
      triggerSelectionHaptic();
      Keyboard.dismiss();
      setCustomModalOpen(true);
    };

    const handleConfirmCustomDate = (date: Date) => {
      setSelectedReminder(date);
      setIsCustomReminder(true);
      setCustomModalOpen(false);
    };

    const handleClearReminder = () => {
      triggerSelectionHaptic();
      setSelectedReminder(null);
      setIsCustomReminder(false);
      setRepeatRule('none');
    };

    // --- Native On-Device Streaming Speech Recognition (Hold to speak, release to stop) ---
    const clearListenTimer = () => {
      if (listenTimerRef.current) {
        clearInterval(listenTimerRef.current);
        listenTimerRef.current = null;
      }
    };

    const teardownSpeechSession = () => {
      clearListenTimer();
      isListeningRef.current = false;
      setIsListening(false);
      if (speechSessionRef.current) {
        speechSessionRef.current.cleanup();
        speechSessionRef.current = null;
      }
    };

    const startVoiceListening = async () => {
      if (isListeningRef.current) return;
      longPressTriggeredRef.current = true;
      cancelledSpeechRef.current = false;
      baseTextRef.current = textRef.current;

      const result = await startNativeSpeechSession({
        lang: getSpeechLocaleForLanguage(resolvedLanguage),
        contextualStrings: tags.map((tItem) => tItem.name),
        onResult: (transcript) => {
          if (cancelledSpeechRef.current) return;
          const base = baseTextRef.current;
          const sep = base.length > 0 && !/\s$/.test(base) ? ' ' : '';
          handleTextChange(`${base}${sep}${transcript}`);
        },
        onError: (_code, message) => {
          teardownSpeechSession();
          if (!cancelledSpeechRef.current) {
            showToast(message, 'danger');
          }
        },
        onEnd: () => {
          const hadTextChange = textRef.current.trim() !== baseTextRef.current.trim();
          teardownSpeechSession();
          if (!cancelledSpeechRef.current && hadTextChange) {
            triggerLightHaptic();
          }
        },
      });

      if (!result.ok) {
        if (result.needsStandaloneBuild) {
          showToast(result.error);
          inputRef.current?.focus();
        } else {
          showToast(result.error, 'danger');
        }
        return;
      }

      speechSessionRef.current = result.session;
      isListeningRef.current = true;
      listenStartMsRef.current = Date.now();
      setIsOnDeviceMode(result.session.isOnDevice);
      setIsListening(true);
      setListenSeconds(0);
      setShowTagTray(false);
      setShowReminderTray(false);
      setShowMediaTray(false);
      triggerMediumHaptic();

      clearListenTimer();
      listenTimerRef.current = setInterval(() => {
        setListenSeconds(Math.floor((Date.now() - listenStartMsRef.current) / 1000));
      }, 1000);
    };

    const stopVoiceListening = () => {
      if (!isListeningRef.current || !speechSessionRef.current) return;
      triggerSelectionHaptic();
      speechSessionRef.current.stop();
      // Fallback cleanup in case native 'end' event doesn't fire within 1.5s
      setTimeout(() => {
        if (isListeningRef.current) {
          teardownSpeechSession();
        }
      }, 1500);
    };

    const cancelVoiceListening = () => {
      if (!isListeningRef.current || !speechSessionRef.current) return;
      cancelledSpeechRef.current = true;
      speechSessionRef.current.abort();
      teardownSpeechSession();
      handleTextChange(baseTextRef.current);
      triggerLightHaptic();
      showToast(t('已取消本次语音输入', 'Voice input cancelled'));
    };

    const handleSubmit = async () => {
      const trimmed = text.trim();
      if ((!trimmed && pendingImages.length === 0) || submitting) return;

      setSubmitting(true);
      try {
        await createNote(
          trimmed,
          selectedReminder,
          selectedReminder ? repeatRule : 'none',
          pendingImages
        );
        setText('');
        setPendingImages([]);
        setSelectedReminder(null);
        setIsCustomReminder(false);
        setRepeatRule('none');
        setShowTagTray(false);
        setShowReminderTray(false);
        setShowMediaTray(false);
        if (draftSaveTimerRef.current) {
          clearTimeout(draftSaveTimerRef.current);
          draftSaveTimerRef.current = null;
        }
        await saveComposerDraft('');
        Keyboard.dismiss();
        setFocused(false);
        onNoteCreated?.();
      } finally {
        setSubmitting(false);
      }
    };

    const hasDraftPayload = text.trim().length > 0 || pendingImages.length > 0;
    const repeatShort = formatRepeatRuleLabel(repeatRule, resolvedLanguage);

    const handleRightButtonPress = () => {
      if (longPressTriggeredRef.current) {
        longPressTriggeredRef.current = false;
        return;
      }
      if (hasDraftPayload) {
        handleSubmit().catch(() => {});
      } else {
        triggerSelectionHaptic();
        showToast(t('长按说话即可实时转文字，松手结束', 'Hold to dictate live speech-to-text, release to finish'));
      }
    };

    return (
      <View
        style={[
          styles.dock,
          {
            backgroundColor: palette.surfaceElevated,
            borderTopColor: palette.border,
            shadowColor: palette.shadow,
          },
        ]}>
        {/* Live On-Device Streaming Speech Listening Banner */}
        {isListening ? (
          <View
            style={[
              styles.voiceBanner,
              {
                backgroundColor: palette.accentSoft,
                borderColor: palette.accent,
              },
            ]}>
            <View style={styles.voiceBannerLeft}>
              <View style={[styles.recordDot, { backgroundColor: palette.danger }]} />
              <Text style={[styles.voiceBannerText, { color: palette.text }]}>
                {isOnDeviceMode ? t('iOS 离线聆听', 'Offline Listening') : t('正在聆听', 'Listening')}{' '}
                {pad2(Math.floor(listenSeconds / 60))}:{pad2(listenSeconds % 60)} ·{' '}
                {t('松手结束', 'Release to finish')}
              </Text>
            </View>
            <Pressable
              onPress={cancelVoiceListening}
              hitSlop={8}
              style={[styles.voiceCancelBtn, { backgroundColor: palette.surface }]}>
              <Text style={[styles.voiceCancelText, { color: palette.danger }]}>
                {t('取消', 'Cancel')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Pending Image Thumbnails Preview */}
        {pendingImages.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pendingImagesRow}>
            {pendingImages.map((img) => (
              <View key={img.id} style={styles.pendingThumbWrap}>
                <Image
                  source={{ uri: img.localUri }}
                  style={[styles.pendingThumb, { borderColor: palette.border }]}
                />
                <Pressable
                  onPress={() => handleRemovePendingImage(img.id)}
                  hitSlop={6}
                  style={[styles.pendingRemoveBtn, { backgroundColor: palette.danger }]}>
                  <Ionicons name="close" size={11} color="#FFFFFF" />
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : null}

        {/* Attached Reminder Preview Chip */}
        {selectedReminder ? (
          <View style={styles.attachedRow}>
            <Pressable
              onPress={handleOpenCustomPicker}
              style={[styles.attachedChip, { backgroundColor: palette.accentSoft }]}>
              <Ionicons
                name={repeatRule !== 'none' ? 'repeat' : 'notifications'}
                size={13}
                color={palette.accent}
              />
              <Text style={[styles.attachedChipText, { color: palette.accent }]}>
                {formatReminderLabel(selectedReminder.toISOString(), new Date(), resolvedLanguage)}
                {repeatShort ? ` · ${repeatShort}` : ''}
                {t(' 提醒', '')}
              </Text>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  handleClearReminder();
                }}
                hitSlop={8}>
                <Ionicons name="close" size={14} color={palette.accent} />
              </Pressable>
            </Pressable>
          </View>
        ) : null}

        {/* Inline Photo / Camera Tray */}
        {showMediaTray ? (
          <View style={[styles.mediaTray, { borderBottomColor: palette.borderSubtle }]}>
            <Pressable
              onPress={() => handlePickFromLibrary().catch(() => {})}
              style={({ pressed }) => [
                styles.mediaActionBtn,
                {
                  backgroundColor: palette.surfaceSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}>
              <Ionicons name="images-outline" size={16} color={palette.accent} />
              <Text style={[styles.mediaActionText, { color: palette.text }]}>
                {t('从相册选图', 'Photo Library')}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => handleTakePhoto().catch(() => {})}
              style={({ pressed }) => [
                styles.mediaActionBtn,
                {
                  backgroundColor: palette.surfaceSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}>
              <Ionicons name="camera-outline" size={16} color={palette.accent} />
              <Text style={[styles.mediaActionText, { color: palette.text }]}>
                {t('拍一张照片', 'Take Photo')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Inline Quick Reminder (Custom Time first!) + Repeat Tray */}
        {showReminderTray ? (
          <View style={[styles.trayBox, { borderBottomColor: palette.borderSubtle }]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              contentContainerStyle={styles.trayScroll}>
              <Pressable
                onPress={handleOpenCustomPicker}
                style={[
                  styles.trayChip,
                  {
                    backgroundColor: isCustomReminder ? palette.accent : palette.surfaceSubtle,
                    borderWidth: 1,
                    borderColor: isCustomReminder ? palette.accent : palette.border,
                  },
                ]}>
                <Ionicons
                  name="options-outline"
                  size={13}
                  color={isCustomReminder ? palette.accentText : palette.accent}
                />
                <Text
                  style={[
                    styles.trayChipText,
                    {
                      color: isCustomReminder ? palette.accentText : palette.accent,
                      fontWeight: '600',
                    },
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
                      styles.trayChip,
                      {
                        backgroundColor: isSelected ? palette.accent : palette.surfaceSubtle,
                      },
                    ]}>
                    <Ionicons
                      name={preset.icon}
                      size={13}
                      color={isSelected ? palette.accentText : palette.textSecondary}
                    />
                    <Text
                      style={[
                        styles.trayChipText,
                        { color: isSelected ? palette.accentText : palette.text },
                      ]}>
                      {preset.label} {preset.sublabel}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              contentContainerStyle={styles.repeatScroll}>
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
                        const fallback = getQuickReminderPresets(settings, new Date(), resolvedLanguage).find(
                          (p) => p.id === 'tonight'
                        );
                        setSelectedReminder(
                          fallback?.date ?? new Date(Date.now() + 60 * 60 * 1000)
                        );
                        setIsCustomReminder(false);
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

        {/* Inline #Tag Suggestion + Manage Strip */}
        {showTagStrip ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.tagTrayScroll}>
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                Keyboard.dismiss();
                setShowTagTray(false);
                router.push('/tags');
              }}
              style={[
                styles.manageTagChip,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                },
              ]}>
              <Ionicons name="pricetags-outline" size={13} color={palette.accent} />
              <Text style={[styles.manageTagChipText, { color: palette.accent }]}>
                {t('管理标签', 'Manage Tags')}
              </Text>
            </Pressable>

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

        {/* Comfortable Two-Tier Chat Composer: Full-Width Input + Large Touch-Friendly Controls */}
        <View style={styles.composerShell}>
          <View
            style={[
              styles.composerCard,
              {
                backgroundColor: palette.background,
                borderColor: isListening
                  ? palette.danger
                  : focused
                    ? palette.accent
                    : palette.border,
              },
            ]}>
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={handleTextChange}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder=""
              multiline
              maxLength={4000}
              style={[styles.textInput, { color: palette.text }]}
            />

            <View style={styles.composerToolbar}>
              <View style={styles.toolbarLeft}>
                <Pressable
                  onPress={handleToggleTagTray}
                  hitSlop={6}
                  accessibilityLabel={t('标签与管理', 'Tags')}
                  style={({ pressed }) => [
                    styles.toolBtn,
                    {
                      backgroundColor: showTagTray ? palette.tagBg : palette.surfaceSubtle,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.hashText,
                      { color: showTagTray ? palette.tagText : palette.textSecondary },
                    ]}>
                    #
                  </Text>
                  <Text
                    style={[
                      styles.toolBtnLabel,
                      { color: showTagTray ? palette.tagText : palette.textSecondary },
                    ]}>
                    {t('标签', 'Tag')}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleToggleReminderTray}
                  hitSlop={6}
                  accessibilityLabel={t('顺手设提醒', 'Set Reminder')}
                  style={({ pressed }) => [
                    styles.toolBtn,
                    {
                      backgroundColor:
                        showReminderTray || selectedReminder
                          ? palette.accentSoft
                          : palette.surfaceSubtle,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}>
                  <Ionicons
                    name={selectedReminder ? 'notifications' : 'notifications-outline'}
                    size={18}
                    color={
                      showReminderTray || selectedReminder ? palette.accent : palette.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.toolBtnLabel,
                      {
                        color:
                          showReminderTray || selectedReminder
                            ? palette.accent
                            : palette.textSecondary,
                      },
                    ]}>
                    {t('提醒', 'Remind')}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleToggleMediaTray}
                  hitSlop={6}
                  accessibilityLabel={t('添加图片或拍照', 'Attach Photo')}
                  style={({ pressed }) => [
                    styles.toolBtn,
                    {
                      backgroundColor:
                        showMediaTray || pendingImages.length > 0
                          ? palette.accentSoft
                          : palette.surfaceSubtle,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}>
                  <Ionicons
                    name={pendingImages.length > 0 ? 'image' : 'image-outline'}
                    size={18}
                    color={
                      showMediaTray || pendingImages.length > 0
                        ? palette.accent
                        : palette.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.toolBtnLabel,
                      {
                        color:
                          showMediaTray || pendingImages.length > 0
                            ? palette.accent
                            : palette.textSecondary,
                      },
                    ]}>
                    {t('图片', 'Photo')}
                  </Text>
                </Pressable>
              </View>

              {/* Unified Send / Long-Press Native On-Device Voice Button */}
              <Pressable
                onPress={handleRightButtonPress}
                onLongPress={() => startVoiceListening().catch(() => {})}
                onPressOut={() => {
                  if (isListeningRef.current) {
                    stopVoiceListening();
                  }
                }}
                delayLongPress={200}
                hitSlop={8}
                disabled={submitting}
                accessibilityLabel={
                  hasDraftPayload
                    ? t('点按发送，长按离线语音追加', 'Tap to send, hold to append voice')
                    : t('长按说话离线语音转文字', 'Hold to speak for offline voice-to-text')
                }
                style={({ pressed }) => [
                  styles.sendBtn,
                  {
                    backgroundColor: isListening
                      ? palette.danger
                      : hasDraftPayload
                        ? palette.accent
                        : palette.accentSoft,
                    transform: [{ scale: isListening ? 1.1 : pressed ? 0.94 : 1 }],
                  },
                ]}>
                {isListening ? (
                  <Ionicons name="mic" size={22} color="#FFFFFF" />
                ) : hasDraftPayload ? (
                  <Ionicons name="arrow-up" size={22} color={palette.accentText} />
                ) : (
                  <Ionicons name="mic-outline" size={22} color={palette.accent} />
                )}
              </Pressable>
            </View>
          </View>
        </View>

        <CustomDateTimeModal
          visible={customModalOpen}
          initialDate={selectedReminder}
          onCancel={() => setCustomModalOpen(false)}
          onConfirm={handleConfirmCustomDate}
        />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  dock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    paddingBottom: 6,
    ...Platform.select({
      ios: {
        shadowOpacity: 0.08,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: -3 },
      },
      android: {
        elevation: 6,
      },
      default: {
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: -2 },
      },
    }),
  },
  voiceBanner: {
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  voiceBannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recordDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  voiceBannerText: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  voiceCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  voiceCancelText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pendingImagesRow: {
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 8,
  },
  pendingThumbWrap: {
    position: 'relative',
  },
  pendingThumb: {
    width: 56,
    height: 56,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  pendingRemoveBtn: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaTray: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingBottom: 8,
    marginBottom: 8,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  mediaActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: Radii.md,
  },
  mediaActionText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  attachedRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
  attachedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  attachedChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  trayBox: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 8,
    marginBottom: 8,
    gap: 7,
  },
  trayScroll: {
    paddingHorizontal: 14,
    gap: 7,
  },
  trayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  trayChipText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  repeatScroll: {
    paddingHorizontal: 14,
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
  tagTrayScroll: {
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 7,
    alignItems: 'center',
  },
  manageTagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  manageTagChipText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  tagChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  tagChipText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  composerShell: {
    paddingHorizontal: 12,
  },
  composerCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 8,
  },
  textInput: {
    fontSize: 16,
    lineHeight: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    margin: 0,
    minHeight: 36,
    maxHeight: 112,
  },
  composerToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolBtn: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  toolBtnLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  hashText: {
    fontSize: 17,
    fontWeight: '700',
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
