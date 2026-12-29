import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import React from 'react';
import {
  Alert,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import { HighlightedText } from '@/components/HighlightedText';
import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { TRASH_RETENTION_DAYS, type Note } from '@/types';
import { formatRelativeCreatedAt, getRemainingTrashDays } from '@/utils/date';

export default function TrashScreen() {
  const { trashedNotes, palette, t, restoreNote, permanentlyDeleteNote, emptyTrash } = useApp();
  const insets = useSafeAreaInsets();

  const handleEmptyTrash = () => {
    if (trashedNotes.length === 0) return;
    if (Platform.OS === 'web') {
      emptyTrash().catch(() => {});
      return;
    }
    Alert.alert(
      t('清空回收站？', 'Empty Trash?'),
      t(
        `将彻底删除全部 ${trashedNotes.length} 条灵感，操作不可恢复。`,
        `Permanently deletes all ${trashedNotes.length} note${trashedNotes.length > 1 ? 's' : ''}. This cannot be undone.`
      ),
      [
        { text: t('取消', 'Cancel'), style: 'cancel' },
        {
          text: t('全部彻底删除', 'Delete All'),
          style: 'destructive',
          onPress: () => {
            emptyTrash().catch(() => {});
          },
        },
      ]
    );
  };

  const handlePermanentDelete = (note: Note) => {
    if (Platform.OS === 'web') {
      permanentlyDeleteNote(note.id).catch(() => {});
      return;
    }
    Alert.alert(
      t('彻底删除这条灵感？', 'Delete Permanently?'),
      t('彻底删除后将无法恢复。', 'This action cannot be undone.'),
      [
        { text: t('取消', 'Cancel'), style: 'cancel' },
        {
          text: t('彻底删除', 'Delete Forever'),
          style: 'destructive',
          onPress: () => {
            permanentlyDeleteNote(note.id).catch(() => {});
          },
        },
      ]
    );
  };

  const renderItem = ({ item }: { item: Note }) => {
    const remainingDays = item.deletedAt
      ? getRemainingTrashDays(item.deletedAt, TRASH_RETENTION_DAYS)
      : TRASH_RETENTION_DAYS;

    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: palette.surface,
            borderColor: palette.borderSubtle,
          },
        ]}>
        <HighlightedText content={item.content} numberOfLines={4} />

        <View style={styles.metaRow}>
          <View style={styles.metaLeft}>
            <Ionicons name="time-outline" size={13} color={palette.textMuted} />
            <Text style={[styles.metaText, { color: palette.textMuted }]}>
              {remainingDays > 0
                ? t(`还剩 ${remainingDays} 天自动清理`, `${remainingDays}d left before purge`)
                : t('即将自动清理', 'Purging soon')}
            </Text>
          </View>

          {item.deletedAt ? (
            <Text style={[styles.metaText, { color: palette.textMuted }]}>
              {t(`删除于 ${formatRelativeCreatedAt(item.deletedAt)}`, `Deleted ${formatRelativeCreatedAt(item.deletedAt)}`)}
            </Text>
          ) : null}
        </View>

        <View style={[styles.actionsRow, { borderTopColor: palette.borderSubtle }]}>
          <Pressable
            onPress={() => restoreNote(item.id).catch(() => {})}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: palette.successSoft,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <Ionicons name="refresh-outline" size={15} color={palette.success} />
            <Text style={[styles.actionBtnText, { color: palette.success }]}>
              {t('恢复灵感', 'Restore')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => handlePermanentDelete(item)}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: palette.dangerSoft,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <Ionicons name="trash-outline" size={15} color={palette.danger} />
            <Text style={[styles.actionBtnText, { color: palette.danger }]}>
              {t('彻底删除', 'Delete')}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <Stack.Screen
        options={{
          title: t('回收站', 'Trash'),
          headerStyle: { backgroundColor: palette.background },
          headerTintColor: palette.text,
          headerShadowVisible: false,
          headerRight: () =>
            trashedNotes.length > 0 ? (
              <Pressable onPress={handleEmptyTrash} hitSlop={8}>
                <Text style={[styles.clearAllText, { color: palette.danger }]}>
                  {t('清空', 'Empty')}
                </Text>
              </Pressable>
            ) : undefined,
        }}
      />

      {trashedNotes.length > 0 ? (
        <View
          style={[
            styles.noticeBanner,
            {
              backgroundColor: palette.surfaceSubtle,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <Ionicons name="information-circle-outline" size={16} color={palette.textSecondary} />
          <Text style={[styles.noticeText, { color: palette.textSecondary }]}>
            {t(
              `回收站内的灵感将在 ${TRASH_RETENTION_DAYS} 天后自动彻底清理；恢复时若原提醒尚未到期，会自动重新开启推送。`,
              `Notes in Trash are automatically purged after ${TRASH_RETENTION_DAYS} days. Restoring a note also re-enables any pending reminder.`
            )}
          </Text>
        </View>
      ) : null}

      <FlatList
        data={trashedNotes}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom + 24, 32) },
        ]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyState
            icon="trash-bin-outline"
            title={t('回收站空空如也', 'Trash Is Empty')}
            subtitle={t(
              `误删的灵感会先暂存在这里保留 ${TRASH_RETENTION_DAYS} 天，随时可以一键恢复。`,
              `Deleted notes stay here for ${TRASH_RETENTION_DAYS} days so you can restore them anytime.`
            )}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  clearAllText: {
    fontSize: 15,
    fontWeight: '600',
  },
  noticeBanner: {
    marginHorizontal: 16,
    marginTop: 6,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  listContent: {
    paddingTop: 4,
    paddingHorizontal: 16,
    gap: 11,
  },
  card: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 10,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 12,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: Radii.md,
  },
  actionBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
