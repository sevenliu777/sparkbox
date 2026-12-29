import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { HighlightedText } from '@/components/HighlightedText';
import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { Note } from '@/types';
import { formatReminderLabel, formatRepeatRuleLabel, isNoteOverdue } from '@/utils/date';

interface ReminderCardProps {
  note: Note;
  onPress: () => void;
}

export function ReminderCard({ note, onPress }: ReminderCardProps) {
  const { palette, resolvedLanguage, t, toggleReminderComplete, openReminderPicker } = useApp();
  const completed = note.reminderStatus === 'completed';
  const overdue = isNoteOverdue(note);
  const repeatShort = formatRepeatRuleLabel(note.repeatRule, resolvedLanguage);

  const timeColor = completed
    ? palette.textMuted
    : overdue
      ? palette.danger
      : palette.accent;

  const timeBg = completed
    ? palette.surfaceSubtle
    : overdue
      ? palette.dangerSoft
      : palette.accentSoft;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: overdue && !completed ? palette.dangerSoft : palette.borderSubtle,
          shadowColor: palette.shadow,
          opacity: pressed ? 0.9 : completed ? 0.72 : 1,
        },
      ]}>
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          toggleReminderComplete(note.id).catch(() => {});
        }}
        hitSlop={12}
        accessibilityLabel={completed ? t('取消完成', 'Mark Incomplete') : t('标记完成', 'Mark Complete')}
        style={styles.checkboxHit}>
        <View
          style={[
            styles.checkbox,
            {
              borderColor: completed
                ? palette.success
                : overdue
                  ? palette.danger
                  : palette.border,
              backgroundColor: completed ? palette.success : 'transparent',
            },
          ]}>
          {completed ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
        </View>
      </Pressable>

      <View style={styles.body}>
        <HighlightedText
          content={note.content}
          numberOfLines={2}
          style={[
            styles.contentText,
            completed && {
              color: palette.textMuted,
              textDecorationLine: 'line-through',
            },
          ]}
        />

        <View style={styles.footerRow}>
          {note.reminderAt ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                openReminderPicker(note);
              }}
              hitSlop={6}
              style={[styles.timeChip, { backgroundColor: timeBg }]}>
              <Ionicons
                name={overdue && !completed ? 'alarm-outline' : 'notifications-outline'}
                size={12}
                color={timeColor}
              />
              <Text style={[styles.timeText, { color: timeColor }]}>
                {formatReminderLabel(note.reminderAt, new Date(), resolvedLanguage)}
              </Text>
            </Pressable>
          ) : null}

          {repeatShort ? (
            <View
              style={[
                styles.repeatChip,
                {
                  backgroundColor: completed ? palette.surfaceSubtle : palette.pinSoft,
                },
              ]}>
              <Ionicons
                name="repeat"
                size={11}
                color={completed ? palette.textMuted : palette.pin}
              />
              <Text
                style={[
                  styles.repeatText,
                  { color: completed ? palette.textMuted : palette.pin },
                ]}>
                {repeatShort}
              </Text>
            </View>
          ) : null}

          {note.tags.length > 0 ? (
            <Text style={[styles.tagSummary, { color: palette.textMuted }]} numberOfLines={1}>
              {note.tags.slice(0, 2).map((t) => `#${t}`).join(' ')}
            </Text>
          ) : null}
        </View>
      </View>

      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          openReminderPicker(note);
        }}
        hitSlop={10}
        style={styles.rescheduleIcon}>
        <Ionicons name="ellipsis-horizontal" size={18} color={palette.textMuted} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 9,
    borderRadius: Radii.lg,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    ...Platform.select({
      ios: {
        shadowOpacity: 0.04,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
      android: {
        elevation: 1,
      },
      default: {
        shadowOpacity: 0.04,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  checkboxHit: {
    paddingTop: 2,
  },
  checkbox: {
    width: 23,
    height: 23,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 8,
  },
  contentText: {
    fontSize: 15,
    lineHeight: 22,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  timeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  repeatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  repeatText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  tagSummary: {
    fontSize: 12,
    flexShrink: 1,
  },
  rescheduleIcon: {
    paddingTop: 2,
    paddingLeft: 4,
  },
});
