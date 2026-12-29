import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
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

import { HighlightedText } from '@/components/HighlightedText';
import { NoteAttachmentsView } from '@/components/NoteAttachmentsView';
import { Radii, type ThemePalette } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { Note, ResolvedLanguage } from '@/types';
import {
  formatRelativeCreatedAt,
  formatReminderLabel,
  formatRepeatRuleLabel,
  isNoteOverdue,
} from '@/utils/date';
import { triggerMediumHaptic, triggerSelectionHaptic } from '@/utils/haptics';

const CARD_GAP = 11;
const FALLBACK_CARD_HEIGHT = 112;
const SPRING_CONFIG = { damping: 24, stiffness: 320, mass: 0.72 };

interface DraggableNoteItemProps {
  note: Note;
  index: number;
  totalCount: number;
  palette: ThemePalette;
  resolvedLanguage: ResolvedLanguage;
  t: (zh: string, en: string) => string;
  heightsRef: React.MutableRefObject<number[]>;
  activeIndex: SharedValue<number>;
  hoverIndex: SharedValue<number>;
  activeHeight: SharedValue<number>;
  dragOffsetY: SharedValue<number>;
  onDragEnd: (fromIndex: number, toIndex: number) => void;
  onOpenNote: (noteId: string) => void;
  onTagPress?: (tag: string) => void;
}

