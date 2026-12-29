import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import { getActiveLanguage, tr } from '@/i18n';
import type { Note, ResolvedLanguage } from '@/types';
import {
  formatRelativeCreatedAt,
  formatReminderLabel,
  groupReminderNotes,
} from '@/utils/date';
import type { SparkBoxHomeWidgetProps } from '@/widgets/SparkBoxHomeWidget';
import type { SparkBoxLockWidgetProps } from '@/widgets/SparkBoxLockWidget';

let lastHomeSnapshotJson: string | null = null;
let lastLockSnapshotJson: string | null = null;

export function areNativeWidgetsAvailable(): boolean {
  if (Platform.OS !== 'ios') return false;
  try {
    return Boolean(requireOptionalNativeModule('ExpoWidgets'));
  } catch {
    return false;
  }
}

function buildCompactPreview(
  note: Note | undefined,
  fallback: string,
  lang: ResolvedLanguage
): string {
  if (!note) return fallback;
  const cleaned = note.content.replace(/\s+/g, ' ').trim();
  if (cleaned) return cleaned.slice(0, 64);
  if (note.attachments.some((a) => a.type === 'image')) return tr('[图片灵感]', '[Photo Note]', lang);
  if (note.attachments.some((a) => a.type === 'link')) return tr('[网页书签]', '[Web Bookmark]', lang);
  return fallback;
}

export function syncSparkBoxWidgets(
  notes: Note[],
  lang: ResolvedLanguage = getActiveLanguage()
): void {
  if (!areNativeWidgetsAvailable()) return;

  try {
    const groups = groupReminderNotes(notes);
    const nextReminder = groups.overdue[0] ?? groups.today[0] ?? groups.upcoming[0];
    const latestNote = notes[0];
    const pendingUrgent = groups.overdue.length + groups.today.length;

    const nextReminderTime = nextReminder?.reminderAt
      ? `${groups.overdue.length > 0 ? tr('已逾期 · ', 'Overdue · ', lang) : ''}${formatReminderLabel(nextReminder.reminderAt, new Date(), lang)}`
      : '';

    const homeProps: SparkBoxHomeWidgetProps = {
      lang,
      totalNotes: notes.length,
      todayReminders: groups.today.length,
      overdueReminders: groups.overdue.length,
      nextReminderText: buildCompactPreview(
        nextReminder,
        tr('今天暂无待办提醒', 'No pending reminders today', lang),
        lang
      ),
      nextReminderTime,
      latestNoteText: buildCompactPreview(
        latestNote,
        tr('轻点记下脑海里的第一条灵感', 'Tap to capture your first spark', lang),
        lang
      ),
      latestNoteTime: latestNote ? formatRelativeCreatedAt(latestNote.createdAt, new Date(), lang) : '',
    };

    const lockProps: SparkBoxLockWidgetProps = {
      lang,
      pendingReminders: pendingUrgent,
      nextReminderHint: nextReminder
        ? `${nextReminderTime} · ${buildCompactPreview(nextReminder, tr('待办提醒', 'Reminder', lang), lang)}`
        : tr('轻点立刻打开并记下此刻灵感', 'Tap to capture a quick idea', lang),
    };

    const homeJson = JSON.stringify(homeProps);
    const lockJson = JSON.stringify(lockProps);
    const homeChanged = homeJson !== lastHomeSnapshotJson;
    const lockChanged = lockJson !== lastLockSnapshotJson;

    if (!homeChanged && !lockChanged) return;

    // Lazy require ensures Expo Go never executes ExpoWidgets native module import at load time
    if (homeChanged) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const homeWidget = require('@/widgets/SparkBoxHomeWidget').default;
      homeWidget?.updateSnapshot?.(homeProps);
      lastHomeSnapshotJson = homeJson;
    }

    if (lockChanged) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const lockWidget = require('@/widgets/SparkBoxLockWidget').default;
      lockWidget?.updateSnapshot?.(lockProps);
      lastLockSnapshotJson = lockJson;
    }
  } catch {
    // Ignore widget refresh errors so main app flow is never affected
  }
}
