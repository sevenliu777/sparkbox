import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import {
  InlineChatComposer,
  type InlineChatComposerHandle,
} from '@/components/InlineChatComposer';
import { ManualSortNoteList } from '@/components/ManualSortNoteList';
import { NoteCard } from '@/components/NoteCard';
import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { InboxFilter, Note } from '@/types';
import { triggerSelectionHaptic } from '@/utils/haptics';

export default function InboxScreen() {
  const {
    notes,
    tags,
    settings,
    palette,
    t,
    cloudUserEmail,
    syncState,
    composerFocusToken,
    triggerSync,
    refreshData,
    updateSettings,
    reorderNoteInList,
    showToast,
  } = useApp();
  const insets = useSafeAreaInsets();

  const listRef = useRef<FlatList<Note>>(null);
  const composerRef = useRef<InlineChatComposerHandle>(null);

  const [filter, setFilter] = useState<InboxFilter>({ type: 'all' });
  const [refreshing, setRefreshing] = useState(false);

  // If the currently selected tag was deleted or renamed in Tag Management, smoothly reset to All
  useEffect(() => {
    if (filter.type === 'tag' && !tags.some((t) => t.name === filter.tag)) {
      setFilter({ type: 'all' });
    }
  }, [filter, tags]);

  // Auto-focus bottom chat composer when deep-linked via Lock Screen / Home Screen Widget
  useEffect(() => {
    if (composerFocusToken === 0) return;
    const timer = setTimeout(() => {
      composerRef.current?.focusWithTag();
    }, 140);
    return () => clearTimeout(timer);
  }, [composerFocusToken]);

  const pendingReminderCount = useMemo(
    () => notes.filter((n) => n.reminderStatus === 'pending').length,
    [notes]
  );

  const pinnedCount = useMemo(() => notes.filter((n) => n.isPinned).length, [notes]);

  const isManualSort = settings.noteSortMode === 'manual';

  const handleToggleSortMode = useCallback(() => {
    const nextMode = isManualSort ? 'time' : 'manual';
    triggerSelectionHaptic();
    updateSettings({ noteSortMode: nextMode }).catch(() => {});
    showToast(
      nextMode === 'manual'
        ? t('已切换至手动排序：长按卡片 0.2 秒上下拖动', 'Manual sort enabled: hold a card 0.2s to drag')
        : t('已切回按时间排序（含置顶）', 'Switched back to chronological sort (pinned first)')
    );
  }, [isManualSort, updateSettings, showToast, t]);

  const filteredNotes = useMemo(() => {
    let list: Note[];
    switch (filter.type) {
      case 'all':
        list = notes;
        break;
      case 'with_reminder':
        list = notes.filter((n) => n.reminderStatus === 'pending');
        break;
      case 'pinned':
        list = notes.filter((n) => n.isPinned);
        break;
      case 'tag':
        list = notes.filter((n) => n.tags.includes(filter.tag));
        break;
    }

    if (isManualSort) {
      return [...list].sort((a, b) =>
        a.sortOrder !== b.sortOrder
          ? a.sortOrder - b.sortOrder
          : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    return list;
  }, [notes, filter, isManualSort]);

  const handleSelectFilter = (next: InboxFilter) => {
    triggerSelectionHaptic();
    setFilter(next);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleTagPressFromCard = useCallback((tag: string) => {
    triggerSelectionHaptic();
    setFilter((prev) =>
      prev.type === 'tag' && prev.tag === tag ? { type: 'all' } : { type: 'tag', tag }
    );
  }, []);

  const handleOpenNote = useCallback((id: string) => {
    router.push({ pathname: '/note/[id]', params: { id } });
  }, []);

  const activeInitialTag = filter.type === 'tag' ? filter.tag : undefined;

  const renderItem = useCallback(
    ({ item }: { item: Note }) => (
      <NoteCard
        note={item}
        onPress={handleOpenNote}
        onTagPress={handleTagPressFromCard}
      />
    ),
    [handleOpenNote, handleTagPressFromCard]
  );

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}>
      {/* Compact Top Utility Header (No large title -> more reading space) */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top + 2, 10),
            backgroundColor: palette.background,
          },
        ]}>
        <View style={styles.headerLeft}>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {t(
              `共 ${notes.length} 纸灵感${pendingReminderCount > 0 ? ` · ${pendingReminderCount} 项待提醒` : ''}`,
              `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}${pendingReminderCount > 0 ? ` · ${pendingReminderCount} due` : ''}`
            )}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {cloudUserEmail ? (
            <Pressable
              onPress={() => triggerSync(true).catch(() => {})}
              hitSlop={8}
              accessibilityLabel={t('立即云同步', 'Sync Now')}
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: palette.surface,
                  borderColor:
                    syncState === 'error' ? palette.danger : palette.borderSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}>
              <Ionicons
                name={
                  syncState === 'syncing'
                    ? 'sync'
                    : syncState === 'error'
                      ? 'cloud-offline-outline'
                      : 'cloud-done-outline'
                }
                size={18}
                color={
                  syncState === 'error'
                    ? palette.danger
                    : syncState === 'syncing'
                      ? palette.accent
                      : palette.success
                }
              />
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleToggleSortMode}
            hitSlop={8}
            accessibilityLabel={
              isManualSort ? t('切回按时间排序', 'Sort by Time') : t('切换到手动排序', 'Manual Sort')
            }
            style={({ pressed }) => [
              isManualSort ? styles.sortActivePill : styles.iconBtn,
              {
                backgroundColor: isManualSort ? palette.accentSoft : palette.surface,
                borderColor: isManualSort ? palette.accent : palette.borderSubtle,
                opacity: pressed ? 0.72 : 1,
              },
            ]}>
            <Ionicons
              name="swap-vertical-outline"
              size={17}
              color={isManualSort ? palette.accent : palette.text}
            />
            {isManualSort ? (
              <Text style={[styles.sortActiveText, { color: palette.accent }]}>
                {t('手动', 'Manual')}
              </Text>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => router.push('/search')}
            hitSlop={8}
            accessibilityLabel={t('搜索与标签', 'Search & Tags')}
            style={({ pressed }) => [
              styles.iconBtn,
              {
                backgroundColor: palette.surface,
                borderColor: palette.borderSubtle,
                opacity: pressed ? 0.72 : 1,
              },
            ]}>
            <Ionicons name="search-outline" size={19} color={palette.text} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/settings')}
            hitSlop={8}
            accessibilityLabel={t('设置', 'Settings')}
            style={({ pressed }) => [
              styles.iconBtn,
              {
                backgroundColor: palette.surface,
                borderColor: palette.borderSubtle,
                opacity: pressed ? 0.72 : 1,
              },
            ]}>
            <Ionicons name="settings-outline" size={19} color={palette.text} />
          </Pressable>
        </View>
      </View>

      {/* Horizontal Filter Strip + Fixed Tag Management Button */}
      <View style={[styles.filterBarWrap, { borderBottomColor: palette.borderSubtle }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filterBarContent}>
          <FilterPill
            label={t('全部', 'All')}
            active={filter.type === 'all'}
            onPress={() => handleSelectFilter({ type: 'all' })}
          />
          <FilterPill
            label={
              pendingReminderCount > 0
                ? t(`待提醒 ${pendingReminderCount}`, `Reminders ${pendingReminderCount}`)
                : t('待提醒', 'Reminders')
            }
            icon="notifications-outline"
            active={filter.type === 'with_reminder'}
            onPress={() => handleSelectFilter({ type: 'with_reminder' })}
          />
          {pinnedCount > 0 ? (
            <FilterPill
              label={t('已置顶', 'Pinned')}
              icon="pin-outline"
              active={filter.type === 'pinned'}
              onPress={() => handleSelectFilter({ type: 'pinned' })}
            />
          ) : null}

          {tags.map((tag) => (
            <FilterPill
              key={tag.id}
              label={`#${tag.name}`}
              count={tag.count}
              active={filter.type === 'tag' && filter.tag === tag.name}
              onPress={() => handleSelectFilter({ type: 'tag', tag: tag.name })}
            />
          ))}
        </ScrollView>

        <Pressable
          onPress={() => {
            triggerSelectionHaptic();
            router.push('/tags');
          }}
          hitSlop={6}
          accessibilityLabel={t('管理标签', 'Manage Tags')}
          style={({ pressed }) => [
            styles.manageTagsBtn,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              opacity: pressed ? 0.72 : 1,
            },
          ]}>
          <Ionicons name="pricetags-outline" size={14} color={palette.accent} />
          <Text style={[styles.manageTagsText, { color: palette.accent }]}>
            {t('管理', 'Tags')}
          </Text>
        </Pressable>
      </View>

      {/* Subtle Hint Banner in Manual Sort Mode */}
      {isManualSort ? (
        <View
          style={[
            styles.manualHintBar,
            {
              backgroundColor: palette.accentSoft,
              borderBottomColor: palette.borderSubtle,
            },
          ]}>
          <View style={styles.manualHintLeft}>
            <Ionicons name="hand-left-outline" size={14} color={palette.accent} />
            <Text style={[styles.manualHintText, { color: palette.accent }]}>
              {t('手动排序中 · 长按卡片上下拖动', 'Manual sort · Hold any card to drag')}
            </Text>
          </View>
          <Pressable
            onPress={handleToggleSortMode}
            hitSlop={8}
            style={[styles.backToTimeBtn, { backgroundColor: palette.surface }]}>
            <Text style={[styles.backToTimeText, { color: palette.accent }]}>
              {t('切回按时间', 'By Time')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Notes Timeline (Time Mode = Fast Virtualized FlatList; Manual Mode = Drag-to-Reorder) */}
      {isManualSort ? (
        <ManualSortNoteList
          notes={filteredNotes}
          refreshing={refreshing}
          onRefresh={handleRefresh}
          onOpenNote={handleOpenNote}
          onTagPress={handleTagPressFromCard}
          onCommitReorder={(subset, from, to) => {
            reorderNoteInList(subset, from, to).catch(() => {});
          }}
          emptyComponent={
            filter.type === 'all' ? (
              <EmptyState
                icon="book-outline"
                title={t('书页尚且空白', 'Blank Book Page')}
                subtitle={t(
                  '直接在底部输入框落笔，随手记下脑海里的灵感碎片，需要行动时再一键转为提醒。',
                  'Capture fleeting thoughts in the bottom bar and turn actionable ones into reminders in one tap.'
                )}
                actionLabel={t('立即开始记录', 'Start Capturing')}
                onAction={() => composerRef.current?.focusWithTag()}
              />
            ) : (
              <EmptyState
                icon="filter-outline"
                title={t('当前筛选下暂无内容', 'Nothing Matches This Filter')}
                subtitle={
                  filter.type === 'tag'
                    ? t(
                        `标签 #${filter.tag} 下还没有记录，可以直接带着这个标签写一条。`,
                        `No notes tagged #${filter.tag} yet. Capture one with this tag right away.`
                      )
                    : t(
                        '换个筛选条件看看，或在下方随手记下一条新灵感。',
                        'Try another filter or jot down a new idea below.'
                      )
                }
                actionLabel={
                  filter.type === 'tag'
                    ? t(`在 #${filter.tag} 下记录`, `Capture with #${filter.tag}`)
                    : t('查看全部灵感', 'View All Notes')
                }
                onAction={() =>
                  filter.type === 'tag'
                    ? composerRef.current?.focusWithTag(filter.tag)
                    : handleSelectFilter({ type: 'all' })
                }
              />
            )
          }
        />
      ) : (
        <FlatList
          ref={listRef}
          data={filteredNotes}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={palette.accent}
            />
          }
          ListEmptyComponent={
            filter.type === 'all' ? (
              <EmptyState
                icon="book-outline"
                title={t('书页尚且空白', 'Blank Book Page')}
                subtitle={t(
                  '直接在底部输入框落笔，随手记下脑海里的灵感碎片，需要行动时再一键转为提醒。',
                  'Capture fleeting thoughts in the bottom bar and turn actionable ones into reminders in one tap.'
                )}
                actionLabel={t('立即开始记录', 'Start Capturing')}
                onAction={() => composerRef.current?.focusWithTag()}
              />
            ) : (
              <EmptyState
                icon="filter-outline"
                title={t('当前筛选下暂无内容', 'Nothing Matches This Filter')}
                subtitle={
                  filter.type === 'tag'
                    ? t(
                        `标签 #${filter.tag} 下还没有记录，可以直接带着这个标签写一条。`,
                        `No notes tagged #${filter.tag} yet. Capture one with this tag right away.`
                      )
                    : t(
                        '换个筛选条件看看，或在下方随手记下一条新灵感。',
                        'Try another filter or jot down a new idea below.'
                      )
                }
                actionLabel={
                  filter.type === 'tag'
                    ? t(`在 #${filter.tag} 下记录`, `Capture with #${filter.tag}`)
                    : t('查看全部灵感', 'View All Notes')
                }
                onAction={() =>
                  filter.type === 'tag'
                    ? composerRef.current?.focusWithTag(filter.tag)
                    : handleSelectFilter({ type: 'all' })
                }
              />
            )
          }
        />
      )}

      {/* Persistent Chat-Style Bottom Input Bar */}
      <InlineChatComposer
        ref={composerRef}
        activeTag={activeInitialTag}
        onNoteCreated={() => {
          listRef.current?.scrollToOffset({ offset: 0, animated: true });
        }}
      />
    </KeyboardAvoidingView>
  );
}

