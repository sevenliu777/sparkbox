export type ReminderStatus = 'none' | 'pending' | 'completed';

export type RepeatRule = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

export const REPEAT_OPTIONS: { value: RepeatRule; label: string; shortLabel: string }[] = [
  { value: 'none', label: '不重复', shortLabel: '' },
  { value: 'daily', label: '每天', shortLabel: '每天' },
  { value: 'weekdays', label: '工作日', shortLabel: '工作日' },
  { value: 'weekly', label: '每周', shortLabel: '每周' },
  { value: 'monthly', label: '每月', shortLabel: '每月' },
];

export const TRASH_RETENTION_DAYS = 30;

export interface NoteImageAttachment {
  id: string;
  type: 'image';
  localUri: string;
  remoteUrl?: string | null;
  width?: number;
  height?: number;
}

export interface NoteLinkAttachment {
  id: string;
  type: 'link';
  url: string;
  title: string;
  description?: string;
  domain: string;
  imageUrl?: string;
}

export type NoteAttachment = NoteImageAttachment | NoteLinkAttachment;

export interface Note {
  id: string;
  content: string;
  isPinned: boolean;
  reminderAt: string | null;
  reminderStatus: ReminderStatus;
  repeatRule: RepeatRule;
  notificationId: string | null;
  completedAt: string | null;
  deletedAt: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  attachments: NoteAttachment[];
}

export interface TagWithCount {
  id: string;
  name: string;
  count: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TagSyncRecord {
  id: string;
  name: string;
  sortOrder: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';
export type LanguagePreference = 'system' | 'zh' | 'en';
export type ResolvedLanguage = 'zh' | 'en';
export type NoteSortMode = 'time' | 'manual';

export const PERSISTENT_REMINDER_INTERVAL_OPTIONS = [5, 10, 15, 20, 30, 60] as const;

export interface AppSettings {
  themePreference: ThemePreference;
  languagePreference: LanguagePreference;
  noteSortMode: NoteSortMode;
  morningHour: number;
  morningMinute: number;
  eveningHour: number;
  eveningMinute: number;
  persistentReminderEnabled: boolean;
  persistentReminderIntervalMin: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  themePreference: 'system',
  languagePreference: 'system',
  noteSortMode: 'time',
  morningHour: 9,
  morningMinute: 0,
  eveningHour: 20,
  eveningMinute: 0,
  persistentReminderEnabled: true,
  persistentReminderIntervalMin: 20,
};

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  autoSync: boolean;
}

export const DEFAULT_SUPABASE_CONFIG: SupabaseConfig = {
  url: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  anonKey:
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
    '',
  autoSync: true,
};

export type SyncState = 'idle' | 'syncing' | 'synced' | 'error';

export type InboxFilter =
  | { type: 'all' }
  | { type: 'with_reminder' }
  | { type: 'pinned' }
  | { type: 'tag'; tag: string };

export interface ComposerOptions {
  initialTag?: string;
  defaultReminder?: boolean;
}
