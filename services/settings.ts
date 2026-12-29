import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DEFAULT_SETTINGS,
  DEFAULT_SUPABASE_CONFIG,
  type AppSettings,
  type SupabaseConfig,
} from '@/types';

const SETTINGS_KEY = 'sparkbox_settings_v1';
const DRAFT_KEY = 'sparkbox_composer_draft_v1';
const SEEDED_KEY = 'sparkbox_seeded_v1';
const SUPABASE_CONFIG_KEY = 'sparkbox_supabase_config_v2';
const LAST_SYNCED_KEY = 'sparkbox_last_synced_v2';

export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const rawInterval = parsed.persistentReminderIntervalMin;
    const validInterval =
      typeof rawInterval === 'number' && Number.isFinite(rawInterval) && rawInterval >= 1 && rawInterval <= 180
        ? Math.round(rawInterval)
        : DEFAULT_SETTINGS.persistentReminderIntervalMin;
    const validLang =
      parsed.languagePreference === 'system' ||
      parsed.languagePreference === 'zh' ||
      parsed.languagePreference === 'en'
        ? parsed.languagePreference
        : DEFAULT_SETTINGS.languagePreference;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      languagePreference: validLang,
      persistentReminderEnabled:
        typeof parsed.persistentReminderEnabled === 'boolean'
          ? parsed.persistentReminderEnabled
          : DEFAULT_SETTINGS.persistentReminderEnabled,
      persistentReminderIntervalMin: validInterval,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore persistence errors
  }
}

export async function loadSupabaseConfig(): Promise<SupabaseConfig> {
  try {
    const raw = await AsyncStorage.getItem(SUPABASE_CONFIG_KEY);
    if (!raw) return DEFAULT_SUPABASE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SupabaseConfig>;
    return {
      url: parsed.url?.trim() || DEFAULT_SUPABASE_CONFIG.url,
      anonKey: parsed.anonKey?.trim() || DEFAULT_SUPABASE_CONFIG.anonKey,
      autoSync: parsed.autoSync ?? DEFAULT_SUPABASE_CONFIG.autoSync,
    };
  } catch {
    return DEFAULT_SUPABASE_CONFIG;
  }
}

export async function saveSupabaseConfig(config: SupabaseConfig): Promise<void> {
  try {
    await AsyncStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore
  }
}

export async function loadLastSyncedAt(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LAST_SYNCED_KEY);
  } catch {
    return null;
  }
}

export async function saveLastSyncedAt(iso: string | null): Promise<void> {
  try {
    if (!iso) {
      await AsyncStorage.removeItem(LAST_SYNCED_KEY);
    } else {
      await AsyncStorage.setItem(LAST_SYNCED_KEY, iso);
    }
  } catch {
    // Ignore
  }
}

export async function loadComposerDraft(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(DRAFT_KEY)) ?? '';
  } catch {
    return '';
  }
}

export async function saveComposerDraft(text: string): Promise<void> {
  try {
    if (!text.trim()) {
      await AsyncStorage.removeItem(DRAFT_KEY);
    } else {
      await AsyncStorage.setItem(DRAFT_KEY, text);
    }
  } catch {
    // Ignore persistence errors
  }
}

export async function hasSeededWelcomeNotes(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SEEDED_KEY)) === '1';
  } catch {
    return true;
  }
}

export async function markWelcomeNotesSeeded(): Promise<void> {
  try {
    await AsyncStorage.setItem(SEEDED_KEY, '1');
  } catch {
    // Ignore
  }
}
