import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { getActiveLanguage, tr } from '@/i18n';
import {
  DEMO_NOTIFICATION_PREFIX,
  doesNotificationBelongToNote,
  isManagedReminderNotification,
  planReminderNotifications,
  type PlannedNotification,
} from '@/services/reminderSchedulePlanner';
import type { AppSettings, Note, RepeatRule, ResolvedLanguage } from '@/types';
import { formatRepeatRuleLabel } from '@/utils/date';

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

// Expo iOS requirement: category identifier must not contain ":" or "-"
export const REMINDER_CATEGORY_ID = 'sparkbox_reminder';
export const NOTIFICATION_ACTION_COMPLETE = 'mark_done';
export const NOTIFICATION_ACTION_SNOOZE_15M = 'snooze_15m';

let handlerConfigured = false;

export function registerNotificationCategories(lang: ResolvedLanguage = getActiveLanguage()): void {
  if (Platform.OS === 'web') return;

  // Register interactive long-press notification actions (run silently in background without opening the app)
  Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY_ID, [
    {
      identifier: NOTIFICATION_ACTION_COMPLETE,
      buttonTitle: tr('标记完成', 'Mark Complete', lang),
      options: {
        opensAppToForeground: false,
      },
    },
    {
      identifier: NOTIFICATION_ACTION_SNOOZE_15M,
      buttonTitle: tr('推迟 15 分钟', 'Snooze 15m', lang),
      options: {
        opensAppToForeground: false,
      },
    },
  ]).catch(() => {});

  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('reminders', {
      name: tr('灵感提醒', 'Reminders', lang),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: '#B55828',
    }).catch(() => {});
  }
}

export function configureNotifications(lang: ResolvedLanguage = getActiveLanguage()): void {
  if (Platform.OS === 'web') return;
  if (!handlerConfigured) {
    handlerConfigured = true;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
  }
  registerNotificationCategories(lang);
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') return 'unsupported';
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'unsupported';
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') return 'unsupported';
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') return 'granted';
    const { status } = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'unsupported';
  }
}

function buildNotificationTrigger(
  triggerDate: Date,
  repeatRule: RepeatRule
): Notifications.SchedulableNotificationTriggerInput {
  const now = Date.now();
  const channelExtra = Platform.OS === 'android' ? { channelId: 'reminders' } : {};
  const diffMs = triggerDate.getTime() - now;
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  if (repeatRule === 'daily' && diffMs > 5000 && diffMs <= ONE_DAY_MS) {
    return {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: triggerDate.getHours(),
      minute: triggerDate.getMinutes(),
      ...channelExtra,
    };
  }

  if (repeatRule === 'weekly' && diffMs > 5000 && diffMs <= 7 * ONE_DAY_MS) {
    return {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday: triggerDate.getDay() + 1,
      hour: triggerDate.getHours(),
      minute: triggerDate.getMinutes(),
      ...channelExtra,
    };
  }

  if (repeatRule === 'monthly' && diffMs > 5000 && diffMs <= 31 * ONE_DAY_MS) {
    return {
      type: Notifications.SchedulableTriggerInputTypes.MONTHLY,
      day: triggerDate.getDate(),
      hour: triggerDate.getHours(),
      minute: triggerDate.getMinutes(),
      ...channelExtra,
    };
  }

  const fireTime = diffMs <= 3000 ? new Date(now + 3000) : triggerDate;
  return {
    type: Notifications.SchedulableTriggerInputTypes.DATE,
    date: fireTime,
    ...channelExtra,
  };
}

function buildPlannedTriggerInput(
  item: PlannedNotification
): Notifications.SchedulableNotificationTriggerInput {
  const channelExtra = Platform.OS === 'android' ? { channelId: 'reminders' } : {};

  if (item.trigger.kind === 'primary') {
    return buildNotificationTrigger(
      new Date(item.trigger.triggerDateMs),
      item.trigger.repeatRule
    );
  }

  if (item.trigger.kind === 'interval_repeat') {
    return {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: Math.max(60, item.trigger.intervalSeconds),
      repeats: true,
      ...channelExtra,
    };
  }

  const now = Date.now();
  const safeDate =
    item.trigger.triggerDateMs <= now + 3000
      ? new Date(now + 3000)
      : new Date(item.trigger.triggerDateMs);

  return {
    type: Notifications.SchedulableTriggerInputTypes.DATE,
    date: safeDate,
    ...channelExtra,
  };
}