interface FilterPillProps {
  label: string;
  count?: number;
  icon?: keyof typeof Ionicons.glyphMap;
  active: boolean;
  onPress: () => void;
}

function FilterPill({ label, count, icon, active, onPress }: FilterPillProps) {
  const { palette } = useApp();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: active ? palette.text : palette.surface,
          borderColor: active ? palette.text : palette.borderSubtle,
          opacity: pressed ? 0.78 : 1,
        },
      ]}>
      {icon ? (
        <Ionicons
          name={icon}
          size={13}
          color={active ? palette.background : palette.textSecondary}
        />
      ) : null}
      <Text
        style={[
          styles.pillText,
          { color: active ? palette.background : palette.textSecondary },
        ]}>
        {label}
      </Text>
      {typeof count === 'number' ? (
        <Text
          style={[
            styles.pillCount,
            { color: active ? palette.background : palette.textMuted },
          ]}>
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortActivePill: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  sortActiveText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  manualHintBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  manualHintLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  manualHintText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  backToTimeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  backToTimeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  filterBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 8,
    paddingRight: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  filterScroll: {
    flex: 1,
  },
  filterBarContent: {
    paddingLeft: 16,
    paddingRight: 10,
    gap: 8,
  },
  manageTagsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: Radii.pill,
    borderWidth: 1,
    marginLeft: 6,
  },
  manageTagsText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 6.5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  pillCount: {
    fontSize: 11.5,
    fontWeight: '500',
    opacity: 0.8,
  },
  listContent: {
    paddingTop: 10,
    paddingBottom: 14,
  },
});
