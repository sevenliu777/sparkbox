import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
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
import { ReminderCard } from '@/components/ReminderCard';
import { BookFonts, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { Note } from '@/types';
import { groupReminderNotes } from '@/utils/date';
import { triggerSelectionHaptic } from '@/utils/haptics';

export default function RemindersScreen() {
  const {
    notes,
    palette,
    t,
    permissionState,
    openComposer,
    postponeAllOverdueToToday,
    refreshData,
  } = useApp();
  const insets = useSafeAreaInsets();

  const [showCompleted, setShowCompleted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const groups = useMemo(() => groupReminderNotes(notes), [notes]);
  const activeCount = groups.overdue.length + groups.today.length + groups.upcoming.length;
  const hasAnyReminders = activeCount > 0 || groups.completed.length > 0;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  };

  const openNoteDetail = (note: Note) => {
    router.push({ pathname: '/note/[id]', params: { id: note.id } });
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top + 8, 18),
            backgroundColor: palette.background,
          },
        ]}>
        <View style={styles.headerLeft}>
          <Text style={[styles.title, { color: palette.text, fontFamily: BookFonts.serif }]}>
            {t('提醒', 'Reminders')}
          </Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {activeCount > 0
              ? t(`${activeCount} 项进行中`, `${activeCount} active`)
              : t('当前没有待处理提醒', 'No pending reminders')}
            {groups.overdue.length > 0
              ? t(` · ${groups.overdue.length} 项已逾期`, ` · ${groups.overdue.length} overdue`)
              : ''}
          </Text>
        </View>

        <Pressable
          onPress={() => router.push('/settings')}
          hitSlop={8}
          accessibilityLabel={t('提醒设置', 'Reminder Settings')}
          style={({ pressed }) => [
            styles.iconBtn,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
              opacity: pressed ? 0.72 : 1,
            },
          ]}>
          <Ionicons name="settings-outline" size={20} color={palette.text} />
        </Pressable>
      </View>

      {/* Permission warning banner if explicitly denied */}
      {permissionState === 'denied' ? (
        <Pressable
          onPress={() => router.push('/settings')}
          style={[
            styles.permBanner,
            {
              backgroundColor: palette.warningSoft,
              borderColor: palette.warning,
            },
          ]}>
          <Ionicons name="notifications-off-outline" size={18} color={palette.warning} />
          <Text style={[styles.permBannerText, { color: palette.warning }]}>
            {t(
              '系统通知权限未开启，到点将无法推送提醒。前往设置开启 →',
              'Notifications are disabled. Reminders will not alert you. Open Settings →'
            )}
          </Text>
        </Pressable>
      ) : null}

      {/* Summary metrics strip */}
      {hasAnyReminders ? (
        <View style={styles.summaryRow}>
          <SummaryPill
            label={t('已逾期', 'Overdue')}
            count={groups.overdue.length}
            tone={groups.overdue.length > 0 ? 'danger' : 'muted'}
          />
          <SummaryPill
            label={t('今天', 'Today')}
            count={groups.today.length}
            tone={groups.today.length > 0 ? 'accent' : 'muted'}
          />
          <SummaryPill
            label={t('即将到来', 'Upcoming')}
            count={groups.upcoming.length}
            tone="neutral"
          />
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={palette.accent}
          />
        }>
        {!hasAnyReminders ? (
          <EmptyState
            icon="notifications-outline"
            title={t('还没有提醒事项', 'No Reminders Yet')}
            subtitle={t(
              '在收集箱中点击任意灵感右下角的「设提醒」，即可把想法变成准时触达的行动项。',
              'Tap "Remind" on any note in your Inbox to turn an idea into a timely action item.'
            )}
            actionLabel={t('新建一条提醒', 'New Reminder')}
            onAction={() => openComposer({ defaultReminder: true })}
          />
        ) : (
          <>
            {/* Overdue Group */}
            {groups.overdue.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionTitleRow}>
                    <View style={[styles.dot, { backgroundColor: palette.danger }]} />
                    <Text style={[styles.sectionTitle, { color: palette.danger }]}>
                      {t(`已逾期 (${groups.overdue.length})`, `Overdue (${groups.overdue.length})`)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => postponeAllOverdueToToday().catch(() => {})}
                    style={({ pressed }) => [
                      styles.postponeBtn,
                      {
                        backgroundColor: palette.dangerSoft,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}>
                    <Text style={[styles.postponeText, { color: palette.danger }]}>
                      {t('顺延至今天', 'Postpone to Today')}
                    </Text>
                  </Pressable>
                </View>

                {groups.overdue.map((item) => (
                  <ReminderCard
                    key={item.id}
                    note={item}
                    onPress={() => openNoteDetail(item)}
                  />
                ))}
              </View>
            ) : null}

            {/* Today Group */}
            {groups.today.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionTitleRow}>
                    <View style={[styles.dot, { backgroundColor: palette.accent }]} />
                    <Text style={[styles.sectionTitle, { color: palette.text }]}>
                      {t(`今天 (${groups.today.length})`, `Today (${groups.today.length})`)}
                    </Text>
                  </View>
                </View>

                {groups.today.map((item) => (
                  <ReminderCard
                    key={item.id}
                    note={item}
                    onPress={() => openNoteDetail(item)}
                  />
                ))}
              </View>
            ) : null}

            {/* Upcoming Group */}
            {groups.upcoming.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionTitleRow}>
                    <View style={[styles.dot, { backgroundColor: palette.textMuted }]} />
                    <Text style={[styles.sectionTitle, { color: palette.text }]}>
                      {t(`即将到来 (${groups.upcoming.length})`, `Upcoming (${groups.upcoming.length})`)}
                    </Text>
                  </View>
                </View>

                {groups.upcoming.map((item) => (
                  <ReminderCard
                    key={item.id}
                    note={item}
                    onPress={() => openNoteDetail(item)}
                  />
                ))}
              </View>
            ) : null}

            {/* All active done encouragement */}
            {activeCount === 0 && groups.completed.length > 0 ? (
              <View
                style={[
                  styles.allClearCard,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.borderSubtle,
                  },
                ]}>
                <Ionicons name="checkmark-done-circle" size={26} color={palette.success} />
                <View style={styles.allClearTextWrap}>
                  <Text style={[styles.allClearTitle, { color: palette.text }]}>
                    {t('所有提醒都已完成', 'All Caught Up')}
                  </Text>
                  <Text style={[styles.allClearSub, { color: palette.textSecondary }]}>
                    {t(
                      '已完成的灵感依然保留在收集箱，随时可以回顾。',
                      'Completed notes remain safely in your Inbox for reference.'
                    )}
                  </Text>
                </View>
              </View>
            ) : null}

            {/* Completed Accordion */}
            {groups.completed.length > 0 ? (
              <View style={styles.section}>
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setShowCompleted((prev) => !prev);
                  }}
                  style={styles.completedToggle}>
                  <View style={styles.sectionTitleRow}>
                    <Ionicons
                      name={showCompleted ? 'chevron-down' : 'chevron-forward'}
                      size={16}
                      color={palette.textMuted}
                    />
                    <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
                      {t(`已完成 (${groups.completed.length})`, `Completed (${groups.completed.length})`)}
                    </Text>
                  </View>
                  <Text style={[styles.completedHint, { color: palette.textMuted }]}>
                    {showCompleted ? t('收起', 'Hide') : t('展开查看', 'Show')}
                  </Text>
                </Pressable>

                {showCompleted
                  ? groups.completed.map((item) => (
                      <ReminderCard
                        key={item.id}
                        note={item}
                        onPress={() => openNoteDetail(item)}
                      />
                    ))
                  : null}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Bottom-right Quick Add Reminder FAB */}
      <Pressable
        onPress={() => openComposer({ defaultReminder: true })}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: palette.accent,
            shadowColor: palette.shadow,
            transform: [{ scale: pressed ? 0.96 : 1 }],
          },
        ]}>
        <Ionicons name="add" size={20} color="#FFFFFF" />
        <Text style={styles.fabText}>{t('新建提醒', 'New Reminder')}</Text>
      </Pressable>
    </View>
  );
}