export async function scheduleReminderNotification(
  noteId: string,
  content: string,
  triggerDate: Date,
  repeatRule: RepeatRule = 'none'
): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  try {
    const permission = await requestNotificationPermission();
    if (permission !== 'granted') return null;

    const cleanBody = content.replace(/\s+/g, ' ').trim();
    const previewBody = cleanBody.length > 100 ? `${cleanBody.slice(0, 100)}…` : cleanBody;
    const lang = getActiveLanguage();
    const repeatLabel = formatRepeatRuleLabel(repeatRule, lang);

    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title: repeatLabel
          ? tr(`闪念提醒 · ${repeatLabel}`, `SparkBox · ${repeatLabel}`, lang)
          : tr('闪念提醒', 'SparkBox Reminder', lang),
        body: previewBody || tr('你有一条灵感提醒到期了', 'You have a reminder due now', lang),
        sound: 'default',
        categoryIdentifier: REMINDER_CATEGORY_ID,
        threadIdentifier: `sparkbox_note_${noteId}`,
        data: { noteId },
      },
      trigger: buildNotificationTrigger(triggerDate, repeatRule),
    });

    return notificationId;
  } catch {
    return null;
  }
}

export async function scheduleDemoActionNotification(noteId?: string): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const permission = await requestNotificationPermission();
    if (permission !== 'granted') return false;

    const lang = getActiveLanguage();
    await Notifications.scheduleNotificationAsync({
      identifier: `${DEMO_NOTIFICATION_PREFIX}${Date.now()}`,
      content: {
        title: tr(
          '闪念提醒（长按体验快捷操作）',
          'SparkBox Reminder (Long-Press for Actions)',
          lang
        ),
        body: tr(
          '长按或下拉这条通知，可直接点「标记完成」或「推迟 15 分钟」。',
          'Long-press or pull down to tap "Mark Complete" or "Snooze 15m".',
          lang
        ),
        sound: 'default',
        categoryIdentifier: REMINDER_CATEGORY_ID,
        data: { noteId: noteId ?? '' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 5,
        repeats: false,
        ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelReminderNotification(notificationId: string | null): Promise<void> {
  if (Platform.OS === 'web' || !notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Notification may already have fired or been removed
  }
}

/**
 * Bulletproof per-note cancellation: cancels the stored ID (if any), every scheduled
 * primary/follow-up/overdue-nag notification for this noteId, AND dismisses already-delivered
 * banners for this noteId in Notification Center.
 */
export async function cancelAllNotificationsForNote(
  noteId: string,
  storedNotificationId?: string | null
): Promise<void> {
  if (Platform.OS === 'web') return;

  const idsToCancel = new Set<string>();
  if (storedNotificationId) {
    idsToCancel.add(storedNotificationId);
  }

  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const req of scheduled) {
      const data = req.content.data as Record<string, unknown> | undefined;
      if (doesNotificationBelongToNote(req.identifier, data, noteId)) {
        idsToCancel.add(req.identifier);
      }
    }
  } catch {
    // Fallback to cancelling storedNotificationId only
  }

  for (const id of idsToCancel) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {
      // Ignore already fired/removed
    }
  }

  // Also clear delivered follow-up banners for this note from Notification Center
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    for (const notif of presented) {
      const req = notif.request;
      const data = req.content.data as Record<string, unknown> | undefined;
      if (doesNotificationBelongToNote(req.identifier, data, noteId)) {
        await Notifications.dismissNotificationAsync(req.identifier).catch(() => {});
      }
    }
  } catch {
    // Some environments may not support presented notification inspection
  }
}

// Single-flight coalesced reconciler to guarantee zero concurrent scheduling races
interface ReconcileJob {
  notes: Note[];
  settings: AppSettings;
  requestPermissionIfNeeded: boolean;
}

