import type { LanguagePreference, ResolvedLanguage } from '@/types';

let activeLanguage: ResolvedLanguage = 'en';

function safeRead<T>(getter: () => T): T | undefined {
  try {
    return getter();
  } catch {
    return undefined;
  }
}

export function isChineseLocale(locale: unknown): boolean {
  if (typeof locale !== 'string') return false;
  const normalized = locale.trim().toLowerCase().replace(/_/g, '-');
  return /^(zh|cmn)(-|$)/.test(normalized);
}

function firstValidLocale(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string' && item.trim().length > 0) {
        return item.trim();
      }
    }
  }
  return null;
}

export function detectSystemLanguage(): ResolvedLanguage {
  // Check React Native TurboModules (RN 0.88+ Bridgeless / New Architecture) & legacy NativeModules
  const rn = safeRead(() =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    typeof require === 'function' ? require('react-native') : null
  );

  if (rn?.Platform?.OS === 'ios') {
    // On iOS, AppleLanguages reflects the user's true system preferred languages (e.g. "zh-Hans-CN"),
    // whereas AppleLocale / Intl may return "en_CN" when the binary lacks a matching .lproj bundle.
    const nativeSettings =
      safeRead(() => rn.NativeModules?.SettingsManager?.getConstants?.()?.settings) ??
      safeRead(() => rn.NativeModules?.SettingsManager?.settings);

    const iosCandidates: unknown[] = [
      safeRead(() => rn.Settings?.get?.('AppleLanguages')),
      nativeSettings?.AppleLanguages,
      safeRead(() => rn.Settings?.get?.('AppleLocale')),
      nativeSettings?.AppleLocale,
    ];

    for (const candidate of iosCandidates) {
      const tag = firstValidLocale(candidate);
      if (tag) {
        return isChineseLocale(tag) ? 'zh' : 'en';
      }
    }
  }

  if (rn?.Platform?.OS === 'android') {
    const androidLocale =
      firstValidLocale(safeRead(() => rn.I18nManager?.getConstants?.()?.localeIdentifier)) ??
      firstValidLocale(safeRead(() => rn.NativeModules?.I18nManager?.localeIdentifier));
    if (androidLocale) {
      return isChineseLocale(androidLocale) ? 'zh' : 'en';
    }
  }

  const navLocale =
    firstValidLocale(safeRead(() => (typeof navigator !== 'undefined' ? navigator.languages : undefined))) ??
    firstValidLocale(safeRead(() => (typeof navigator !== 'undefined' ? navigator.language : undefined)));
  if (navLocale) {
    return isChineseLocale(navLocale) ? 'zh' : 'en';
  }

  const intlLocale = firstValidLocale(
    safeRead(() => Intl.DateTimeFormat().resolvedOptions().locale)
  );
  if (intlLocale) {
    return isChineseLocale(intlLocale) ? 'zh' : 'en';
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
