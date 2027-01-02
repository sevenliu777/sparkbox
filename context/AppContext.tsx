import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, useColorScheme } from 'react-native';

import { Palettes, type ResolvedTheme, type ThemePalette } from '@/constants/theme';
import {
  resolveLanguage,
  setActiveLanguage,
  tr,
} from '@/i18n';
import {
  createNoteRecord,
  createTagRecord,
  emptyTrashRecords,
  getAllNotes,
  getAllNotesIncludingDeleted,
  getNoteById,
  getTagsWithCounts,
  getTrashedNotes,
  initDatabase,
  permanentlyDeleteNoteRecord,
  purgeExpiredTrashRecords,
  rebalanceNotesSortOrderRecords,
  removeTagAcrossNotes,
  renameTagAcrossNotes,
  reorderTagsRecords,
  restoreNoteRecord,
  softDeleteNoteRecord,
  updateNoteAttachmentsRecord,
  updateNoteContentRecord,
  updateNotePinRecord,
  updateNoteReminderRecord,
  updateNoteSortOrderRecord,
} from '@/services/database';
import {
  buildFallbackLinkAttachment,
  extractUrls,
  fetchLinkMetadata,
} from '@/services/linkPreview';
import { cleanupOrphanLocalImages, deleteLocalImageFiles } from '@/services/media';
import {
  cancelAllNotificationsForNote,
  configureNotifications,
  getNotificationPermissionState,
  hasPendingBackgroundNotificationAction,
  registerNotificationCategories,
  requestNotificationPermission,
  syncAllScheduledReminderNotifications,
  syncAppBadgeCount,
  type NotificationPermissionState,
} from '@/services/notifications';
import {
  hasSeededWelcomeNotes,
  loadLastSyncedAt,
  loadSettings,
  loadSupabaseConfig,
  markWelcomeNotesSeeded,
  saveLastSyncedAt,
  saveSettings,
  saveSupabaseConfig,
} from '@/services/settings';
import {
  getCurrentSupabaseUser,
  isSupabaseConfigured,
  resetSupabaseClientCache,
  signInSupabase,
  signOutSupabase,
  signUpSupabase,
} from '@/services/supabase';
import { runSupabaseSync, type SyncResult } from '@/services/sync';
import { syncSparkBoxWidgets } from '@/services/widgets';
import {
  DEFAULT_SETTINGS,
  DEFAULT_SUPABASE_CONFIG,
  TRASH_RETENTION_DAYS,
  type AppSettings,
  type ComposerOptions,
  type Note,
  type NoteAttachment,
  type RepeatRule,
  type ResolvedLanguage,
  type SupabaseConfig,
  type SyncState,
  type TagWithCount,
} from '@/types';
import {
  computeNextRepeatDate,
  formatReminderLabel,
  formatRepeatRuleLabel,
  formatTimeHM,
  getSuggestedPostponeDate,
  groupReminderNotes,
} from '@/utils/date';
import { triggerLightHaptic, triggerSuccessHaptic } from '@/utils/haptics';
import { sanitizeTagName } from '@/utils/tags';

export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastState {
  id: number;
  message: string;
  tone: 'default' | 'success' | 'danger';
  action?: ToastAction;
}

interface AppContextValue {
  isReady: boolean;
  notes: Note[];
  trashedNotes: Note[];
  tags: TagWithCount[];
  settings: AppSettings;
  supabaseConfig: SupabaseConfig;
  cloudUserEmail: string | null;
  syncState: SyncState;
  lastSyncedAt: string | null;
  syncError: string | null;
  resolvedTheme: ResolvedTheme;
  resolvedLanguage: ResolvedLanguage;
  t: (zh: string, en: string) => string;
  palette: ThemePalette;
  permissionState: NotificationPermissionState;
  pendingBadgeCount: number;

  // Modals & Toast
  composerVisible: boolean;
  composerOptions: ComposerOptions;
  openComposer: (options?: ComposerOptions) => void;
  closeComposer: () => void;
  composerFocusToken: number;
  requestFocusComposer: () => void;

  reminderPickerNote: Note | null;
  openReminderPicker: (note: Note) => void;
  closeReminderPicker: () => void;

  showToast: (message: string, tone?: ToastState['tone'], action?: ToastAction) => void;
  dismissToast: () => void;

  // Data mutations
  refreshData: () => Promise<void>;
  refreshPermission: () => Promise<NotificationPermissionState>;
  requestPermission: () => Promise<NotificationPermissionState>;
  createNote: (
    content: string,
    reminderDate?: Date | null,
    repeatRule?: RepeatRule,
    attachments?: NoteAttachment[]
  ) => Promise<Note | null>;
  updateNoteContent: (id: string, content: string) => Promise<Note | null>;
  updateNoteAttachments: (id: string, attachments: NoteAttachment[]) => Promise<void>;
  togglePin: (id: string) => Promise<void>;
  reorderNoteInList: (orderedSubset: Note[], fromIndex: number, toIndex: number) => Promise<void>;
  setNoteReminder: (id: string, date: Date, repeatRule?: RepeatRule) => Promise<void>;
  snoozeNoteReminder: (id: string, minutes?: number) => Promise<void>;
  clearNoteReminder: (id: string) => Promise<void>;
  completeReminder: (id: string) => Promise<void>;
  toggleReminderComplete: (id: string) => Promise<void>;
  stopRepeatAndComplete: (id: string) => Promise<void>;
  postponeAllOverdueToToday: () => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  restoreNote: (id: string) => Promise<void>;
  permanentlyDeleteNote: (id: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
  createTag: (rawName: string) => Promise<{ ok: boolean; name?: string; error?: string }>;
  renameTag: (oldName: string, newRawName: string) => Promise<{ ok: boolean; error?: string }>;
  removeTag: (tagName: string) => Promise<void>;
  reorderTags: (orderedNames: string[]) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  updateSupabaseConfig: (patch: Partial<SupabaseConfig>) => Promise<void>;
  signInCloud: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUpCloud: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; needsEmailConfirm?: boolean; error?: string }>;
  signOutCloud: () => Promise<void>;
  triggerSync: (manual?: boolean) => Promise<SyncResult>;
}