function DraggableNoteItem({
  note,
  index,
  totalCount,
  palette,
  resolvedLanguage,
  t,
  heightsRef,
  activeIndex,
  hoverIndex,
  activeHeight,
  dragOffsetY,
  onDragEnd,
  onOpenNote,
  onTagPress,
}: DraggableNoteItemProps) {
  const rowIndex = useSharedValue(index);
  const isDragActiveRef = useRef(false);
  const currentHoverRef = useRef(index);

  const latestRef = useRef({
    index,
    totalCount,
    noteId: note.id,
    onDragEnd,
    onOpenNote,
  });
  latestRef.current = {
    index,
    totalCount,
    noteId: note.id,
    onDragEnd,
    onOpenNote,
  };

  useLayoutEffect(() => {
    rowIndex.value = index;
  }, [index, rowIndex]);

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
        const myH = heightsRef.current[curIdx] || FALLBACK_CARD_HEIGHT;
        isDragActiveRef.current = true;
        currentHoverRef.current = curIdx;
        activeHeight.value = myH;
        activeIndex.value = curIdx;
        hoverIndex.value = curIdx;
        dragOffsetY.value = 0;
        triggerMediumHaptic();
      },
      onUpdate: (event: { translationY: number }) => {
        if (!isDragActiveRef.current) return;
        const { index: curIdx, totalCount: count } = latestRef.current;
        const heights = heightsRef.current;

        let maxUp = 0;
        for (let i = 0; i < curIdx; i += 1) {
          maxUp += heights[i] || FALLBACK_CARD_HEIGHT;
        }
        let maxDown = 0;
        for (let i = curIdx + 1; i < count; i += 1) {
          maxDown += heights[i] || FALLBACK_CARD_HEIGHT;
        }

        const clamped = Math.max(-maxUp - 12, Math.min(maxDown + 12, event.translationY));
        dragOffsetY.value = clamped;

        let target = curIdx;
        if (clamped > 0) {
          let cum = 0;
          while (target < count - 1) {
            const nextH = heights[target + 1] || FALLBACK_CARD_HEIGHT;
            if (clamped > cum + nextH * 0.5) {
              cum += nextH;
              target += 1;
            } else {
              break;
            }
          }
        } else if (clamped < 0) {
          let cum = 0;
          while (target > 0) {
            const prevH = heights[target - 1] || FALLBACK_CARD_HEIGHT;
            if (clamped < -(cum + prevH * 0.5)) {
              cum += prevH;
              target -= 1;
            } else {
              break;
            }
          }
        }

        if (target !== currentHoverRef.current) {
          currentHoverRef.current = target;
          hoverIndex.value = target;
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
    [heightsRef, activeIndex, hoverIndex, activeHeight, dragOffsetY]
  );

  const tapConfig = useMemo(
    () => ({
      maxDuration: 195,
      maxDistance: 10,
      runOnJS: true,
      onActivate: () => {
        if (isDragActiveRef.current) return;
        latestRef.current.onOpenNote(latestRef.current.noteId);
      },
    }),
    []
  );

  const panGesture = usePanGesture(panConfig);
  const tapGesture = useTapGesture(tapConfig);
  const cardGesture = useExclusiveGestures(panGesture, tapGesture);

  const animatedStyle = useAnimatedStyle(() => {
    const active = activeIndex.value;
    const hover = hoverIndex.value;
    const myIdx = rowIndex.value;
    const shiftH = activeHeight.value;
    const isLifted = active === myIdx;

    let translateY = 0;
    if (isLifted) {
      translateY = dragOffsetY.value;
    } else if (active !== -1) {
      if (active < hover && myIdx > active && myIdx <= hover) {
        translateY = -shiftH;
      } else if (active > hover && myIdx >= hover && myIdx < active) {
        translateY = shiftH;
      }
    }

    return {
      transform: [
        {
          translateY: isLifted
            ? translateY
            : active === -1
              ? 0
              : withSpring(translateY, SPRING_CONFIG),
        },
        {
          scale: isLifted ? withSpring(1.02, SPRING_CONFIG) : withTiming(1, { duration: 140 }),
        },
      ],
      zIndex: isLifted ? 100 : 1,
      elevation: isLifted ? 8 : 0,
      shadowOpacity: isLifted ? 0.16 : 0.045,
      borderColor: isLifted
        ? palette.accent
        : note.isPinned
          ? palette.pin
          : palette.borderSubtle,
    };
  }, [palette.accent, palette.pin, palette.borderSubtle, note.isPinned]);

  const overdue = isNoteOverdue(note);
  const repeatShort = formatRepeatRuleLabel(note.repeatRule, resolvedLanguage);

  const reminderPillColors = (() => {
    if (note.reminderStatus === 'completed') {
      return { bg: palette.surfaceSubtle, fg: palette.textMuted, icon: 'checkmark-circle' as const };
    }
    if (overdue) {
      return { bg: palette.dangerSoft, fg: palette.danger, icon: 'alarm-outline' as const };
    }
    return { bg: palette.accentSoft, fg: palette.accent, icon: 'notifications-outline' as const };
  })();

  return (
    <GestureDetector gesture={cardGesture}>
      <Animated.View
        onLayout={(e) => {
          heightsRef.current[index] = e.nativeEvent.layout.height + CARD_GAP;
        }}
        style={[
          styles.card,
          {
            backgroundColor: palette.surface,
            borderLeftWidth: note.isPinned ? 3.5 : 1,
            shadowColor: palette.shadow,
          },
          animatedStyle,
        ]}>
        {/* Top Row: Optional Pin Badge + Right Subtle Drag Grip */}
        <View style={styles.topRow}>
          <View style={styles.topLeft}>
            {note.isPinned ? (
              <View style={[styles.pinBadge, { backgroundColor: palette.pinSoft }]}>
                <Ionicons name="pin" size={11} color={palette.pin} />
                <Text style={[styles.pinText, { color: palette.pin }]}>{t('已置顶', 'Pinned')}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.gripWrap}>
            <Ionicons name="reorder-two-outline" size={19} color={palette.textMuted} />
          </View>
        </View>

        {note.content.trim().length > 0 ? (
          <HighlightedText
            content={note.content}
            numberOfLines={4}
            onTagPress={onTagPress}
          />
        ) : null}

        <NoteAttachmentsView attachments={note.attachments} compact />

        <View style={styles.metaRow}>
          <Text style={[styles.timestamp, { color: palette.textMuted }]}>
            {formatRelativeCreatedAt(note.createdAt, new Date(), resolvedLanguage)}
          </Text>

          {note.reminderAt && note.reminderStatus !== 'none' ? (
            <View style={[styles.reminderPill, { backgroundColor: reminderPillColors.bg }]}>
              <Ionicons
                name={
                  note.reminderStatus !== 'completed' && repeatShort
                    ? 'repeat'
                    : reminderPillColors.icon
                }
                size={12}
                color={reminderPillColors.fg}
              />
              <Text
                style={[
                  styles.reminderPillText,
                  {
                    color: reminderPillColors.fg,
                    textDecorationLine:
                      note.reminderStatus === 'completed' ? 'line-through' : 'none',
                  },
                ]}>
                {overdue ? t('已逾期 · ', 'Overdue · ') : ''}
                {formatReminderLabel(note.reminderAt, new Date(), resolvedLanguage)}
                {repeatShort ? ` · ${repeatShort}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

interface ManualSortNoteListProps {
  notes: Note[];
  refreshing: boolean;
  onRefresh: () => void;
  onOpenNote: (noteId: string) => void;
  onTagPress?: (tag: string) => void;
  onCommitReorder: (orderedSubset: Note[], fromIndex: number, toIndex: number) => void;
  emptyComponent: React.ReactNode;
}

export function ManualSortNoteList({
  notes,
  refreshing,
  onRefresh,
  onOpenNote,
  onTagPress,
  onCommitReorder,
  emptyComponent,
}: ManualSortNoteListProps) {
  const { palette, resolvedLanguage, t } = useApp();
  const [orderedNotes, setOrderedNotes] = useState<Note[]>(notes);

  const heightsRef = useRef<number[]>([]);
  const activeIndex = useSharedValue(-1);
  const hoverIndex = useSharedValue(-1);
  const activeHeight = useSharedValue(FALLBACK_CARD_HEIGHT);
  const dragOffsetY = useSharedValue(0);
  const pendingResetRef = useRef(false);

  useEffect(() => {
    setOrderedNotes(notes);
    heightsRef.current.length = notes.length;
  }, [notes]);

  // Reset drag transforms synchronously after React commits new card positions (zero flash)
  useLayoutEffect(() => {
    if (pendingResetRef.current) {
      pendingResetRef.current = false;
      activeIndex.value = -1;
      hoverIndex.value = -1;
      dragOffsetY.value = 0;
    }
  }, [orderedNotes, activeIndex, hoverIndex, dragOffsetY]);

  const handleDragEnd = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= orderedNotes.length ||
        toIndex >= orderedNotes.length
      ) {
        activeIndex.value = -1;
        hoverIndex.value = -1;
        dragOffsetY.value = 0;
        return;
      }

      const prevSnapshot = orderedNotes;
      const nextList = [...orderedNotes];
      const [moved] = nextList.splice(fromIndex, 1);
      nextList.splice(toIndex, 0, moved);

      // Reorder measured height cache to match nextList immediately
      const nextHeights = [...heightsRef.current];
      const [movedH] = nextHeights.splice(fromIndex, 1);
      nextHeights.splice(toIndex, 0, movedH ?? FALLBACK_CARD_HEIGHT);
      heightsRef.current = nextHeights;

      pendingResetRef.current = true;
      setOrderedNotes(nextList);
      onCommitReorder(prevSnapshot, fromIndex, toIndex);
    },
    [orderedNotes, onCommitReorder, activeIndex, hoverIndex, dragOffsetY]
  );

  if (orderedNotes.length === 0) {
    return (
      <ScrollView
        contentContainerStyle={styles.emptyWrap}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {emptyComponent}
      </ScrollView>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.accent} />
      }>
      {orderedNotes.map((note, index) => (
        <DraggableNoteItem
          key={note.id}
          note={note}
          index={index}
          totalCount={orderedNotes.length}
          palette={palette}
          resolvedLanguage={resolvedLanguage}
          t={t}
          heightsRef={heightsRef}
          activeIndex={activeIndex}
          hoverIndex={hoverIndex}
          activeHeight={activeHeight}
          dragOffsetY={dragOffsetY}
          onDragEnd={handleDragEnd}
          onOpenNote={onOpenNote}
          onTagPress={onTagPress}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingTop: 10,
    paddingBottom: 24,
  },
  emptyWrap: {
    flexGrow: 1,
    paddingTop: 16,
  },
  card: {
    marginHorizontal: 16,
    marginBottom: CARD_GAP,
    borderRadius: Radii.lg,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 1,
      },
      default: {
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    minHeight: 18,
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radii.pill,
  },
  pinText: {
    fontSize: 11,
    fontWeight: '600',
  },
  gripWrap: {
    paddingLeft: 8,
    opacity: 0.72,
  },
  metaRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  timestamp: {
    fontSize: 12,
    fontWeight: '400',
  },
  reminderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: Radii.pill,
  },
  reminderPillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});
