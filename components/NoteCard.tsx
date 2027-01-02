import { Ionicons } from '@expo/vector-icons';
import React, { memo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { HighlightedText } from '@/components/HighlightedText';
import { NoteAttachmentsView } from '@/components/NoteAttachmentsView';
import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { Note } from '@/types';
import {
  formatRelativeCreatedAt,
  formatReminderLabel,
  formatRepeatRuleLabel,
  isNoteOverdue,
} from '@/utils/date';

interface NoteCardProps {
  note: Note;
  searchQuery?: string;
  onPress: (noteId: string) => void;
  onTagPress?: (tag: string) => void;
}

export const NoteCard = memo(function NoteCard({
  note,
  searchQuery,
  onPress,
  onTagPress,
}: NoteCardProps) {
  const { palette, resolvedLanguage, t, openReminderPicker, togglePin, toggleReminderComplete, deleteNote } = useApp();
  const swipeRef = useRef<SwipeableMethods>(null);
  const [expanded, setExpanded] = useState(false);

  const overdue = isNoteOverdue(note);
  const repeatShort = formatRepeatRuleLabel(note.repeatRule, resolvedLanguage);
  const isLongNote = note.content.length > 150 || note.content.split('\n').length > 5;

  const hasReminder = Boolean(note.reminderAt && note.reminderStatus !== 'none');
  const isCompletedReminder = note.reminderStatus === 'completed';

  const handleSwipeDelete = () => {
    swipeRef.current?.close();
    // Soft-delete immediately into 30-day Trash with an instant "Undo" Toast
    deleteNote(note.id).catch(() => {});
  };

  const handleSwipeToggleComplete = () => {
    swipeRef.current?.close();
    toggleReminderComplete(note.id).catch(() => {});
  };

  const handleSwipePin = () => {
    swipeRef.current?.close();
    togglePin(note.id).catch(() => {});
  };

  const renderLeftActions = () => (
    <View style={styles.leftActionWrap}>
      <Pressable
        onPress={handleSwipePin}
        style={({ pressed }) => [
          styles.swipeActionBtn,
          {
            backgroundColor: palette.pin,
            opacity: pressed ? 0.85 : 1,
          },
        ]}>
        <Ionicons name={note.isPinned ? 'pin-outline' : 'pin'} size={20} color="#FFFFFF" />
        <Text style={styles.swipeActionText}>
          {note.isPinned ? t('取消置顶', 'Unpin') : t('置顶', 'Pin')}
        </Text>
      </Pressable>
    </View>
  );

  const renderRightActions = () => (
    <View style={styles.rightActionWrap}>
      {hasReminder ? (
        <Pressable
          onPress={handleSwipeToggleComplete}
          style={({ pressed }) => [
            styles.swipeActionBtn,
            {
              backgroundColor: isCompletedReminder ? palette.textSecondary : palette.success,
              opacity: pressed ? 0.85 : 1,
            },
          ]}>
          <Ionicons
            name={isCompletedReminder ? 'refresh-outline' : 'checkmark-circle-outline'}
            size={20}
            color="#FFFFFF"
          />
          <Text style={styles.swipeActionText}>
            {isCompletedReminder
              ? t('取消完成', 'Reopen')
              : note.repeatRule !== 'none'
                ? t('完成本次', 'Done')
                : t('已完成', 'Done')}
          </Text>
        </Pressable>
      ) : null}

      <Pressable
        onPress={handleSwipeDelete}
        style={({ pressed }) => [
          styles.swipeActionBtn,
          {
            backgroundColor: palette.danger,
            opacity: pressed ? 0.85 : 1,
          },
        ]}>
        <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
        <Text style={styles.swipeActionText}>{t('删除', 'Delete')}</Text>
      </Pressable>
    </View>
  );

  const reminderPillStyle = (() => {
    if (note.reminderStatus === 'completed') {
      return {
        bg: palette.surfaceSubtle,
        fg: palette.textMuted,
        icon: 'checkmark-circle' as const,
      };
    }
    if (overdue) {
      return {
        bg: palette.dangerSoft,
        fg: palette.danger,
        icon: 'alarm-outline' as const,
      };
    }
    return {
      bg: palette.accentSoft,
      fg: palette.accent,
      icon: 'notifications-outline' as const,
    };
  })();

  const cardInner = (
    <Pressable
      onPress={() => onPress(note.id)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: note.isPinned ? palette.pin : palette.borderSubtle,
          borderLeftWidth: note.isPinned ? 3.5 : 1,
          shadowColor: palette.shadow,
          opacity: pressed ? 0.92 : 1,
        },
      ]}>
      {note.isPinned ? (
        <View style={styles.pinHeaderRow}>
          <View style={[styles.pinBadge, { backgroundColor: palette.pinSoft }]}>
            <Ionicons name="pin" size={11} color={palette.pin} />
            <Text style={[styles.pinText, { color: palette.pin }]}>{t('已置顶', 'Pinned')}</Text>
          </View>
        </View>
      ) : null}

      {note.content.trim().length > 0 ? (
        <HighlightedText
          content={note.content}
          searchQuery={searchQuery}
          numberOfLines={expanded ? undefined : 5}
          onTagPress={onTagPress}
        />
      ) : null}

      <NoteAttachmentsView attachments={note.attachments} compact />

      {isLongNote ? (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            setExpanded((prev) => !prev);
          }}
          hitSlop={6}
          style={styles.expandBtn}>
          <Text style={[styles.expandText, { color: palette.accent }]}>
            {expanded ? t('收起', 'Show less') : t('展开全文', 'Show more')}
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.metaRow}>
        <Text style={[styles.timestamp, { color: palette.textMuted }]}>
          {formatRelativeCreatedAt(note.createdAt, new Date(), resolvedLanguage)}
        </Text>

        <View style={styles.metaActions}>
          {note.reminderAt && note.reminderStatus !== 'none' ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                openReminderPicker(note);
              }}
              onLongPress={(e) => {
                e.stopPropagation();
                toggleReminderComplete(note.id).catch(() => {});
              }}
              hitSlop={6}
              style={({ pressed }) => [
                styles.reminderPill,
                {
                  backgroundColor: reminderPillStyle.bg,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}>
              <Ionicons
                name={
                  note.reminderStatus !== 'completed' && repeatShort
                    ? 'repeat'
                    : reminderPillStyle.icon
                }
                size={13}
                color={reminderPillStyle.fg}
              />
              <Text
                style={[
                  styles.reminderPillText,
                  {
                    color: reminderPillStyle.fg,
                    textDecorationLine:
                      note.reminderStatus === 'completed' ? 'line-through' : 'none',
                  },
                ]}>
                {overdue ? t('已逾期 · ', 'Overdue · ') : ''}
                {formatReminderLabel(note.reminderAt, new Date(), resolvedLanguage)}
                {repeatShort ? ` · ${repeatShort}` : ''}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                openReminderPicker(note);
              }}
              hitSlop={10}
              style={({ pressed }) => [
                styles.quickBellBtn,
                {
                  backgroundColor: palette.surfaceSubtle,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}>
              <Ionicons name="notifications-outline" size={14} color={palette.textSecondary} />
              <Text style={[styles.quickBellText, { color: palette.textSecondary }]}>
                {t('设提醒', 'Remind')}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );

  // On web, swipe gestures conflict with trackpad scrolling; card already exposes one-tap reminder & detail view
  if (Platform.OS === 'web') {
    return <View style={styles.outerWrap}>{cardInner}</View>;
  }

  return (
    <View style={styles.outerWrap}>
      <ReanimatedSwipeable
        ref={swipeRef}
        friction={2}
        leftThreshold={44}
        rightThreshold={44}
        overshootLeft={false}
        overshootRight={false}
        renderLeftActions={renderLeftActions}
        renderRightActions={renderRightActions}>
        {cardInner}
      </ReanimatedSwipeable>
    </View>
  );
});

const styles = StyleSheet.create({
  outerWrap: {
    marginHorizontal: 16,
    marginBottom: 11,
  },
  card: {
    borderRadius: Radii.lg,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowOpacity: 0.045,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
      },
      android: {
        elevation: 1,
      },
      default: {
        shadowOpacity: 0.04,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  pinHeaderRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  pinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  pinText: {
    fontSize: 11,
    fontWeight: '600',
  },
  expandBtn: {
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  expandText: {
    fontSize: 13,
    fontWeight: '500',
  },
  metaRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  timestamp: {
    fontSize: 12,
    fontWeight: '400',
  },
  metaActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reminderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  reminderPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  quickBellBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  quickBellText: {
    fontSize: 12,
    fontWeight: '500',
  },
  leftActionWrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingRight: 8,
  },
  rightActionWrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingLeft: 8,
    gap: 6,
  },
  swipeActionBtn: {
    width: 72,
    borderRadius: Radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  swipeActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
});