const AppContext = createContext<AppContextValue | null>(null);
const ToastStateContext = createContext<ToastState | null>(null);

const FOREGROUND_SYNC_COOLDOWN_MS = 30 * 1000;
const FOREGROUND_REFRESH_COOLDOWN_MS = 3 * 1000;
const TRASH_PURGE_COOLDOWN_MS = 60 * 60 * 1000;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [isReady, setIsReady] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [trashedNotes, setTrashedNotes] = useState<Note[]>([]);
  const [tags, setTags] = useState<TagWithCount[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(DEFAULT_SUPABASE_CONFIG);
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [permissionState, setPermissionState] =
    useState<NotificationPermissionState>('undetermined');

  const [composerVisible, setComposerVisible] = useState(false);
  const [composerOptions, setComposerOptions] = useState<ComposerOptions>({});
  const [composerFocusToken, setComposerFocusToken] = useState(0);
  const [reminderPickerNoteId, setReminderPickerNoteId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSyncingRef = useRef(false);
  const lastForegroundSyncMsRef = useRef(0);
  const lastForegroundRefreshMsRef = useRef(0);
  const lastTrashPurgeMsRef = useRef(0);
  const supabaseConfigRef = useRef(supabaseConfig);
  const cloudUserEmailRef = useRef(cloudUserEmail);
  const settingsRef = useRef(settings);
  const notesRef = useRef(notes);
  supabaseConfigRef.current = supabaseConfig;
  cloudUserEmailRef.current = cloudUserEmail;
  settingsRef.current = settings;
  notesRef.current = notes;

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastState['tone'] = 'default', action?: ToastAction) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), message, tone, action });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
      }, action ? 4600 : 2800);
    },
    []
  );

  const refreshData = useCallback(async () => {
    const [nextNotes, nextTrashed, nextTags] = await Promise.all([
      getAllNotes(),
      getTrashedNotes(),
      getTagsWithCounts(),
    ]);
    notesRef.current = nextNotes;
    setNotes(nextNotes);
    setTrashedNotes(nextTrashed);
    setTags(nextTags);

    const groups = groupReminderNotes(nextNotes);
    await syncAppBadgeCount(groups.overdue.length + groups.today.length);
    syncSparkBoxWidgets(nextNotes);
    syncAllScheduledReminderNotifications(nextNotes, settingsRef.current).catch(() => {});
  }, []);

  const triggerSync = useCallback(
    async (manual = false): Promise<SyncResult> => {
      const cfg = supabaseConfigRef.current;
      if (!isSupabaseConfigured(cfg) || !cloudUserEmailRef.current) {
        return {
          ok: false,
          pushed: 0,
          pulled: 0,
          uploadedImages: 0,
          error: tr('尚未登录云同步', 'Not signed in to cloud sync'),
        };
      }
      if (isSyncingRef.current) {
        return {
          ok: false,
          pushed: 0,
          pulled: 0,
          uploadedImages: 0,
          error: tr('正在同步中', 'Sync already in progress'),
        };
      }

      isSyncingRef.current = true;
      setSyncState('syncing');
      setSyncError(null);

      try {
        const result = await runSupabaseSync(cfg);
        if (result.ok) {
          const syncedAt = result.syncedAt ?? new Date().toISOString();
          setLastSyncedAt(syncedAt);
          setSyncState('synced');
          await saveLastSyncedAt(syncedAt);
          await refreshData();
          if (manual) {
            triggerSuccessHaptic();
            const summary =
              result.pushed === 0 && result.pulled === 0 && result.uploadedImages === 0
                ? tr('云端已是最新状态', 'Cloud is already up to date')
                : tr(
                    `同步完成（上传 ${result.pushed} · 拉取 ${result.pulled}${
                      result.uploadedImages > 0 ? ` · 图片 ${result.uploadedImages}` : ''
                    }）`,
                    `Synced (pushed ${result.pushed} · pulled ${result.pulled}${
                      result.uploadedImages > 0 ? ` · images ${result.uploadedImages}` : ''
                    })`
                  );
            showToast(summary, 'success');
          }
        } else {
          setSyncState('error');
          setSyncError(result.error ?? tr('同步失败', 'Sync failed'));
          if (manual && result.error) {
            showToast(result.error, 'danger');
          }
        }
        return result;
      } finally {
        isSyncingRef.current = false;
      }
    },
    [refreshData, showToast]
  );

  const scheduleAutoSync = useCallback(() => {
    const cfg = supabaseConfigRef.current;
    if (!cfg.autoSync || !isSupabaseConfigured(cfg) || !cloudUserEmailRef.current) return;
    if (autoSyncTimerRef.current) clearTimeout(autoSyncTimerRef.current);
    autoSyncTimerRef.current = setTimeout(() => {
      triggerSync(false).catch(() => {});
    }, 1800);
  }, [triggerSync]);

  const enrichLinksInBackground = useCallback(
    (noteId: string, content: string, existingAttachments: NoteAttachment[]) => {
      const urls = extractUrls(content).slice(0, 3);
      if (urls.length === 0) return;

      (async () => {
        const fetched = await Promise.all(urls.map((u) => fetchLinkMetadata(u)));
        const latest = await getNoteById(noteId);
        if (!latest || latest.deletedAt) return;

        const nonLinkAttachments = (latest.attachments.length ? latest.attachments : existingAttachments).filter(
          (a) => a.type !== 'link'
        );
        const merged: NoteAttachment[] = [...nonLinkAttachments, ...fetched];
        await updateNoteAttachmentsRecord(noteId, merged, false);
        await refreshData();
        scheduleAutoSync();
      })().catch(() => {});
    },
    [refreshData, scheduleAutoSync]
  );

  const refreshPermission = useCallback(async () => {
    const next = await getNotificationPermissionState();
    setPermissionState(next);
    return next;
  }, []);

  const requestPermission = useCallback(async () => {
    const next = await requestNotificationPermission();
    setPermissionState(next);
    if (next === 'granted') {
      syncAllScheduledReminderNotifications(notesRef.current, settingsRef.current).catch(() => {});
    }
    return next;
  }, []);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      await initDatabase();
      await purgeExpiredTrashRecords(TRASH_RETENTION_DAYS);
      lastTrashPurgeMsRef.current = Date.now();
      getAllNotesIncludingDeleted()
        .then((allForSweep) => cleanupOrphanLocalImages(allForSweep))
        .catch(() => {});

      const [
        loadedSettings,
        loadedSupabase,
        loadedLastSync,
        permState,
        alreadySeeded,
      ] = await Promise.all([
        loadSettings(),
        loadSupabaseConfig(),
        loadLastSyncedAt(),
        getNotificationPermissionState(),
        hasSeededWelcomeNotes(),
      ]);

      const initialLang = resolveLanguage(loadedSettings.languagePreference);
      setActiveLanguage(initialLang);
      configureNotifications(initialLang);

      if (!alreadySeeded) {
        const existing = await getAllNotes();
        if (existing.length === 0) {
          const now = Date.now();
          const tomorrowMorning = new Date(now);
          tomorrowMorning.setDate(tomorrowMorning.getDate() + 1);
          tomorrowMorning.setHours(9, 0, 0, 0);

          await createNoteRecord({
            content: tr(
              '欢迎翻开闪念箱。直接在下方输入栏随手记下灵光一现的想法，正文里写 #标签 就会自动归类，长按发送键还能直接语音转文字。#使用指南 #灵感',
              'Welcome to SparkBox. Capture fleeting ideas right in the bottom composer, add #tags inline to organize automatically, and long-press the send button for offline voice capture. #guide #ideas',
              initialLang
            ),
            isPinned: true,
            createdAt: new Date(now - 2 * 60 * 1000).toISOString(),
          });

          await createNoteRecord({
            content: tr(
              '每天花 5 分钟翻看昨天记下的碎片灵感，把值得落地的一键设为定时或周期性重复提醒。#使用指南 #习惯',
              'Spend 5 minutes each day reviewing yesterday’s sparks and turning actionable ones into one-tap or recurring reminders. #guide #habits',
              initialLang
            ),
            reminderAt: tomorrowMorning.toISOString(),
            reminderStatus: 'pending',
            repeatRule: 'daily',
            createdAt: new Date(now - 60 * 1000).toISOString(),
          });
        }
        await markWelcomeNotesSeeded();
      }

      const [initialNotes, initialTrashed, initialTags] = await Promise.all([
        getAllNotes(),
        getTrashedNotes(),
        getTagsWithCounts(),
      ]);

      if (!mounted) return;
      settingsRef.current = loadedSettings;
      notesRef.current = initialNotes;
      supabaseConfigRef.current = loadedSupabase;
      setSettings(loadedSettings);
      setSupabaseConfig(loadedSupabase);
      setLastSyncedAt(loadedLastSync);
      setPermissionState(permState);
      setNotes(initialNotes);
      setTrashedNotes(initialTrashed);
      setTags(initialTags);
      setIsReady(true);

      const groups = groupReminderNotes(initialNotes);
      await syncAppBadgeCount(groups.overdue.length + groups.today.length);
      syncSparkBoxWidgets(initialNotes);
      if (!hasPendingBackgroundNotificationAction()) {
        syncAllScheduledReminderNotifications(initialNotes, loadedSettings).catch(() => {});
      }

      // Resolve cloud session & initial sync asynchronously so startup and background notification
      // actions are never delayed by network latency
      if (isSupabaseConfigured(loadedSupabase)) {
        getCurrentSupabaseUser(loadedSupabase)
          .then((user) => {
            if (!mounted) return;
            const email = user?.email ?? null;
            setCloudUserEmail(email);
            cloudUserEmailRef.current = email;
            if (email && loadedSupabase.autoSync) {
              runSupabaseSync(loadedSupabase)
                .then(async (res) => {
                  if (!mounted) return;
                  if (res.ok && res.syncedAt) {
                    setLastSyncedAt(res.syncedAt);
                    setSyncState('synced');
                    await saveLastSyncedAt(res.syncedAt);
                    await refreshData();
                  }
                })
                .catch(() => {});
            }
          })
          .catch(() => {});
      }
    }

    bootstrap().catch(() => {
      if (mounted) setIsReady(true);
    });

    return () => {
      mounted = false;
    };
  }, [refreshData]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = Date.now();

      if (now - lastTrashPurgeMsRef.current >= TRASH_PURGE_COOLDOWN_MS) {
        lastTrashPurgeMsRef.current = now;
        purgeExpiredTrashRecords(TRASH_RETENTION_DAYS).catch(() => {});
      }

      if (now - lastForegroundRefreshMsRef.current >= FOREGROUND_REFRESH_COOLDOWN_MS) {
        lastForegroundRefreshMsRef.current = now;
        refreshPermission().catch(() => {});
        refreshData().catch(() => {});
      }

      if (
        supabaseConfigRef.current.autoSync &&
        cloudUserEmailRef.current &&
        now - lastForegroundSyncMsRef.current >= FOREGROUND_SYNC_COOLDOWN_MS
      ) {
        lastForegroundSyncMsRef.current = now;
        triggerSync(false).catch(() => {});
      }
    });
    return () => subscription.remove();
  }, [refreshPermission, refreshData, triggerSync]);

  const resolvedTheme: ResolvedTheme = useMemo(() => {
    if (settings.themePreference === 'light' || settings.themePreference === 'dark') {
      return settings.themePreference;
    }
    return systemScheme === 'dark' ? 'dark' : 'light';
  }, [settings.themePreference, systemScheme]);

  const resolvedLanguage: ResolvedLanguage = useMemo(() => {
    const next = resolveLanguage(settings.languagePreference);
    setActiveLanguage(next);
    return next;
  }, [settings.languagePreference]);

  const t = useCallback(
    (zh: string, en: string) => (resolvedLanguage === 'en' ? en : zh),
    [resolvedLanguage]
  );

  const palette = Palettes[resolvedTheme];

  const pendingBadgeCount = useMemo(() => {
    const groups = groupReminderNotes(notes);
    return groups.overdue.length + groups.today.length;
  }, [notes]);

  const reminderPickerNote = useMemo(
    () => (reminderPickerNoteId ? notes.find((n) => n.id === reminderPickerNoteId) ?? null : null),
    [notes, reminderPickerNoteId]
  );

  const openComposer = useCallback((options: ComposerOptions = {}) => {
    triggerLightHaptic();
    setComposerOptions(options);
    setComposerVisible(true);
  }, []);

  const closeComposer = useCallback(() => {
    setComposerVisible(false);
  }, []);

  const requestFocusComposer = useCallback(() => {
    setComposerFocusToken((n) => n + 1);
  }, []);

  const openReminderPicker = useCallback((note: Note) => {
    triggerLightHaptic();
    setReminderPickerNoteId(note.id);
  }, []);

  const closeReminderPicker = useCallback(() => {
    setReminderPickerNoteId(null);
  }, []);

  const createNote = useCallback(
    async (
      rawContent: string,
      reminderDate?: Date | null,
      repeatRule: RepeatRule = 'none',
      attachments: NoteAttachment[] = []
    ): Promise<Note | null> => {
      const content = rawContent.trim();
      if (!content && attachments.length === 0) return null;

      const effectiveRepeat: RepeatRule = reminderDate ? repeatRule : 'none';
      const urls = extractUrls(content).slice(0, 3);
      const initialLinkCards = urls.map((u) => buildFallbackLinkAttachment(u));
      const combinedAttachments: NoteAttachment[] = [
        ...attachments.filter((a) => a.type !== 'link'),
        ...initialLinkCards,
      ];

      const created = await createNoteRecord({
        content,
        reminderAt: reminderDate ? reminderDate.toISOString() : null,
        reminderStatus: reminderDate ? 'pending' : 'none',
        repeatRule: effectiveRepeat,
        attachments: combinedAttachments,
      });

      if (reminderDate) {
        await requestPermission();
      }

      triggerSuccessHaptic();
      await refreshData();
      scheduleAutoSync();

      if (urls.length > 0) {
        enrichLinksInBackground(created.id, content, combinedAttachments);
      }

      if (reminderDate) {
        const repeatTag = formatRepeatRuleLabel(effectiveRepeat);
        showToast(
          tr(
            `已存入并设提醒：${formatReminderLabel(reminderDate.toISOString())}${
              repeatTag ? ` · ${repeatTag}` : ''
            }`,
            `Saved with reminder: ${formatReminderLabel(reminderDate.toISOString())}${
              repeatTag ? ` · ${repeatTag}` : ''
            }`
          ),
          'success'
        );
      } else {
        showToast(tr('已记入闪念箱', 'Saved to SparkBox'), 'success');
      }
      return created;
    },
    [refreshData, requestPermission, scheduleAutoSync, enrichLinksInBackground, showToast]
  );

  const updateNoteContent = useCallback(
    async (id: string, rawContent: string): Promise<Note | null> => {
      const content = rawContent.trim();
      const existing = notes.find((n) => n.id === id) ?? (await getNoteById(id));
      if (!content && (!existing || existing.attachments.length === 0)) return null;

      const updated = await updateNoteContentRecord(id, content);

      const urls = extractUrls(content);
      if (existing) {
        const existingUrls = existing.attachments
          .filter((a) => a.type === 'link')
          .map((a) => a.url);
        const urlsChanged =
          urls.length !== existingUrls.length || urls.some((u, i) => u !== existingUrls[i]);
        if (urlsChanged) {
          const imagesOnly = existing.attachments.filter((a) => a.type !== 'link');
          const fallbacks = urls.slice(0, 3).map((u) => buildFallbackLinkAttachment(u));
          await updateNoteAttachmentsRecord(id, [...imagesOnly, ...fallbacks], false);
          if (urls.length > 0) {
            enrichLinksInBackground(id, content, [...imagesOnly, ...fallbacks]);
          }
        }
      }

      await refreshData();
      scheduleAutoSync();
      return updated;
    },
    [notes, refreshData, scheduleAutoSync, enrichLinksInBackground]
  );

  const updateNoteAttachments = useCallback(
    async (id: string, attachments: NoteAttachment[]) => {
      const prevNote = notes.find((n) => n.id === id) ?? (await getNoteById(id));
      await updateNoteAttachmentsRecord(id, attachments, false);
      if (prevNote) {
        const nextIds = new Set(attachments.map((a) => a.id));
        const removed = prevNote.attachments.filter((a) => !nextIds.has(a.id));
        deleteLocalImageFiles(removed);
      }
      await refreshData();
      scheduleAutoSync();
    },
    [notes, refreshData, scheduleAutoSync]
  );

  const togglePin = useCallback(
    async (id: string) => {
      const target = notes.find((n) => n.id === id) ?? (await getNoteById(id));
      if (!target) return;
      const nextPinned = !target.isPinned;
      await updateNotePinRecord(id, nextPinned);
      triggerLightHaptic();
      await refreshData();
      scheduleAutoSync();
      showToast(nextPinned ? tr('已置顶灵感', 'Note pinned') : tr('已取消置顶', 'Note unpinned'));
    },
    [notes, refreshData, scheduleAutoSync, showToast]
  );

  const reorderNoteInList = useCallback(
    async (orderedSubset: Note[], fromIndex: number, toIndex: number) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= orderedSubset.length ||
        toIndex >= orderedSubset.length
      ) {
        return;
      }

      const nextSubset = [...orderedSubset];
      const [moved] = nextSubset.splice(fromIndex, 1);
      nextSubset.splice(toIndex, 0, moved);

      const prevNeighbor = toIndex > 0 ? nextSubset[toIndex - 1] : null;
      const nextNeighbor = toIndex < nextSubset.length - 1 ? nextSubset[toIndex + 1] : null;

      let newOrder = moved.sortOrder;
      let needsRebalance = false;

      if (!prevNeighbor && nextNeighbor) {
        newOrder = nextNeighbor.sortOrder - 1000;
      } else if (prevNeighbor && !nextNeighbor) {
        newOrder = prevNeighbor.sortOrder + 1000;
      } else if (prevNeighbor && nextNeighbor) {
        const gap = nextNeighbor.sortOrder - prevNeighbor.sortOrder;
        if (gap <= 0.001) {
          needsRebalance = true;
        } else {
          newOrder = prevNeighbor.sortOrder + gap / 2;
        }
      } else {
        return;
      }

      if (needsRebalance) {
        const fullSorted = [...notes].sort((a, b) =>
          a.sortOrder !== b.sortOrder
            ? a.sortOrder - b.sortOrder
            : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        const subsetIds = new Set(nextSubset.map((n) => n.id));
        let cursor = 0;
        const rebalancedIds = fullSorted.map((n) =>
          subsetIds.has(n.id) ? nextSubset[cursor++].id : n.id
        );
        const orderById = new Map(rebalancedIds.map((id, idx) => [id, idx * 1000]));
        setNotes((prev) =>
          prev.map((n) => (orderById.has(n.id) ? { ...n, sortOrder: orderById.get(n.id)! } : n))
        );
        await rebalanceNotesSortOrderRecords(rebalancedIds);
      } else {
        setNotes((prev) =>
          prev.map((n) => (n.id === moved.id ? { ...n, sortOrder: newOrder } : n))
        );
        await updateNoteSortOrderRecord(moved.id, newOrder);
      }

      await refreshData();
      scheduleAutoSync();
    },
    [notes, refreshData, scheduleAutoSync]
  );

  const setNoteReminder = useCallback(
    async (id: string, date: Date, repeatRule?: RepeatRule) => {
      const target = notes.find((n) => n.id === id) ?? (await getNoteById(id));
      if (!target) return;

      const nextRepeat = repeatRule ?? target.repeatRule ?? 'none';

      await cancelAllNotificationsForNote(id, target.notificationId);

      await updateNoteReminderRecord(id, {
        reminderAt: date.toISOString(),
        reminderStatus: 'pending',
        repeatRule: nextRepeat,
        notificationId: null,
        completedAt: null,
      });

      const perm = await requestPermission();
      triggerSuccessHaptic();
      await refreshData();
      scheduleAutoSync();

      if (perm === 'denied') {
        showToast(
          tr('提醒已保存，但系统通知权限未开启', 'Reminder saved, but system notifications are off'),
          'danger'
        );
      } else {
        const repeatTag = formatRepeatRuleLabel(nextRepeat);
        showToast(
          tr(
            `已设提醒：${formatReminderLabel(date.toISOString())}${repeatTag ? ` · ${repeatTag}` : ''}`,
            `Reminder set: ${formatReminderLabel(date.toISOString())}${repeatTag ? ` · ${repeatTag}` : ''}`
          ),
          'success'
        );
      }
    },
    [notes, refreshData, requestPermission, scheduleAutoSync, showToast]
  );

  const snoozeNoteReminder = useCallback(
    async (id: string, minutes = 15) => {
      const target = notes.find((n) => n.id === id) ?? (await getNoteById(id));
      if (!target || target.deletedAt) return;

      const snoozedDate = new Date(Date.now() + minutes * 60 * 1000);
      snoozedDate.setSeconds(0, 0);

      await cancelAllNotificationsForNote(id, target.notificationId);

      await updateNoteReminderRecord(id, {
        reminderAt: snoozedDate.toISOString(),
        reminderStatus: 'pending',
        repeatRule: target.repeatRule,
        notificationId: null,
        completedAt: null,
      });

      const isForeground = AppState.currentState === 'active';
      if (isForeground) {
        triggerSuccessHaptic();
      }
      await refreshData();
      if (isForeground) {
        scheduleAutoSync();
        showToast(
          tr(
            `已推迟 ${minutes} 分钟（${formatTimeHM(snoozedDate)} 再次提醒）`,
            `Snoozed ${minutes}m (next at ${formatTimeHM(snoozedDate)})`
          ),
          'success'
        );
      } else {
        triggerSync(false).catch(() => {});
      }
    },
    [notes, refreshData, scheduleAutoSync, showToast, triggerSync]
  );

  const clearNoteReminder = useCallback(
    async (id: string) => {
      const target = notes.find((n) => n.id === id) ?? (await getNoteById(id));
      if (!target) return;
      await cancelAllNotificationsForNote(id, target.notificationId);
      await updateNoteReminderRecord(id, {
        reminderAt: null,
        reminderStatus: 'none',
        repeatRule: 'none',
        notificationId: null,
        completedAt: null,
      });
      triggerLightHaptic();
      await refreshData();
      scheduleAutoSync();
      showToast(tr('已清除提醒，保留灵感', 'Reminder cleared; note kept'));
    },
    [notes, refreshData, scheduleAutoSync, showToast]
  );

  /**
   * Idempotent completion used by background/foreground notification "Mark Complete" actions:
   * never accidentally re-activates an already-completed one-time reminder.
   */
  const completeReminder = useCallback(
    async (id: string) => {
      const target = notesRef.current.find((n) => n.id === id) ?? (await getNoteById(id));
      if (!target || target.deletedAt || !target.reminderAt) return;

      const isForeground = AppState.currentState === 'active';

      if (target.reminderStatus === 'completed') {
        await cancelAllNotificationsForNote(id, target.notificationId);
        return;
      }

      if (target.repeatRule !== 'none') {
        const nextDate = computeNextRepeatDate(target.reminderAt, target.repeatRule);
        if (nextDate) {
          await cancelAllNotificationsForNote(id, target.notificationId);
          await updateNoteReminderRecord(id, {
            reminderAt: nextDate.toISOString(),
            reminderStatus: 'pending',
            repeatRule: target.repeatRule,
            notificationId: null,
            completedAt: new Date().toISOString(),
          });
          if (isForeground) {
            triggerSuccessHaptic();
          }
          await refreshData();
          if (isForeground) {
            scheduleAutoSync();
            const repeatTag = formatRepeatRuleLabel(target.repeatRule);
            showToast(
              tr(
                `本次已完成！下次提醒：${formatReminderLabel(nextDate.toISOString())}（${repeatTag}）`,
                `Done! Next reminder: ${formatReminderLabel(nextDate.toISOString())} (${repeatTag})`
              ),
              'success'
            );
          } else {
            triggerSync(false).catch(() => {});
          }
          return;
        }
      }

      await cancelAllNotificationsForNote(id, target.notificationId);
      await updateNoteReminderRecord(id, {
        reminderAt: target.reminderAt,
        reminderStatus: 'completed',
        repeatRule: target.repeatRule,
        notificationId: null,
        completedAt: new Date().toISOString(),
      });
      if (isForeground) {
        triggerSuccessHaptic();
      }
      await refreshData();
      if (isForeground) {
        scheduleAutoSync();
        showToast(
          tr('提醒已完成，灵感仍保留在收集箱', 'Reminder completed; note stays in Inbox'),
          'success'
        );
      } else {
        triggerSync(false).catch(() => {});
      }
    },
    [refreshData, scheduleAutoSync, showToast, triggerSync]
  );

  const toggleReminderComplete = useCallback(
    async (id: string) => {
      const target = notes.find((n) => n.id === id) ?? (await getNoteById(id));
      if (!target || target.deletedAt || !target.reminderAt) return;

      if (target.reminderStatus === 'pending' && target.repeatRule !== 'none') {
        const nextDate = computeNextRepeatDate(target.reminderAt, target.repeatRule);
        if (nextDate) {
          await cancelAllNotificationsForNote(id, target.notificationId);
          await updateNoteReminderRecord(id, {
            reminderAt: nextDate.toISOString(),
            reminderStatus: 'pending',
            repeatRule: target.repeatRule,
            notificationId: null,
            completedAt: new Date().toISOString(),
          });
          triggerSuccessHaptic();
          await refreshData();
          scheduleAutoSync();
          const repeatTag = formatRepeatRuleLabel(target.repeatRule);
          showToast(
            tr(
              `本次已完成！下次提醒：${formatReminderLabel(nextDate.toISOString())}（${repeatTag}）`,
              `Done! Next reminder: ${formatReminderLabel(nextDate.toISOString())} (${repeatTag})`
            ),
            'success'
          );
          return;
        }
      }

      if (target.reminderStatus === 'completed') {
        await updateNoteReminderRecord(id, {
          reminderAt: target.reminderAt,
          reminderStatus: 'pending',
          repeatRule: target.repeatRule,
          notificationId: null,
          completedAt: null,
        });
        triggerLightHaptic();
        await refreshData();
        scheduleAutoSync();
        showToast(tr('已重新激活提醒', 'Reminder reactivated'));
      } else {
        await cancelAllNotificationsForNote(id, target.notificationId);
        await updateNoteReminderRecord(id, {
          reminderAt: target.reminderAt,
          reminderStatus: 'completed',
          repeatRule: target.repeatRule,
          notificationId: null,
          completedAt: new Date().toISOString(),
        });
        triggerSuccessHaptic();
        await refreshData();
        scheduleAutoSync();
        showToast(
          tr('提醒已完成，灵感仍保留在收集箱', 'Reminder completed; note stays in Inbox'),
          'success'
        );
      }
    },
    [notes, refreshData, scheduleAutoSync, showToast]
  );

  const stopRepeatAndComplete = useCallback(
    async (id: string) => {
      const target = notes.find((n) => n.id === id) ?? (await getNoteById(id));
      if (!target || !target.reminderAt) return;
      await cancelAllNotificationsForNote(id, target.notificationId);
      await updateNoteReminderRecord(id, {
        reminderAt: target.reminderAt,
        reminderStatus: 'completed',
        repeatRule: 'none',
        notificationId: null,
        completedAt: new Date().toISOString(),
      });
      triggerSuccessHaptic();
      await refreshData();
      scheduleAutoSync();
      showToast(tr('已结束重复并归档完成', 'Repeat ended & marked complete'), 'success');
    },
    [notes, refreshData, scheduleAutoSync, showToast]
  );

  const postponeAllOverdueToToday = useCallback(async () => {
    const groups = groupReminderNotes(notes);
    if (groups.overdue.length === 0) return;

    const nextDate = getSuggestedPostponeDate(settings);
    for (const item of groups.overdue) {
      await cancelAllNotificationsForNote(item.id, item.notificationId);
      await updateNoteReminderRecord(item.id, {
        reminderAt: nextDate.toISOString(),
        reminderStatus: 'pending',
        repeatRule: item.repeatRule,
        notificationId: null,
        completedAt: null,
      });
    }

    triggerSuccessHaptic();
    await refreshData();
    scheduleAutoSync();
    showToast(
      tr(
        `已将 ${groups.overdue.length} 条逾期提醒顺延至 ${formatReminderLabel(nextDate.toISOString())}`,
        `Postponed ${groups.overdue.length} overdue reminder${groups.overdue.length > 1 ? 's' : ''} to ${formatReminderLabel(nextDate.toISOString())}`
      ),
      'success'
    );
  }, [notes, settings, refreshData, scheduleAutoSync, showToast]);

  const restoreNote = useCallback(
    async (id: string) => {
      const restored = await restoreNoteRecord(id);
      if (!restored) return;

      triggerSuccessHaptic();
      await refreshData();
      scheduleAutoSync();
      showToast(tr('已从回收站恢复灵感', 'Restored from Trash'), 'success');
    },
    [refreshData, scheduleAutoSync, showToast]
  );

  const deleteNote = useCallback(
    async (id: string) => {
      const target = notes.find((n) => n.id === id) ?? (await getNoteById(id));
      await cancelAllNotificationsForNote(id, target?.notificationId);
      await softDeleteNoteRecord(id);
      triggerLightHaptic();
      await refreshData();
      scheduleAutoSync();
      showToast(
        tr('已移入回收站（30天内可恢复）', 'Moved to Trash (recoverable for 30 days)'),
        'default',
        {
          label: tr('撤销', 'Undo'),
          onPress: () => {
            dismissToast();
            restoreNote(id).catch(() => {});
          },
        }
      );
    },
    [notes, refreshData, scheduleAutoSync, showToast, dismissToast, restoreNote]
  );

  const permanentlyDeleteNote = useCallback(
    async (id: string) => {
      const target = trashedNotes.find((n) => n.id === id) ?? (await getNoteById(id));
      await permanentlyDeleteNoteRecord(id);
      if (target?.attachments.length) {
        deleteLocalImageFiles(target.attachments);
      }
      triggerLightHaptic();
      await refreshData();
      showToast(tr('已彻底删除', 'Permanently deleted'));
    },
    [trashedNotes, refreshData, showToast]
  );

  const emptyTrash = useCallback(async () => {
    const toClean = trashedNotes.flatMap((n) => n.attachments);
    await emptyTrashRecords();
    if (toClean.length > 0) {
      deleteLocalImageFiles(toClean);
    }
    triggerLightHaptic();
    await refreshData();
    showToast(tr('回收站已清空', 'Trash emptied'));
  }, [trashedNotes, refreshData, showToast]);

  const createTag = useCallback(
    async (rawName: string): Promise<{ ok: boolean; name?: string; error?: string }> => {
      const cleanName = sanitizeTagName(rawName);
      if (!cleanName) {
        return {
          ok: false,
          error: tr(
            '标签名仅支持中英文、数字、下划线与连字符',
            'Tag names can only contain letters, numbers, underscores, and hyphens'
          ),
        };
      }
      if (tags.some((t) => t.name === cleanName)) {
        return {
          ok: false,
          error: tr(`标签 #${cleanName} 已存在`, `Tag #${cleanName} already exists`),
        };
      }
      await createTagRecord(cleanName);
      triggerSuccessHaptic();
      await refreshData();
      scheduleAutoSync();
      showToast(tr(`已创建标签 #${cleanName}`, `Created tag #${cleanName}`), 'success');
      return { ok: true, name: cleanName };
    },
    [tags, refreshData, scheduleAutoSync, showToast]
  );

  const renameTag = useCallback(
    async (oldName: string, newRawName: string): Promise<{ ok: boolean; error?: string }> => {
      const nextName = sanitizeTagName(newRawName);
      if (!nextName) {
        return {
          ok: false,
          error: tr(
            '标签名仅支持中英文、数字、下划线与连字符',
            'Tag names can only contain letters, numbers, underscores, and hyphens'
          ),
        };
      }
      if (nextName === oldName) {
        return { ok: true };
      }

      await renameTagAcrossNotes(oldName, nextName);
      triggerSuccessHaptic();
      await refreshData();
      scheduleAutoSync();
      showToast(
        tr(`已将 #${oldName} 重命名为 #${nextName}`, `Renamed #${oldName} to #${nextName}`),
        'success'
      );
      return { ok: true };
    },
    [refreshData, scheduleAutoSync, showToast]
  );

  const removeTag = useCallback(
    async (tagName: string) => {
      await removeTagAcrossNotes(tagName);
      triggerLightHaptic();
      await refreshData();
      scheduleAutoSync();
      showToast(tr(`已移除标签 #${tagName}`, `Removed tag #${tagName}`));
    },
    [refreshData, scheduleAutoSync, showToast]
  );

  const reorderTags = useCallback(
    async (orderedNames: string[]) => {
      setTags((prev) => {
        const byName = new Map(prev.map((t) => [t.name, t]));
        return orderedNames
          .map((name, idx) => {
            const item = byName.get(name);
            return item ? { ...item, sortOrder: idx } : null;
          })
          .filter((item): item is TagWithCount => item !== null);
      });
      await reorderTagsRecords(orderedNames);
      await refreshData();
      scheduleAutoSync();
    },
    [refreshData, scheduleAutoSync]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      if (patch.languagePreference !== undefined) {
        const nextLang = resolveLanguage(next.languagePreference);
        setActiveLanguage(nextLang);
        registerNotificationCategories(nextLang);
        syncSparkBoxWidgets(notesRef.current, nextLang);
      }
      setSettings(next);
      await saveSettings(next);
      triggerLightHaptic();
      if (
        patch.persistentReminderEnabled !== undefined ||
        patch.persistentReminderIntervalMin !== undefined ||
        patch.languagePreference !== undefined
      ) {
        syncAllScheduledReminderNotifications(notesRef.current, next).catch(() => {});
      }
    },
    []
  );

  const updateSupabaseConfig = useCallback(
    async (patch: Partial<SupabaseConfig>) => {
      const next = { ...supabaseConfig, ...patch };
      setSupabaseConfig(next);
      supabaseConfigRef.current = next;
      resetSupabaseClientCache();
      await saveSupabaseConfig(next);
      const user = isSupabaseConfigured(next) ? await getCurrentSupabaseUser(next) : null;
      setCloudUserEmail(user?.email ?? null);
      cloudUserEmailRef.current = user?.email ?? null;
      triggerLightHaptic();
    },
    [supabaseConfig]
  );

  const signInCloud = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await signInSupabase(supabaseConfigRef.current, email, password);
      if (!res.ok) return { ok: false, error: res.error };

      const userEmail = res.user?.email ?? email.trim();
      setCloudUserEmail(userEmail);
      cloudUserEmailRef.current = userEmail;
      triggerSuccessHaptic();
      showToast(tr('登录成功，正在首次同步…', 'Signed in. Starting initial sync…'), 'success');
      triggerSync(true).catch(() => {});
      return { ok: true };
    },
    [showToast, triggerSync]
  );

  const signUpCloud = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ ok: boolean; needsEmailConfirm?: boolean; error?: string }> => {
      const res = await signUpSupabase(supabaseConfigRef.current, email, password);
      if (!res.ok) return { ok: false, error: res.error };

      if (!res.needsEmailConfirm && res.user?.email) {
        setCloudUserEmail(res.user.email);
        cloudUserEmailRef.current = res.user.email;
        triggerSuccessHaptic();
        showToast(tr('注册并登录成功，正在同步…', 'Account created. Starting sync…'), 'success');
        triggerSync(true).catch(() => {});
      } else {
        showToast(
          tr(
            '注册成功，请前往邮箱点击确认链接后再登录',
            'Signed up! Check your email to confirm before signing in.'
          ),
          'success'
        );
      }
      return { ok: true, needsEmailConfirm: res.needsEmailConfirm };
    },
    [showToast, triggerSync]
  );

  const signOutCloud = useCallback(async () => {
    await signOutSupabase(supabaseConfigRef.current);
    setCloudUserEmail(null);
    cloudUserEmailRef.current = null;
    setSyncState('idle');
    setSyncError(null);
    triggerLightHaptic();
    showToast(
      tr('已退出云同步账号（本地数据完整保留）', 'Signed out of cloud sync (local notes kept safely)')
    );
  }, [showToast]);

  const value: AppContextValue = useMemo(
    () => ({
      isReady,
      notes,
      trashedNotes,
      tags,
      settings,
      supabaseConfig,
      cloudUserEmail,
      syncState,
      lastSyncedAt,
      syncError,
      resolvedTheme,
      resolvedLanguage,
      t,
      palette,
      permissionState,
      pendingBadgeCount,
      composerVisible,
      composerOptions,
      openComposer,
      closeComposer,
      composerFocusToken,
      requestFocusComposer,
      reminderPickerNote,
      openReminderPicker,
      closeReminderPicker,
      showToast,
      dismissToast,
      refreshData,
      refreshPermission,
      requestPermission,
      createNote,
      updateNoteContent,
      updateNoteAttachments,
      togglePin,
      reorderNoteInList,
      setNoteReminder,
      snoozeNoteReminder,
      clearNoteReminder,
      completeReminder,
      toggleReminderComplete,
      stopRepeatAndComplete,
      postponeAllOverdueToToday,
      deleteNote,
      restoreNote,
      permanentlyDeleteNote,
      emptyTrash,
      createTag,
      renameTag,
      removeTag,
      reorderTags,
      updateSettings,
      updateSupabaseConfig,
      signInCloud,
      signUpCloud,
      signOutCloud,
      triggerSync,
    }),
    [
      isReady,
      notes,
      trashedNotes,
      tags,
      settings,
      supabaseConfig,
      cloudUserEmail,
      syncState,
      lastSyncedAt,
      syncError,
      resolvedTheme,
      resolvedLanguage,
      t,
      palette,
      permissionState,
      pendingBadgeCount,
      composerVisible,
      composerOptions,
      openComposer,
      closeComposer,
      composerFocusToken,
      requestFocusComposer,
      reminderPickerNote,
      openReminderPicker,
      closeReminderPicker,
      showToast,
      dismissToast,
      refreshData,
      refreshPermission,
      requestPermission,
      createNote,
      updateNoteContent,
      updateNoteAttachments,
      togglePin,
      reorderNoteInList,
      setNoteReminder,
      snoozeNoteReminder,
      clearNoteReminder,
      completeReminder,
      toggleReminderComplete,
      stopRepeatAndComplete,
      postponeAllOverdueToToday,
      deleteNote,
      restoreNote,
      permanentlyDeleteNote,
      emptyTrash,
      createTag,
      renameTag,
      removeTag,
      reorderTags,
      updateSettings,
      updateSupabaseConfig,
      signInCloud,
      signUpCloud,
      signOutCloud,
      triggerSync,
    ]
  );

  return (
    <AppContext.Provider value={value}>
      <ToastStateContext.Provider value={toast}>{children}</ToastStateContext.Provider>
    </AppContext.Provider>
  );
}

export function useToastState(): ToastState | null {
  return useContext(ToastStateContext);
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
