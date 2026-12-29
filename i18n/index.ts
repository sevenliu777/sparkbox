import type { LanguagePreference, ResolvedLanguage } from '@/types';

let activeLanguage: ResolvedLanguage = 'en';

export function detectSystemLanguage(): ResolvedLanguage {
  try {
    // Check React Native native settings when running on iOS / Android without requiring extra native modules
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = typeof require === 'function' ? require('react-native') : null;
    if (rn?.Platform?.OS === 'ios') {
      const settings = rn.NativeModules?.SettingsManager?.settings;
      const appleLocale =
        settings?.AppleLocale ||
        (Array.isArray(settings?.AppleLanguages) ? settings.AppleLanguages[0] : '');
      if (typeof appleLocale === 'string' && appleLocale.length > 0) {
        return appleLocale.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      }
    }
    if (rn?.Platform?.OS === 'android') {
      const androidLocale = rn.NativeModules?.I18nManager?.localeIdentifier;
      if (typeof androidLocale === 'string' && androidLocale.length > 0) {
        return androidLocale.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      }
    }
  } catch {
    // Pure Node/test environment or unavailable NativeModules -> fall through to Intl
  }

  try {
    const navLang =
      typeof navigator !== 'undefined' && typeof navigator.language === 'string'
        ? navigator.language
        : '';
    if (navLang) {
      return navLang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
    }
    const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
    if (intlLocale) {
      return intlLocale.toLowerCase().startsWith('zh') ? 'zh' : 'en';
    }
  } catch {
    // Ignore
  }

  return 'en';
}

export function resolveLanguage(preference: LanguagePreference): ResolvedLanguage {
  if (preference === 'zh' || preference === 'en') {
    return preference;
  }
  return detectSystemLanguage();
}

export function setActiveLanguage(lang: ResolvedLanguage): void {
  activeLanguage = lang;
}

export function getActiveLanguage(): ResolvedLanguage {
  return activeLanguage;
}

export function tr(zh: string, en: string, lang?: ResolvedLanguage): string {
  return (lang ?? activeLanguage) === 'en' ? en : zh;
}

export function getSpeechLocaleForLanguage(lang?: ResolvedLanguage): string {
  return (lang ?? activeLanguage) === 'en' ? 'en-US' : 'zh-CN';
}

export function getDatePickerLocaleForLanguage(lang?: ResolvedLanguage): string {
  return (lang ?? activeLanguage) === 'en' ? 'en-US' : 'zh-CN';
}
