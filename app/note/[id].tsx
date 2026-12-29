import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import { NoteAttachmentsView } from '@/components/NoteAttachmentsView';
import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { pickImagesFromLibrary, takePhotoAttachment } from '@/services/media';
import {
  formatFullDateTime,
  formatReminderLabel,
  formatRepeatRuleFullLabel,
  formatRepeatRuleLabel,
  isNoteOverdue,
} from '@/utils/date';
import { triggerLightHaptic, triggerSelectionHaptic } from '@/utils/haptics';
import { extractTags } from '@/utils/tags';

export default function NoteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    notes,
    tags,
    settings,
    palette,
    t,
    updateNoteContent,
    updateNoteAttachments,
    togglePin,
    openReminderPicker,
    snoozeNoteReminder,
    toggleReminderComplete,
    stopRepeatAndComplete,
    clearNoteReminder,
    deleteNote,
    showToast,
  } = useApp();
  const insets = useSafeAreaInsets();

  const note = useMemo(() => notes.find((n) => n.id === id) ?? null, [notes, id]);
  const [draft, setDraft] = useState(note?.content ?? '');
  const [saving, setSaving] = useState(false);

  const latestDraftRef = useRef(draft);
  const originalContentRef = useRef(note?.content ?? '');
  const noteIdRef = useRef(note?.id ?? null);
  const deletedRef = useRef(false);

  latestDraftRef.current = draft;
  if (note) {
    originalContentRef.current = note.content;
    noteIdRef.current = note.id;
  }

  useEffect(() => {
    if (note) {
      setDraft(note.content);
    }
  }, [note?.id]);

  // Auto-save unsaved edits when leaving the detail screen so changes are never lost
  useEffect(() => {
    return () => {
      const currentId = noteIdRef.current;
      const trimmed = latestDraftRef.current.trim();
      if (!deletedRef.current && currentId && trimmed && trimmed !== originalContentRef.current.trim()) {
        updateNoteContent(currentId, trimmed).catch(() => {});
      }
    };
  }, [updateNoteContent]);

  const isDirty = note ? draft.trim() !== note.content.trim() : false;
  const parsedTags = useMemo(() => extractTags(draft), [draft]);

  if (!note) {
    return (
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <Stack.Screen options={{ title: t('灵感详情', 'Note Details') }} />
        <EmptyState
          icon="document-text-outline"
          title={t('这条灵感不见了', 'Note Not Found')}
          subtitle={t('它可能已被删除。', 'It may have been deleted.')}
          actionLabel={t('返回收集箱', 'Back to Inbox')}
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const overdue = isNoteOverdue(note);
  const hasReminder = note.reminderStatus !== 'none' && note.reminderAt !== null;
  const repeatShort = formatRepeatRuleLabel(note.repeatRule);
  const repeatFull = formatRepeatRuleFullLabel(note.repeatRule);

  const handleSave = async () => {
    if (!draft.trim() || saving) return;
    setSaving(true);
    try {
      await updateNoteContent(note.id, draft);
      showToast(t('已保存修改', 'Changes saved'), 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleInsertTag = (tagName: string) => {
    triggerSelectionHaptic();
    if (draft.includes(`#${tagName}`)) return;
    const prefix = draft.length > 0 && !/\s$/.test(draft) ? ' ' : '';
    setDraft(`${draft}${prefix}#${tagName} `);
  };

  const handleAddPhotos = async () => {
    const existingImages = note.attachments.filter((a) => a.type === 'image').length;
    const remaining = 4 - existingImages;
    if (remaining <= 0) {
      showToast(t('每条灵感最多附带 4 张图片', 'Up to 4 images per note'));
      return;
    }
    const res = await pickImagesFromLibrary(remaining);
    if (!res.ok && res.error) {
      showToast(res.error, 'danger');
      return;
    }
    if (res.attachments.length > 0) {
      await updateNoteAttachments(note.id, [...note.attachments, ...res.attachments]);
      showToast(t('已添加图片附件', 'Image attached'), 'success');
    }
  };

  const handleTakePhotoDetail = async () => {
    const existingImages = note.attachments.filter((a) => a.type === 'image').length;
    if (existingImages >= 4) {
      showToast(t('每条灵感最多附带 4 张图片', 'Up to 4 images per note'));
      return;
    }
    const res = await takePhotoAttachment();
    if (!res.ok && res.error) {
      showToast(res.error, 'danger');
      return;
    }
    if (res.attachment) {
      await updateNoteAttachments(note.id, [...note.attachments, res.attachment]);
      showToast(t('已添加拍照附件', 'Photo attached'), 'success');
    }
  };

  const handleRemoveAttachment = (attId: string) => {
    const next = note.attachments.filter((a) => a.id !== attId);
    updateNoteAttachments(note.id, next).catch(() => {});
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(draft.trim() || note.content);
    triggerLightHaptic();
    showToast(t('已复制到剪贴板', 'Copied to clipboard'));
  };

  const handleDelete = () => {
    deletedRef.current = true;
    deleteNote(note.id)
      .then(() => {
        router.back();
      })
      .catch(() => {});
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title: t('灵感详情', 'Note Details'),
          headerStyle: { backgroundColor: palette.background },
          headerTintColor: palette.text,
          headerShadowVisible: false,
          headerRight: () =>
            isDirty ? (
              <Pressable
                onPress={handleSave}
                disabled={saving}
                style={({ pressed }) => [
                  styles.headerSaveBtn,
                  {
                    backgroundColor: palette.accent,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}>
                <Text style={styles.headerSaveText}>
                  {saving ? t('保存中', 'Saving') : t('保存', 'Save')}
                </Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => togglePin(note.id)} hitSlop={10}>
                <Ionicons
                  name={note.isPinned ? 'pin' : 'pin-outline'}
                  size={21}
                  color={note.isPinned ? palette.pin : palette.textSecondary}
                />
              </Pressable>
            ),
        }}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 28, 36) },
        ]}
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}>
        {/* Dedicated Reminder Card */}
        <View
          style={[
            styles.reminderCard,
            {
              backgroundColor: palette.surface,
              borderColor: overdue ? palette.dangerSoft : palette.borderSubtle,
            },
          ]}>
          <View style={styles.reminderCardTop}>
            <View style={styles.reminderLeft}>
              <View
                style={[
                  styles.reminderIconBadge,
                  {
                    backgroundColor: !hasReminder
                      ? palette.surfaceSubtle
                      : note.reminderStatus === 'completed'
                        ? palette.successSoft
                        : overdue
                          ? palette.dangerSoft
                          : palette.accentSoft,
                  },
                ]}>
                <Ionicons
                  name={
                    !hasReminder
                      ? 'notifications-outline'
                      : note.reminderStatus === 'completed'
                        ? 'checkmark-circle'
                        : overdue
                          ? 'alarm'
                          : 'notifications'
                  }
                  size={19}
                  color={
                    !hasReminder
                      ? palette.textMuted
                      : note.reminderStatus === 'completed'
                        ? palette.success
                        : overdue
                          ? palette.danger
                          : palette.accent
                  }
                />
              </View>

              <View style={styles.reminderTextWrap}>
                <Text style={[styles.reminderLabel, { color: palette.textSecondary }]}>
                  {!hasReminder
                    ? t('尚未设置提醒', 'No Reminder Set')
                    : note.reminderStatus === 'completed'
                      ? t('已完成提醒', 'Completed')
                      : overdue
                        ? settings.persistentReminderEnabled
                          ? t(
                              `提醒已逾期 · 每 ${settings.persistentReminderIntervalMin} 分钟持续提醒中`,
                              `Overdue · Repeating every ${settings.persistentReminderIntervalMin}m`
                            )
                          : t('提醒已逾期', 'Overdue')
                        : repeatShort
                          ? t(`周期提醒 · ${repeatFull}`, `Repeating · ${repeatFull}`)
                          : t('待触发提醒', 'Scheduled Reminder')}
                </Text>
                <Text
                  style={[
                    styles.reminderTimeValue,
                    {
                      color: !hasReminder
                        ? palette.textMuted
                        : overdue
                          ? palette.danger
                          : palette.text,
                    },
                  ]}>
                  {hasReminder && note.reminderAt
                    ? `${formatReminderLabel(note.reminderAt)}${repeatShort ? ` (${repeatShort})` : ''}`
                    : t('把这条灵感变成定时或周期提醒', 'Turn this idea into a one-time or recurring reminder')}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() => openReminderPicker(note)}
              style={({ pressed }) => [
                styles.reminderActionPill,
                {
                  backgroundColor: palette.accentSoft,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}>
              <Text style={[styles.reminderActionPillText, { color: palette.accent }]}>
                {hasReminder ? t('改期', 'Edit') : t('设提醒', 'Remind')}
              </Text>
            </Pressable>
          </View>

          {hasReminder ? (
            <View style={[styles.reminderCardFooter, { borderTopColor: palette.borderSubtle }]}>
              <Pressable
                onPress={() => toggleReminderComplete(note.id).catch(() => {})}
                style={({ pressed }) => [
                  styles.reminderSubAction,
                  { opacity: pressed ? 0.7 : 1 },
                ]}>
                <Ionicons
                  name={
                    note.reminderStatus === 'completed'
                      ? 'refresh-outline'
                      : 'checkmark-circle-outline'
                  }
                  size={16}
                  color={palette.success}
                />
                <Text style={[styles.reminderSubText, { color: palette.success }]}>
                  {note.reminderStatus === 'completed'
                    ? t('重新激活', 'Reactivate')
                    : note.repeatRule !== 'none'
                      ? t('完成本次', 'Done Today')
                      : t('标记完成', 'Complete')}
                </Text>
              </Pressable>

              {note.reminderStatus === 'pending' ? (
                <>
                  <View style={[styles.dividerVertical, { backgroundColor: palette.borderSubtle }]} />
                  <Pressable
                    onPress={() => snoozeNoteReminder(note.id, 15).catch(() => {})}
                    style={({ pressed }) => [
                      styles.reminderSubAction,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}>
                    <Ionicons name="hourglass-outline" size={16} color={palette.pin} />
                    <Text style={[styles.reminderSubText, { color: palette.pin }]}>
                      {t('推迟15分', 'Snooze 15m')}
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {note.reminderStatus === 'pending' && note.repeatRule !== 'none' ? (
                <>
                  <View style={[styles.dividerVertical, { backgroundColor: palette.borderSubtle }]} />
                  <Pressable
                    onPress={() => stopRepeatAndComplete(note.id).catch(() => {})}
                    style={({ pressed }) => [
                      styles.reminderSubAction,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}>
                    <Ionicons
                      name="stop-circle-outline"
                      size={16}
                      color={palette.textSecondary}
                    />
                    <Text style={[styles.reminderSubText, { color: palette.textSecondary }]}>
                      {t('结束重复', 'End Repeat')}
                    </Text>
                  </Pressable>
                </>
              ) : null}

              <View style={[styles.dividerVertical, { backgroundColor: palette.borderSubtle }]} />

              <Pressable
                onPress={() => clearNoteReminder(note.id).catch(() => {})}
                style={({ pressed }) => [
                  styles.reminderSubAction,
                  { opacity: pressed ? 0.7 : 1 },
                ]}>
                <Ionicons name="notifications-off-outline" size={16} color={palette.danger} />
                <Text style={[styles.reminderSubText, { color: palette.danger }]}>
                  {t('移除提醒', 'Clear')}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Main Editable Content Area */}
        <View
          style={[
            styles.editorCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            textAlignVertical="top"
            placeholder={t('记录灵感正文，输入 #标签 自动归类…', 'Write your note… use #tags to organize')}
            placeholderTextColor={palette.textMuted}
            style={[styles.editorInput, { color: palette.text }]}
          />

          {/* Attachments (Images + Link Cards) */}
          <NoteAttachmentsView
            attachments={note.attachments}
            editable
            onRemoveAttachment={handleRemoveAttachment}
          />

          <View style={styles.attachActionRow}>
            <Pressable
              onPress={() => handleAddPhotos().catch(() => {})}
              style={({ pressed }) => [
                styles.attachSmallBtn,
                { backgroundColor: palette.surfaceSubtle, opacity: pressed ? 0.72 : 1 },
              ]}>
              <Ionicons name="images-outline" size={14} color={palette.textSecondary} />
              <Text style={[styles.attachSmallText, { color: palette.textSecondary }]}>
                {t('加图片', 'Add Photo')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => handleTakePhotoDetail().catch(() => {})}
              style={({ pressed }) => [
                styles.attachSmallBtn,
                { backgroundColor: palette.surfaceSubtle, opacity: pressed ? 0.72 : 1 },
              ]}>
              <Ionicons name="camera-outline" size={14} color={palette.textSecondary} />
              <Text style={[styles.attachSmallText, { color: palette.textSecondary }]}>
                {t('拍照', 'Camera')}
              </Text>
            </Pressable>
          </View>

          {/* Parsed tags inside this note */}
          {parsedTags.length > 0 ? (
            <View style={[styles.parsedTagsRow, { borderTopColor: palette.borderSubtle }]}>
              {parsedTags.map((tag) => (
                <View key={tag} style={[styles.tagBadge, { backgroundColor: palette.tagBg }]}>
                  <Text style={[styles.tagBadgeText, { color: palette.tagText }]}>#{tag}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {/* Quick insert existing tags */}
        {tags.length > 0 ? (
          <View style={styles.tagHelperSection}>
            <Text style={[styles.sectionMicroLabel, { color: palette.textMuted }]}>
              {t('点击快速插入已有标签', 'Tap to insert existing tags')}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tagHelperRow}>
              {tags.slice(0, 12).map((tItem) => {
                const alreadyIn = parsedTags.includes(tItem.name);
                return (
                  <Pressable
                    key={tItem.id}
                    onPress={() => handleInsertTag(tItem.name)}
                    disabled={alreadyIn}
                    style={[
                      styles.helperChip,
                      {
                        backgroundColor: alreadyIn ? palette.surfaceSubtle : palette.surface,
                        borderColor: palette.borderSubtle,
                        opacity: alreadyIn ? 0.45 : 1,
                      },
                    ]}>
                    <Text style={[styles.helperChipText, { color: palette.textSecondary }]}>
                      +#{tItem.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Metadata & Bottom Actions */}
        <View
          style={[
            styles.metaCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <View style={styles.metaLine}>
            <Text style={[styles.metaKey, { color: palette.textMuted }]}>{t('创建于', 'Created')}</Text>
            <Text style={[styles.metaVal, { color: palette.textSecondary }]}>
              {formatFullDateTime(note.createdAt)}
            </Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={[styles.metaKey, { color: palette.textMuted }]}>{t('最后更新', 'Updated')}</Text>
            <Text style={[styles.metaVal, { color: palette.textSecondary }]}>
              {formatFullDateTime(note.updatedAt)}
            </Text>
          </View>
          <View style={styles.metaLine}>
            <Text style={[styles.metaKey, { color: palette.textMuted }]}>{t('字数统计', 'Characters')}</Text>
            <Text style={[styles.metaVal, { color: palette.textSecondary }]}>
              {t(`${draft.trim().length} 字`, `${draft.trim().length}`)}
            </Text>
          </View>
        </View>

        <View style={styles.bottomActionsRow}>
          <Pressable
            onPress={handleCopy}
            style={({ pressed }) => [
              styles.footerBtn,
              {
                backgroundColor: palette.surface,
                borderColor: palette.borderSubtle,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <Ionicons name="copy-outline" size={17} color={palette.text} />
            <Text style={[styles.footerBtnText, { color: palette.text }]}>
              {t('复制全文', 'Copy')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => togglePin(note.id).catch(() => {})}
            style={({ pressed }) => [
              styles.footerBtn,
              {
                backgroundColor: note.isPinned ? palette.pinSoft : palette.surface,
                borderColor: palette.borderSubtle,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <Ionicons
              name={note.isPinned ? 'pin' : 'pin-outline'}
              size={17}
              color={note.isPinned ? palette.pin : palette.text}
            />
            <Text
              style={[
                styles.footerBtnText,
                { color: note.isPinned ? palette.pin : palette.text },
              ]}>
              {note.isPinned ? t('取消置顶', 'Unpin') : t('置顶', 'Pin')}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleDelete}
            style={({ pressed }) => [
              styles.footerBtn,
              {
                backgroundColor: palette.dangerSoft,
                borderColor: palette.dangerSoft,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <Ionicons name="trash-outline" size={17} color={palette.danger} />
            <Text style={[styles.footerBtnText, { color: palette.danger }]}>
              {t('删除', 'Delete')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerSaveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  headerSaveText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 14,
  },
  reminderCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  reminderCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    gap: 10,
  },
  reminderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  reminderIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reminderTextWrap: {
    flex: 1,
    gap: 2,
  },
  reminderLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  reminderTimeValue: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  reminderActionPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  reminderActionPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  reminderCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  reminderSubAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
  },
  reminderSubText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  dividerVertical: {
    width: StyleSheet.hairlineWidth,
    height: 22,
  },
  editorCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
  },
  editorInput: {
    minHeight: 160,
    fontSize: 16.5,
    lineHeight: 26,
  },
  attachActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  attachSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  attachSmallText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  parsedTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tagBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  tagBadgeText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  tagHelperSection: {
    gap: 8,
  },
  sectionMicroLabel: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 4,
  },
  tagHelperRow: {
    gap: 8,
  },
  helperChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  helperChipText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  metaCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  metaLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaKey: {
    fontSize: 12.5,
  },
  metaVal: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  bottomActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  footerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  footerBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
