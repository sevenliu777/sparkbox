import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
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

import { EmptyState } from '@/components/EmptyState';
import { NoteCard } from '@/components/NoteCard';
import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { Note, TagWithCount } from '@/types';
import { triggerSelectionHaptic } from '@/utils/haptics';

export default function SearchScreen() {
  const { tag: initialTagParam } = useLocalSearchParams<{ tag?: string }>();
  const { notes, tags, palette, t, renameTag, removeTag, showToast } = useApp();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(
    typeof initialTagParam === 'string' && initialTagParam.length > 0 ? initialTagParam : null
  );
  const [untaggedOnly, setUntaggedOnly] = useState(false);

  useEffect(() => {
    if (typeof initialTagParam === 'string' && initialTagParam.length > 0) {
      setSelectedTag(initialTagParam);
      setUntaggedOnly(false);
    }
  }, [initialTagParam]);

  // Tag rename modal state
  const [renamingTag, setRenamingTag] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  const untaggedCount = useMemo(() => notes.filter((n) => n.tags.length === 0).length, [notes]);

  const isSearching = query.trim().length > 0 || selectedTag !== null || untaggedOnly;

  const matchedNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((note) => {
      if (selectedTag && !note.tags.includes(selectedTag)) return false;
      if (untaggedOnly && note.tags.length > 0) return false;
      if (!q) return true;
      return (
        note.content.toLowerCase().includes(q) ||
        note.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, query, selectedTag, untaggedOnly]);

  const handleOpenRename = (tag: TagWithCount) => {
    triggerSelectionHaptic();
    setRenamingTag(tag.name);
    setRenameDraft(tag.name);
    setRenameError(null);
  };

  const handleConfirmRename = async () => {
    if (!renamingTag) return;
    const res = await renameTag(renamingTag, renameDraft);
    if (!res.ok) {
      setRenameError(res.error ?? t('标签名无效', 'Invalid tag name'));
      return;
    }
    if (selectedTag === renamingTag) {
      setSelectedTag(renameDraft.trim().replace(/^#+/, ''));
    }
    setRenamingTag(null);
  };

  const handleConfirmRemoveTag = (tag: TagWithCount) => {
    const doRemove = async () => {
      await removeTag(tag.name);
      if (selectedTag === tag.name) setSelectedTag(null);
    };

    if (Platform.OS === 'web') {
      doRemove().catch(() => {});
      return;
    }

    Alert.alert(
      t(`移除标签 #${tag.name}？`, `Remove #${tag.name}?`),
      t(
        `会从 ${tag.count} 条灵感中去掉 #${tag.name} 标记，但不会删除任何灵感正文。`,
        `Removes #${tag.name} from ${tag.count} note${tag.count === 1 ? '' : 's'} without deleting the notes.`
      ),
      [
        { text: t('取消', 'Cancel'), style: 'cancel' },
        {
          text: t('移除标签', 'Remove'),
          style: 'destructive',
          onPress: () => {
            doRemove().catch(() => {});
          },
        },
      ]
    );
  };

  const handleOpenNote = useCallback((id: string) => {
    router.push({ pathname: '/note/[id]', params: { id } });
  }, []);

  const handleTagPress = useCallback((tag: string) => {
    setSelectedTag(tag);
    setUntaggedOnly(false);
  }, []);

  const renderNote = useCallback(
    ({ item }: { item: Note }) => (
      <NoteCard
        note={item}
        searchQuery={query}
        onPress={handleOpenNote}
        onTagPress={handleTagPress}
      />
    ),
    [query, handleOpenNote, handleTagPress]
  );

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* Top Search Bar */}
      <View
        style={[
          styles.searchHeader,
          {
            paddingTop: Math.max(insets.top + 8, 16),
            backgroundColor: palette.background,
            borderBottomColor: palette.borderSubtle,
          },
        ]}>
        <View
          style={[
            styles.searchInputWrap,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <Ionicons name="search-outline" size={18} color={palette.textMuted} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            autoFocus={!initialTagParam}
            placeholder={t('搜索灵感正文或 #标签…', 'Search notes or #tags…')}
            placeholderTextColor={palette.textMuted}
            returnKeyType="search"
            style={[styles.searchInput, { color: palette.text }]}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={palette.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.cancelBtn}>
          <Text style={[styles.cancelText, { color: palette.accent }]}>{t('返回', 'Back')}</Text>
        </Pressable>
      </View>

      {/* Active filter chip bar */}
      {selectedTag || untaggedOnly ? (
        <View style={styles.activeFilterRow}>
          <View style={[styles.activeFilterPill, { backgroundColor: palette.accentSoft }]}>
            <Text style={[styles.activeFilterText, { color: palette.accent }]}>
              {selectedTag
                ? t(`标签：#${selectedTag}`, `Tag: #${selectedTag}`)
                : t('筛选：无标签灵感', 'Filter: Untagged')}
            </Text>
            <Pressable
              onPress={() => {
                setSelectedTag(null);
                setUntaggedOnly(false);
              }}
              hitSlop={8}>
              <Ionicons name="close" size={14} color={palette.accent} />
            </Pressable>
          </View>
          <Text style={[styles.resultCountText, { color: palette.textMuted }]}>
            {t(`共 ${matchedNotes.length} 条`, `${matchedNotes.length} results`)}
          </Text>
        </View>
      ) : null}

      {/* Content Area: Either Search Results or Tag Directory */}
      {isSearching ? (
        <FlatList
          data={matchedNotes}
          keyExtractor={(item) => item.id}
          renderItem={renderNote}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.resultsList}
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
          ListHeaderComponent={
            !selectedTag && !untaggedOnly ? (
              <Text style={[styles.resultsHeaderText, { color: palette.textMuted }]}>
                {t(`找到 ${matchedNotes.length} 条相关灵感`, `Found ${matchedNotes.length} matching notes`)}
              </Text>
            ) : undefined
          }
          ListEmptyComponent={
            <EmptyState
              icon="search-outline"
              title={t('没有找到匹配的灵感', 'No Matching Notes')}
              subtitle={t(
                '试试更换关键词，或者清空筛选浏览全部标签。',
                'Try another keyword or clear filters to browse all tags.'
              )}
              actionLabel={t('清空搜索条件', 'Clear Search')}
              onAction={() => {
                setQuery('');
                setSelectedTag(null);
                setUntaggedOnly(false);
              }}
            />
          }
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.directoryScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeading, { color: palette.textSecondary }]}>
              {t(`全部标签 (${tags.length})`, `All Tags (${tags.length})`)}
            </Text>
            <Pressable onPress={() => router.push('/tags')} hitSlop={8}>
              <Text style={[styles.sectionTip, { color: palette.accent, fontWeight: '600' }]}>
                {t('管理 / 新建标签 →', 'Manage / New →')}
              </Text>
            </Pressable>
          </View>

          {tags.length === 0 ? (
            <View
              style={[
                styles.emptyTagsCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.borderSubtle,
                },
              ]}>
              <Ionicons name="pricetag-outline" size={22} color={palette.textMuted} />
              <Text style={[styles.emptyTagsText, { color: palette.textSecondary }]}>
                {t(
                  '还没有标签。在灵感正文中输入 #工作、#点子 等即可自动创建标签。',
                  'No tags yet. Type #work or #ideas inside any note to create tags automatically.'
                )}
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.tagListCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.borderSubtle,
                },
              ]}>
              {tags.map((tag, index) => (
                <View
                  key={tag.id}
                  style={[
                    styles.tagRow,
                    index > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: palette.borderSubtle,
                    },
                  ]}>
                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic();
                      setSelectedTag(tag.name);
                      setUntaggedOnly(false);
                    }}
                    style={styles.tagRowMain}>
                    <View style={[styles.hashBadge, { backgroundColor: palette.tagBg }]}>
                      <Text style={[styles.hashBadgeText, { color: palette.tagText }]}>#</Text>
                    </View>
                    <View style={styles.tagInfo}>
                      <Text style={[styles.tagName, { color: palette.text }]}>{tag.name}</Text>
                      <Text style={[styles.tagCount, { color: palette.textMuted }]}>
                        {t(`${tag.count} 条灵感`, `${tag.count} ${tag.count === 1 ? 'note' : 'notes'}`)}
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.tagRowActions}>
                    <Pressable
                      onPress={() => handleOpenRename(tag)}
                      hitSlop={8}
                      accessibilityLabel={t(`重命名标签 ${tag.name}`, `Rename tag ${tag.name}`)}
                      style={[styles.tagActionBtn, { backgroundColor: palette.surfaceSubtle }]}>
                      <Ionicons name="pencil-outline" size={15} color={palette.textSecondary} />
                    </Pressable>

                    <Pressable
                      onPress={() => handleConfirmRemoveTag(tag)}
                      hitSlop={8}
                      accessibilityLabel={t(`移除标签 ${tag.name}`, `Remove tag ${tag.name}`)}
                      style={[styles.tagActionBtn, { backgroundColor: palette.dangerSoft }]}>
                      <Ionicons name="trash-outline" size={15} color={palette.danger} />
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* Untagged Shortcut */}
          <Pressable
            onPress={() => {
              if (untaggedCount === 0) {
                showToast(t('所有灵感都已归类标签', 'All notes already have tags'));
                return;
              }
              triggerSelectionHaptic();
              setUntaggedOnly(true);
              setSelectedTag(null);
            }}
            style={({ pressed }) => [
              styles.untaggedCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.borderSubtle,
                opacity: pressed ? 0.78 : 1,
              },
            ]}>
            <View style={styles.tagRowMain}>
              <View style={[styles.hashBadge, { backgroundColor: palette.surfaceSubtle }]}>
                <Ionicons name="file-tray-outline" size={15} color={palette.textSecondary} />
              </View>
              <View style={styles.tagInfo}>
                <Text style={[styles.tagName, { color: palette.text }]}>
                  {t('无标签灵感', 'Untagged Notes')}
                </Text>
                <Text style={[styles.tagCount, { color: palette.textMuted }]}>
                  {t(
                    `${untaggedCount} 条未归类碎片`,
                    `${untaggedCount} uncategorized ${untaggedCount === 1 ? 'note' : 'notes'}`
                  )}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
          </Pressable>
        </ScrollView>
      )}

      {/* Rename Tag Modal */}
      <Modal
        visible={renamingTag !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRenamingTag(null)}>
        <View style={styles.modalCenter}>
          <Pressable
            style={[styles.modalBackdrop, { backgroundColor: palette.overlay }]}
            onPress={() => setRenamingTag(null)}
          />
          <View
            style={[
              styles.renameDialog,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}>
            <Text style={[styles.renameTitle, { color: palette.text }]}>
              {t(`重命名标签 #${renamingTag}`, `Rename #${renamingTag}`)}
            </Text>
            <Text style={[styles.renameDesc, { color: palette.textSecondary }]}>
              {t('所有包含该标签的灵感正文都会同步更新。', 'All notes using this tag will update automatically.')}
            </Text>

            <View
              style={[
                styles.renameInputWrap,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: renameError ? palette.danger : palette.border,
                },
              ]}>
              <Text style={[styles.renamePrefix, { color: palette.tagText }]}>#</Text>
              <TextInput
                value={renameDraft}
                onChangeText={(v) => {
                  setRenameDraft(v);
                  setRenameError(null);
                }}
                autoFocus
                placeholder={t('输入新标签名', 'New tag name')}
                placeholderTextColor={palette.textMuted}
                style={[styles.renameInput, { color: palette.text }]}
              />
            </View>

            {renameError ? (
              <Text style={[styles.renameErrorText, { color: palette.danger }]}>{renameError}</Text>
            ) : null}

            <View style={styles.renameBtns}>
              <Pressable
                onPress={() => setRenamingTag(null)}
                style={[styles.dialogBtn, { backgroundColor: palette.surfaceSubtle }]}>
                <Text style={[styles.dialogBtnText, { color: palette.textSecondary }]}>
                  {t('取消', 'Cancel')}
                </Text>
              </Pressable>
              <Pressable
                onPress={handleConfirmRename}
                style={[styles.dialogBtn, { backgroundColor: palette.accent }]}>
                <Text style={[styles.dialogBtnText, { color: '#FFFFFF' }]}>
                  {t('确认重命名', 'Rename')}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  cancelBtn: {
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  cancelText: {
    fontSize: 15.5,
    fontWeight: '600',
  },
  activeFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  activeFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  activeFilterText: {
    fontSize: 13,
    fontWeight: '600',
  },
  resultCountText: {
    fontSize: 12.5,
  },
  resultsList: {
    paddingTop: 8,
    paddingBottom: 32,
  },
  resultsHeaderText: {
    fontSize: 12.5,
    fontWeight: '600',
    paddingHorizontal: 18,
    marginBottom: 10,
  },
  directoryScroll: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 36,
    gap: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  sectionHeading: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  sectionTip: {
    fontSize: 12,
  },
  emptyTagsCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  emptyTagsText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 20,
  },
  tagListCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  tagRowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hashBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hashBadgeText: {
    fontSize: 16,
    fontWeight: '700',
  },
  tagInfo: {
    gap: 2,
  },
  tagName: {
    fontSize: 15,
    fontWeight: '600',
  },
  tagCount: {
    fontSize: 12,
  },
  tagRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tagActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  untaggedCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalCenter: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  renameDialog: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    padding: 20,
    gap: 10,
  },
  renameTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  renameDesc: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  renameInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    marginTop: 4,
  },
  renamePrefix: {
    fontSize: 16,
    fontWeight: '700',
    marginRight: 4,
  },
  renameInput: {
    flex: 1,
    fontSize: 15.5,
  },
  renameErrorText: {
    fontSize: 12.5,
  },
  renameBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  dialogBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: Radii.md,
    alignItems: 'center',
  },
  dialogBtnText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
});