function SummaryPill({
  label,
  count,
  tone,
}: {
  label: string;
  count: number;
  tone: 'danger' | 'accent' | 'neutral' | 'muted';
}) {
  const { palette } = useApp();

  const colors = (() => {
    switch (tone) {
      case 'danger':
        return { bg: palette.dangerSoft, num: palette.danger, lbl: palette.danger };
      case 'accent':
        return { bg: palette.accentSoft, num: palette.accent, lbl: palette.accent };
      case 'neutral':
        return { bg: palette.surface, num: palette.text, lbl: palette.textSecondary };
      case 'muted':
        return { bg: palette.surface, num: palette.textMuted, lbl: palette.textMuted };
    }
  })();

  return (
    <View
      style={[
        styles.summaryCard,
        {
          backgroundColor: colors.bg,
          borderColor: palette.borderSubtle,
        },
      ]}>
      <Text style={[styles.summaryNum, { color: colors.num }]}>{count}</Text>
      <Text style={[styles.summaryLabel, { color: colors.lbl }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    gap: 2,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permBanner: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  permBannerText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
    lineHeight: 18,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  summaryCard: {
    flex: 1,
    borderRadius: Radii.lg,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 2,
  },
  summaryNum: {
    fontSize: 20,
    fontWeight: '700',
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  scrollContent: {
    paddingBottom: 104,
  },
  section: {
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    marginBottom: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  postponeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  postponeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  allClearCard: {
    marginHorizontal: 16,
    marginBottom: 18,
    padding: 16,
    borderRadius: Radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  allClearTextWrap: {
    flex: 1,
    gap: 3,
  },
  allClearTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  allClearSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  completedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 8,
    marginBottom: 6,
  },
  completedHint: {
    fontSize: 12.5,
  },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: Radii.pill,
    ...Platform.select({
      ios: {
        shadowOpacity: 0.2,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
      },
      android: {
        elevation: 6,
      },
      default: {
        shadowOpacity: 0.16,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      },
    }),
  },
  fabText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