let isReconciling = false;
let pendingReconcileJob: ReconcileJob | null = null;
let reconcileResolvers: (() => void)[] = [];

async function runReconcilePass(job: ReconcileJob): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    const hasPending = job.notes.some(
      (n) => !n.deletedAt && n.reminderStatus === 'pending' && Boolean(n.reminderAt)
    );

    const permission =
      hasPending && job.requestPermissionIfNeeded
        ? await requestNotificationPermission()
        : await getNotificationPermissionState();

    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const managedExistingIds = new Set<string>();
    for (const req of scheduled) {
      const data = req.content.data as Record<string, unknown> | undefined;
      if (isManagedReminderNotification(req.identifier, data)) {
        managedExistingIds.add(req.identifier);
      }
    }

    // If permission isn't granted, only clean up any stale scheduled reminders (if any) and stop
    if (permission !== 'granted') {
      if (!hasPending && managedExistingIds.size > 0) {
        for (const id of managedExistingIds) {
          await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
        }
      }
      return;
    }

    const desiredList = planReminderNotifications(
      job.notes,
      job.settings,
      Date.now(),
      managedExistingIds
    );
    const desiredMap = new Map<string, PlannedNotification>(
      desiredList.map((item) => [item.identifier, item])
    );

    // 1. Cancel stale IDs FIRST so we strictly stay below iOS's 64-notification hard cap
    for (const existingId of managedExistingIds) {
      if (!desiredMap.has(existingId)) {
        await Notifications.cancelScheduledNotificationAsync(existingId).catch(() => {});
      }
    }

    // 2. Schedule ONLY missing deterministic IDs (zero churn when unchanged!)
    for (const item of desiredList) {
      if (managedExistingIds.has(item.identifier)) continue;

      try {
        await Notifications.scheduleNotificationAsync({
          identifier: item.identifier,
          content: {
            title: item.title,
            body: item.body,
            sound: 'default',
            categoryIdentifier: REMINDER_CATEGORY_ID,
            threadIdentifier: item.threadIdentifier,
            data: item.data,
          },
          trigger: buildPlannedTriggerInput(item),
        });
      } catch {
        // Skip individual trigger failure (e.g. date just crossed now) without aborting others
      }
    }
  } catch {
    // Non-fatal; next foreground/mutation will reconcile again
  }
}

export function syncAllScheduledReminderNotifications(
  notes: Note[],
  settings: AppSettings,
  options: { requestPermissionIfNeeded?: boolean } = {}
): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();

  const requestPermissionIfNeeded = Boolean(options.requestPermissionIfNeeded);

  return new Promise<void>((resolve) => {
    reconcileResolvers.push(resolve);

    if (pendingReconcileJob) {
      pendingReconcileJob = {
        notes,
        settings,
        requestPermissionIfNeeded:
          pendingReconcileJob.requestPermissionIfNeeded || requestPermissionIfNeeded,
      };
    } else {
      pendingReconcileJob = { notes, settings, requestPermissionIfNeeded };
    }

    if (isReconciling) return;

    const drain = async () => {
      isReconciling = true;
      try {
        while (pendingReconcileJob) {
          const nextJob = pendingReconcileJob;
          pendingReconcileJob = null;
          await runReconcilePass(nextJob);
        }
      } finally {
        isReconciling = false;
        const done = reconcileResolvers;
        reconcileResolvers = [];
        for (const fn of done) fn();
      }
    };

    drain().catch(() => {});
  });
}

export function hasPendingBackgroundNotificationAction(): boolean {
  if (Platform.OS === 'web') return false;
  try {
    const last = Notifications.getLastNotificationResponse();
    const actionId = last?.actionIdentifier;
    return (
      actionId === NOTIFICATION_ACTION_COMPLETE || actionId === NOTIFICATION_ACTION_SNOOZE_15M
    );
  } catch {
    return false;
  }
}

export async function syncAppBadgeCount(count: number): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.setBadgeCountAsync(Math.max(0, count));
  } catch {
    // Ignore on platforms/modes without badge support
  }
}
