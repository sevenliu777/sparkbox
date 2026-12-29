import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import { Radii, type ThemePalette } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { TagWithCount } from '@/types';
import { triggerMediumHaptic, triggerSelectionHaptic } from '@/utils/haptics';

const ROW_HEIGHT = 60;
const SPRING_CONFIG = { damping: 24, stiffness: 320, mass: 0.7 };

interface DraggableTagRowProps {
  tag: TagWithCount;
  index: number;
  totalCount: number;
  palette: ThemePalette;
  t: (zh: string, en: string) => string;
  activeIndex: SharedValue<number>;
  hoverIndex: SharedValue<number>;
  dragOffsetY: SharedValue<number>;
  onDragEnd: (fromIndex: number, toIndex: number) => void;
  onOpenTag: (tagName: string) => void;
  onRename: (tag: TagWithCount) => void;
  onDelete: (tag: TagWithCount) => void;
}

function DraggableTagRow({
  tag,
  index,
  totalCount,
  palette,
  t,
  activeIndex,
  hoverIndex,
  dragOffsetY,
  onDragEnd,
  onOpenTag,
  onRename,
  onDelete,
}: DraggableTagRowProps) {
  const rowIndex = useSharedValue(index);
  const totalShared = useSharedValue(totalCount);

  const latestRef = useRef({
    index,
    totalCount,
    tagName: tag.name,
    onDragEnd,
    onOpenTag,
  });
  latestRef.current = {
    index,
    totalCount,
    tagName: tag.name,
    onDragEnd,
    onOpenTag,
  };

  const isDragActiveRef = useRef(false);
  const currentHoverRef = useRef(index);

  useLayoutEffect(() => {
    rowIndex.value = index;
    totalShared.value = totalCount;
  }, [index, totalCount, rowIndex, totalShared]);

  // Keep gesture configs referentially stable so RNGH never unregisters the active gesture mid-drag
  const panConfig = useMemo(
    () => ({
      activateAfterLongPress: 200,
      maxPointers: 1,
      shouldCancelWhenOutside: false,
      cancelsTouchesInView: true,
      runOnJS: true,
      onActivate: () => {
        const { index: curIdx, totalCount: count } = latestRef.current;
        if (count <= 1) return;
        isDragActiveRef.current = true;
        currentHoverRef.current = curIdx;
        activeIndex.value = curIdx;
        hoverIndex.value = curIdx;
        dragOffsetY.value = 0;
        triggerMediumHaptic();
      },
      onUpdate: (event: { translationY: number }) => {
        if (!isDragActiveRef.current) return;
        const { index: curIdx, totalCount: count } = latestRef.current;
        const minOffset = -curIdx * ROW_HEIGHT - 10;
        const maxOffset = (count - 1 - curIdx) * ROW_HEIGHT + 10;
        const clamped = Math.max(minOffset, Math.min(maxOffset, event.translationY));
        dragOffsetY.value = clamped;

        const rawTarget = Math.round((curIdx * ROW_HEIGHT + clamped) / ROW_HEIGHT);
        const nextHover = Math.max(0, Math.min(count - 1, rawTarget));
        if (nextHover !== currentHoverRef.current) {
          currentHoverRef.current = nextHover;
          hoverIndex.value = nextHover;
          triggerSelectionHaptic();
        }
      },
      onFinalize: () => {
        if (!isDragActiveRef.current) return;
        isDragActiveRef.current = false;
        const { index: curIdx, onDragEnd: commit } = latestRef.current;
        commit(curIdx, currentHoverRef.current);
      },
    }),
    [activeIndex, hoverIndex, dragOffsetY]
  );

  const tapConfig = useMemo(
    () => ({
      maxDuration: 195,
      maxDistance: 10,
      runOnJS: true,
      onActivate: () => {
        if (isDragActiveRef.current) return;
        triggerSelectionHaptic();
        latestRef.current.onOpenTag(latestRef.current.tagName);
      },
    }),
    []
  );

  const panGesture = usePanGesture(panConfig);
  const tapGesture = useTapGesture(tapConfig);
  const rowGesture = useExclusiveGestures(panGesture, tapGesture);

  const animatedRowStyle = useAnimatedStyle(() => {
    const active = activeIndex.value;
    const hover = hoverIndex.value;
    const myIdx = rowIndex.value;
    const count = totalShared.value;
    const isLifted = active === myIdx;

    let targetY = myIdx * ROW_HEIGHT;
    if (isLifted) {
      targetY = myIdx * ROW_HEIGHT + dragOffsetY.value;
    } else if (active !== -1) {
      if (active < hover && myIdx > active && myIdx <= hover) {
        targetY = (myIdx - 1) * ROW_HEIGHT;
      } else if (active > hover && myIdx >= hover && myIdx < active) {
        targetY = (myIdx + 1) * ROW_HEIGHT;
      }
    }

    const isFirst = myIdx === 0;
    const isLast = myIdx === count - 1;

    return {
      transform: [
        {
          translateY: isLifted
            ? targetY
            : active === -1
              ? targetY
              : withSpring(targetY, SPRING_CONFIG),
        },
        {
          scale: isLifted ? withSpring(1.03, SPRING_CONFIG) : withTiming(1, { duration: 140 }),
        },
      ],
      zIndex: isLifted ? 100 : 1,
      elevation: isLifted ? 8 : 0,
      shadowOpacity: isLifted ? 0.18 : 0,
      borderTopLeftRadius: isLifted ? Radii.md : isFirst ? Radii.lg - 1 : 0,
      borderTopRightRadius: isLifted ? Radii.md : isFirst ? Radii.lg - 1 : 0,
      borderBottomLeftRadius: isLifted ? Radii.md : isLast ? Radii.lg - 1 : 0,
      borderBottomRightRadius: isLifted ? Radii.md : isLast ? Radii.lg - 1 : 0,
      backgroundColor: isLifted ? palette.surfaceElevated : palette.surface,
    };
  }, [palette.surface, palette.surfaceElevated]);

  return (
    <Animated.View
      style={[
        styles.draggableRow,
        {
          borderTopWidth: index > 0 ? StyleSheet.hairlineWidth : 0,
          borderTopColor: palette.borderSubtle,
          shadowColor: palette.shadow,
        },
        animatedRowStyle,
      ]}>
      <GestureDetector gesture={rowGesture}>
        <View style={styles.tagMain}>
          <View style={styles.dragHandle}>
            <Ionicons name="reorder-two-outline" size={20} color={palette.textMuted} />
          </View>
          <View style={[styles.hashCircle, { backgroundColor: palette.tagBg }]}>
            <Text style={[styles.hashCircleText, { color: palette.tagText }]}>#</Text>
          </View>
          <View style={styles.tagMeta}>
            <Text style={[styles.tagName, { color: palette.text }]} numberOfLines={1}>
              {tag.name}
            </Text>
            <Text style={[styles.tagCount, { color: palette.textMuted }]}>
              {t(`${tag.count} 条灵感`, `${tag.count} ${tag.count === 1 ? 'note' : 'notes'}`)}
            </Text>
          </View>
        </View>
      </GestureDetector>

      <View style={styles.rowActions}>
        <Pressable
          onPress={() => onRename(tag)}
          hitSlop={6}
          accessibilityLabel={t(`重命名标签 ${tag.name}`, `Rename tag ${tag.name}`)}
          style={({ pressed }) => [
            styles.iconActionBtn,
            {
              backgroundColor: palette.surfaceSubtle,
              opacity: pressed ? 0.65 : 1,
            },
          ]}>
          <Ionicons name="pencil-outline" size={16} color={palette.textSecondary} />
        </Pressable>

        <Pressable
          onPress={() => onDelete(tag)}
          hitSlop={6}
          accessibilityLabel={t(`删除标签 ${tag.name}`, `Delete tag ${tag.name}`)}
          style={({ pressed }) => [
            styles.iconActionBtn,
            {
              backgroundColor: palette.dangerSoft,
              opacity: pressed ? 0.65 : 1,
            },
          ]}>
          <Ionicons name="trash-outline" size={16} color={palette.danger} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

export default function TagsManagementScreen() {
  const { tags, palette, t, createTag, renameTag, removeTag, reorderTags } = useApp();
  const insets = useSafeAreaInsets();

  const [orderedTags, setOrderedTags] = useState<TagWithCount[]>(tags);

  const activeIndex = useSharedValue(-1);
  const hoverIndex = useSharedValue(-1);
  const dragOffsetY = useSharedValue(0);
  const pendingResetRef = useRef(false);

  useEffect(() => {
    setOrderedTags(tags);
  }, [tags]);

  // Reset shared drag positions right after React commits the reordered list (zero 1-frame flash)
  useLayoutEffect(() => {
    if (pendingResetRef.current) {
      pendingResetRef.current = false;
      activeIndex.value = -1;
      hoverIndex.value = -1;
      dragOffsetY.value = 0;
    }
  }, [orderedTags, activeIndex, hoverIndex, dragOffsetY]);

  const [newTagInput, setNewTagInput] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [renamingTag, setRenamingTag] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  const handleCreateTag = async () => {
    if (!newTagInput.trim()) return;
    const res = await createTag(newTagInput);
    if (!res.ok) {
      setCreateError(res.error ?? t('无法创建该标签', 'Could not create tag'));
      return;
    }
    setNewTagInput('');
    setCreateError(null);
    Keyboard.dismiss();
  };

  const handleDragEnd = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= orderedTags.length ||
        toIndex >= orderedTags.length
      ) {
        activeIndex.value = -1;
        hoverIndex.value = -1;
        dragOffsetY.value = 0;
        return;
      }

      const nextList = [...orderedTags];
      const [moved] = nextList.splice(fromIndex, 1);
      nextList.splice(toIndex, 0, moved);

      pendingResetRef.current = true;
      setOrderedTags(nextList);
      reorderTags(nextList.map((t) => t.name)).catch(() => {});
    },
    [orderedTags, reorderTags, activeIndex, hoverIndex, dragOffsetY]
  );

  const handleOpenTag = useCallback((tagName: string) => {
    router.push({ pathname: '/search', params: { tag: tagName } });
  }, []);

  const handleOpenRename = useCallback((tag: TagWithCount) => {
    triggerSelectionHaptic();
    setRenamingTag(tag.name);
    setRenameDraft(tag.name);
    setRenameError(null);
  }, []);

  const handleConfirmRename = async () => {
    if (!renamingTag) return;
    const res = await renameTag(renamingTag, renameDraft);
    if (!res.ok) {
      setRenameError(res.error ?? t('标签名无效', 'Invalid tag name'));
      return;
    }
    setRenamingTag(null);
  };

  const handleConfirmDelete = useCallback(
    (tag: TagWithCount) => {
      const doRemove = async () => {
        await removeTag(tag.name);
      };

      if (Platform.OS === 'web') {
        doRemove().catch(() => {});
        return;
      }

      const msg =
        tag.count > 0
          ? t(
              `会从 ${tag.count} 条灵感中去掉 #${tag.name} 标记，但不会删除任何灵感正文。`,
              `Removes #${tag.name} from ${tag.count} note${tag.count === 1 ? '' : 's'} without deleting the notes.`
            )
          : t(
              `将永久删除标签 #${tag.name}（同步后也不会再恢复）。`,
              `Permanently deletes tag #${tag.name} (will not reappear after sync).`
            );

      Alert.alert(t(`删除标签 #${tag.name}？`, `Delete #${tag.name}?`), msg, [
        { text: t('取消', 'Cancel'), style: 'cancel' },
        {
          text: t('删除标签', 'Delete'),
          style: 'destructive',
          onPress: () => {
            doRemove().catch(() => {});
          },
        },
      ]);
    },
    [removeTag, t]
  );

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <Stack.Screen
        options={{
          title: t('标签管理', 'Manage Tags'),
          headerStyle: { backgroundColor: palette.background },
          headerTintColor: palette.text,
          headerShadowVisible: false,
        }}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 28, 36) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Create New Tag Card */}
        <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
          {t('新建标签', 'New Tag')}
        </Text>
        <View
          style={[
            styles.createCard,
            {
              backgroundColor: palette.surface,
              borderColor: createError ? palette.danger : palette.borderSubtle,
            },
          ]}>
          <View style={styles.createInputRow}>
            <Text style={[styles.hashPrefix, { color: palette.tagText }]}>#</Text>
            <TextInput
              value={newTagInput}
              onChangeText={(v) => {
                setNewTagInput(v);
                setCreateError(null);
              }}
              placeholder={t('输入新标签名，如：读书、产品、待办', 'Tag name, e.g. reading, ideas, work')}
              placeholderTextColor={palette.textMuted}
              returnKeyType="done"
              onSubmitEditing={handleCreateTag}
              style={[styles.createInput, { color: palette.text }]}
            />
            <Pressable
              onPress={handleCreateTag}
              disabled={!newTagInput.trim()}
              style={({ pressed }) => [
                styles.createBtn,
                {
                  backgroundColor: newTagInput.trim() ? palette.accent : palette.surfaceSubtle,
                  opacity: pressed && newTagInput.trim() ? 0.8 : 1,
                },
              ]}>
              <Text
                style={[
                  styles.createBtnText,
                  { color: newTagInput.trim() ? palette.accentText : palette.textMuted },
                ]}>
                {t('新建', 'Add')}
              </Text>
            </Pressable>
          </View>
          {createError ? (
            <Text style={[styles.errorText, { color: palette.danger }]}>{createError}</Text>
          ) : null}
        </View>

        {/* All Tags List */}
        <View style={styles.listHeaderRow}>
          <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
            {t(`全部标签（${orderedTags.length}）`, `All Tags (${orderedTags.length})`)}
          </Text>
          <Text style={[styles.listHint, { color: palette.textMuted }]}>
            {t('长按标签上下拖动排序', 'Hold & drag to reorder')}
          </Text>
        </View>

        {orderedTags.length === 0 ? (
          <EmptyState
            icon="pricetags-outline"
            title={t('还没有任何标签', 'No Tags Yet')}
            subtitle={t(
              '可以在上方直接新建常用标签，或在记录灵感时输入 #标签 自动生成。',
              'Add tags above or type #tag inside any note to create them automatically.'
            )}
          />
        ) : (
          <View
            style={[
              styles.listCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.borderSubtle,
                height: orderedTags.length * ROW_HEIGHT,
              },
            ]}>
            {orderedTags.map((tag, index) => (
              <DraggableTagRow
                key={tag.id}
                tag={tag}
                index={index}
                totalCount={orderedTags.length}
                palette={palette}
                t={t}
                activeIndex={activeIndex}
                hoverIndex={hoverIndex}
                dragOffsetY={dragOffsetY}
                onDragEnd={handleDragEnd}
                onOpenTag={handleOpenTag}
                onRename={handleOpenRename}
                onDelete={handleConfirmDelete}
              />
            ))}
          </View>
        )}

        <Text style={[styles.footnote, { color: palette.textMuted }]}>
          {t(
            '提示：长按任意标签 0.2 秒即可浮起拖动排序，松手后立即同步到首页筛选栏、输入栏联想与云端；轻点标签可查看对应灵感。',
            'Tip: Hold any tag for 0.2s to drag and reorder. Your order syncs immediately to the Inbox filter bar, tag picker, and cloud. Tap a tag to view its notes.'
          )}
        </Text>
      </ScrollView>

      {/* Rename Tag Dialog */}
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
              styles.dialog,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}>
            <Text style={[styles.dialogTitle, { color: palette.text }]}>
              {t(`重命名标签 #${renamingTag}`, `Rename #${renamingTag}`)}
            </Text>
            <Text style={[styles.dialogDesc, { color: palette.textSecondary }]}>
              {t('所有包含该标签的灵感正文都会同步更新。', 'All notes using this tag will update automatically.')}
            </Text>

            <View
              style={[
                styles.dialogInputWrap,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: renameError ? palette.danger : palette.border,
                },
              ]}>
              <Text style={[styles.hashPrefix, { color: palette.tagText }]}>#</Text>
              <TextInput
                value={renameDraft}
                onChangeText={(v) => {
                  setRenameDraft(v);
                  setRenameError(null);
                }}
                autoFocus
                placeholder={t('输入新标签名', 'New tag name')}
                placeholderTextColor={palette.textMuted}
                onSubmitEditing={handleConfirmRename}
                style={[styles.dialogInput, { color: palette.text }]}
              />
            </View>

            {renameError ? (
              <Text style={[styles.errorText, { color: palette.danger }]}>{renameError}</Text>
            ) : null}

            <View style={styles.dialogBtns}>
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
                <Text style={[styles.dialogBtnText, { color: palette.accentText }]}>
                  {t('确认修改', 'Save')}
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
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  listHint: {
    fontSize: 12,
    marginTop: 4,
    paddingHorizontal: 4,
  },
  createCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  createInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hashPrefix: {
    fontSize: 17,
    fontWeight: '700',
  },
  createInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 6,
  },
  createBtn: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  createBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 12.5,
  },
  listCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    position: 'relative',
    overflow: 'visible',
  },
  draggableRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 8,
    paddingRight: 14,
    gap: 8,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  tagMain: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  dragHandle: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hashCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hashCircleText: {
    fontSize: 15,
    fontWeight: '700',
  },
  tagMeta: {
    gap: 2,
    flex: 1,
    minWidth: 0,
  },
  tagName: {
    fontSize: 15,
    fontWeight: '600',
  },
  tagCount: {
    fontSize: 12,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footnote: {
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 6,
    marginTop: 14,
  },
  modalCenter: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  dialog: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    padding: 20,
    gap: 10,
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  dialogDesc: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  dialogInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    gap: 6,
    marginTop: 4,
  },
  dialogInput: {
    flex: 1,
    fontSize: 15.5,
  },
  dialogBtns: {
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
