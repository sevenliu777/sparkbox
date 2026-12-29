import { getActiveLanguage } from '@/i18n';
import type {
  AppSettings,
  Note,
  RepeatRule,
  ResolvedLanguage,
} from '@/types';

const WEEKDAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatTimeHM(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatHourMinute(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`;
}

export function getRepeatOptions(
  lang: ResolvedLanguage = getActiveLanguage()
): { value: RepeatRule; label: string; shortLabel: string }[] {
  if (lang === 'en') {
    return [
      { value: 'none', label: 'No Repeat', shortLabel: '' },
      { value: 'daily', label: 'Daily', shortLabel: 'Daily' },
      { value: 'weekdays', label: 'Weekdays', shortLabel: 'Weekdays' },
      { value: 'weekly', label: 'Weekly', shortLabel: 'Weekly' },
      { value: 'monthly', label: 'Monthly', shortLabel: 'Monthly' },
    ];
  }
  return [
    { value: 'none', label: '不重复', shortLabel: '' },
    { value: 'daily', label: '每天', shortLabel: '每天' },
    { value: 'weekdays', label: '工作日', shortLabel: '工作日' },
    { value: 'weekly', label: '每周', shortLabel: '每周' },
    { value: 'monthly', label: '每月', shortLabel: '每月' },
  ];
}

export function formatRepeatRuleLabel(
  rule: RepeatRule,
  lang: ResolvedLanguage = getActiveLanguage()
): string {
  return getRepeatOptions(lang).find((item) => item.value === rule)?.shortLabel ?? '';
}

export function formatRepeatRuleFullLabel(
  rule: RepeatRule,
  lang: ResolvedLanguage = getActiveLanguage()
): string {
  return (
    getRepeatOptions(lang).find((item) => item.value === rule)?.label ??
    (lang === 'en' ? 'No Repeat' : '不重复')
  );
}

/**
 * Computes the next upcoming reminder Date for a repeating reminder.
 * Always advances strictly past `Math.max(currentDate, now)` while preserving hour & minute.
 */
export function computeNextRepeatDate(
  currentIso: string,
  rule: RepeatRule,
  now = new Date()
): Date | null {
  if (rule === 'none') return null;

  const base = new Date(currentIso);
  const hour = base.getHours();
  const minute = base.getMinutes();

  const next = new Date(base);
  next.setSeconds(0, 0);

  const advanceOnce = (d: Date) => {
    switch (rule) {
      case 'daily':
        d.setDate(d.getDate() + 1);
        break;
      case 'weekdays': {
        d.setDate(d.getDate() + 1);
        while (d.getDay() === 0 || d.getDay() === 6) {
          d.setDate(d.getDate() + 1);
        }
        break;
      }
      case 'weekly':
        d.setDate(d.getDate() + 7);
        break;
      case 'monthly': {
        const targetDay = base.getDate();
        const nextMonthIndex = d.getMonth() + 1;
        const targetYear = d.getFullYear() + Math.floor(nextMonthIndex / 12);
        const normalizedMonth = nextMonthIndex % 12;
        const daysInTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
        d.setFullYear(targetYear, normalizedMonth, Math.min(targetDay, daysInTargetMonth));
        break;
      }
    }
    d.setHours(hour, minute, 0, 0);
  };

  let guard = 0;
  do {
    advanceOnce(next);
    guard += 1;
  } while (next.getTime() <= now.getTime() && guard < 400);

  return next;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isTomorrow(target: Date, now: Date): boolean {
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  return isSameDay(target, tomorrow);
}

export function isYesterday(target: Date, now: Date): boolean {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  return isSameDay(target, yesterday);
}

export function formatRelativeCreatedAt(
  iso: string,
  now = new Date(),
  lang: ResolvedLanguage = getActiveLanguage()
): string {
  const date = new Date(iso);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (lang === 'en') {
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;

    if (isSameDay(date, now)) {
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 6) return `${diffHours}h ago`;
      return `Today ${formatTimeHM(date)}`;
    }

    if (isYesterday(date, now)) {
      return `Yesterday ${formatTimeHM(date)}`;
    }

    if (date.getFullYear() === now.getFullYear()) {
      return `${MONTHS_EN[date.getMonth()]} ${date.getDate()}, ${formatTimeHM(date)}`;
    }

    return `${MONTHS_EN[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  }

  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return `${diffMin} 分钟前`;

  if (isSameDay(date, now)) {
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 6) return `${diffHours} 小时前`;
    return `今天 ${formatTimeHM(date)}`;
  }

  if (isYesterday(date, now)) {
    return `昨天 ${formatTimeHM(date)}`;
  }

  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${formatTimeHM(date)}`;
  }

  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

export function formatFullDateTime(
  iso: string,
  lang: ResolvedLanguage = getActiveLanguage()
): string {
  const date = new Date(iso);
  if (lang === 'en') {
    return `${WEEKDAYS_EN[date.getDay()]}, ${MONTHS_EN[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} ${formatTimeHM(date)}`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAYS_ZH[date.getDay()]} ${formatTimeHM(date)}`;
}

export function formatReminderLabel(
  iso: string,
  now = new Date(),
  lang: ResolvedLanguage = getActiveLanguage()
): string {
  const target = new Date(iso);
  const timeStr = formatTimeHM(target);

  if (lang === 'en') {
    if (isSameDay(target, now)) return `Today ${timeStr}`;
    if (isTomorrow(target, now)) return `Tomorrow ${timeStr}`;
    if (isYesterday(target, now)) return `Yesterday ${timeStr}`;

    const diffDays = Math.ceil((target.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays > 1 && diffDays <= 6) {
      return `${WEEKDAYS_EN[target.getDay()]} ${timeStr}`;
    }

    if (target.getFullYear() === now.getFullYear()) {
      return `${MONTHS_EN[target.getMonth()]} ${target.getDate()} ${timeStr}`;
    }

    return `${target.getFullYear()}/${pad2(target.getMonth() + 1)}/${pad2(target.getDate())} ${timeStr}`;
  }

  if (isSameDay(target, now)) {
    return `今天 ${timeStr}`;
  }
  if (isTomorrow(target, now)) {
    return `明天 ${timeStr}`;
  }
  if (isYesterday(target, now)) {
    return `昨天 ${timeStr}`;
  }

  const diffDays = Math.ceil((target.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays > 1 && diffDays <= 6) {
    return `${WEEKDAYS_ZH[target.getDay()]} ${timeStr}`;
  }

  if (target.getFullYear() === now.getFullYear()) {
    return `${target.getMonth() + 1}月${target.getDate()}日 ${timeStr}`;
  }

  return `${target.getFullYear()}/${pad2(target.getMonth() + 1)}/${pad2(target.getDate())} ${timeStr}`;
}

export function isNoteOverdue(note: Note, now = new Date()): boolean {
  if (note.reminderStatus !== 'pending' || !note.reminderAt) return false;
  return new Date(note.reminderAt).getTime() < now.getTime();
}

export interface ReminderGroups {
  overdue: Note[];
  today: Note[];
  upcoming: Note[];
  completed: Note[];
}

export function groupReminderNotes(notes: Note[], now = new Date()): ReminderGroups {
  const overdue: Note[] = [];
  const today: Note[] = [];
  const upcoming: Note[] = [];
  const completed: Note[] = [];

  for (const note of notes) {
    if (note.reminderStatus === 'none' || !note.reminderAt) continue;

    if (note.reminderStatus === 'completed') {
      completed.push(note);
      continue;
    }

    const target = new Date(note.reminderAt);
    if (target.getTime() < now.getTime()) {
      overdue.push(note);
    } else if (isSameDay(target, now)) {
      today.push(note);
    } else {
      upcoming.push(note);
    }
  }

  const byReminderAsc = (a: Note, b: Note) =>
    new Date(a.reminderAt!).getTime() - new Date(b.reminderAt!).getTime();

  const byCompletedDesc = (a: Note, b: Note) => {
    const aTime = new Date(a.completedAt ?? a.updatedAt).getTime();
    const bTime = new Date(b.completedAt ?? b.updatedAt).getTime();
    return bTime - aTime;
  };

  overdue.sort(byReminderAsc);
  today.sort(byReminderAsc);
  upcoming.sort(byReminderAsc);
  completed.sort(byCompletedDesc);

  return { overdue, today, upcoming, completed };
}

export interface QuickReminderPreset {
  id: string;
  label: string;
  sublabel: string;
  icon: 'time-outline' | 'moon-outline' | 'sunny-outline' | 'calendar-outline';
  date: Date;
}

export function getQuickReminderPresets(
  settings: AppSettings,
  now = new Date(),
  lang: ResolvedLanguage = getActiveLanguage()
): QuickReminderPreset[] {
  const inOneHour = new Date(now.getTime() + 60 * 60 * 1000);
  inOneHour.setSeconds(0, 0);

  const tonight = new Date(now);
  tonight.setHours(settings.eveningHour, settings.eveningMinute, 0, 0);
  const tonightPassed = tonight.getTime() <= now.getTime() + 5 * 60 * 1000;
  if (tonightPassed) {
    tonight.setDate(tonight.getDate() + 1);
  }

  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(now.getDate() + 1);
  tomorrowMorning.setHours(settings.morningHour, settings.morningMinute, 0, 0);

  const weekend = new Date(now);
  const day = now.getDay();
  let daysUntilSat = (6 - day + 7) % 7;
  if (daysUntilSat === 0 && now.getHours() >= 10) {
    daysUntilSat = 7;
  }
  weekend.setDate(now.getDate() + daysUntilSat);
  weekend.setHours(10, 0, 0, 0);

  if (lang === 'en') {
    return [
      {
        id: 'in-1h',
        label: 'In 1 Hour',
        sublabel: formatTimeHM(inOneHour),
        icon: 'time-outline',
        date: inOneHour,
      },
      {
        id: 'tonight',
        label: tonightPassed ? 'Tomorrow Eve' : 'Tonight',
        sublabel: `${tonightPassed ? 'Tmrw ' : ''}${formatTimeHM(tonight)}`,
        icon: 'moon-outline',
        date: tonight,
      },
      {
        id: 'tomorrow-morning',
        label: 'Tomorrow AM',
        sublabel: `Tmrw ${formatTimeHM(tomorrowMorning)}`,
        icon: 'sunny-outline',
        date: tomorrowMorning,
      },
      {
        id: 'weekend',
        label: 'This Weekend',
        sublabel: `${MONTHS_EN[weekend.getMonth()]} ${weekend.getDate()} Sat 10:00`,
        icon: 'calendar-outline',
        date: weekend,
      },
    ];
  }

  return [
    {
      id: 'in-1h',
      label: '1 小时后',
      sublabel: formatTimeHM(inOneHour),
      icon: 'time-outline',
      date: inOneHour,
    },
    {
      id: 'tonight',
      label: tonightPassed ? '明晚' : '今晚',
      sublabel: `${tonightPassed ? '明天 ' : ''}${formatTimeHM(tonight)}`,
      icon: 'moon-outline',
      date: tonight,
    },
    {
      id: 'tomorrow-morning',
      label: '明早',
      sublabel: `明天 ${formatTimeHM(tomorrowMorning)}`,
      icon: 'sunny-outline',
      date: tomorrowMorning,
    },
    {
      id: 'weekend',
      label: '本周末',
      sublabel: `${weekend.getMonth() + 1}/${weekend.getDate()} 周六 10:00`,
      icon: 'calendar-outline',
      date: weekend,
    },
  ];
}

export function getSuggestedPostponeDate(settings: AppSettings, now = new Date()): Date {
  const tonight = new Date(now);
  tonight.setHours(settings.eveningHour, settings.eveningMinute, 0, 0);
  if (tonight.getTime() > now.getTime() + 30 * 60 * 1000) {
    return tonight;
  }
  const inOneHour = new Date(now.getTime() + 60 * 60 * 1000);
  inOneHour.setSeconds(0, 0);
  return inOneHour;
}

export function getRemainingTrashDays(
  deletedAtIso: string,
  retentionDays = 30,
  now = new Date()
): number {
  const deletedMs = new Date(deletedAtIso).getTime();
  const expireMs = deletedMs + retentionDays * 24 * 60 * 60 * 1000;
  const remainingMs = expireMs - now.getTime();
  return Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
}
