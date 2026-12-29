import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import { tr } from '@/i18n';

export interface OtaUpdateInfo {
  enabled: boolean;
  channel: string | null;
  runtimeVersion: string | null;
  updateId: string | null;
  isEmbeddedLaunch: boolean;
  createdAt: string | null;
}

export type OtaCheckResult =
  | { status: 'downloaded'; message: string }
  | { status: 'up_to_date'; message: string }
  | { status: 'unavailable'; message: string }
  | { status: 'error'; message: string };

type UpdatesModule = typeof import('expo-updates');

function getUpdatesModule(): UpdatesModule | null {
  if (Platform.OS === 'web') return null;
  try {
    if (!requireOptionalNativeModule('ExpoUpdates')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-updates') as UpdatesModule;
  } catch {
    return null;
  }
}

export function getOtaUpdateInfo(): OtaUpdateInfo {
  const mod = getUpdatesModule();
  if (!mod || !mod.isEnabled) {
    return {
      enabled: false,
      channel: null,
      runtimeVersion: null,
      updateId: null,
      isEmbeddedLaunch: true,
      createdAt: null,
    };
  }

  return {
    enabled: true,
    channel: mod.channel ?? 'production',
    runtimeVersion: mod.runtimeVersion ?? '2.1.0',
    updateId: mod.updateId ?? null,
    isEmbeddedLaunch: Boolean(mod.isEmbeddedLaunch),
    createdAt: mod.createdAt ? mod.createdAt.toISOString() : null,
  };
}

export async function checkAndDownloadOtaUpdate(): Promise<OtaCheckResult> {
  const mod = getUpdatesModule();
  if (!mod || !mod.isEnabled) {
    return {
      status: 'unavailable',
      message: tr(
        '当前为开发/预览模式，安装独立 .ipa 包后即可在线热更新',
        'OTA updates are available in standalone builds (not Expo Go/dev mode).'
      ),
    };
  }

  try {
    const check = await mod.checkForUpdateAsync();
    if (!check.isAvailable) {
      return {
        status: 'up_to_date',
        message: tr('当前已是最新版本，无需更新', 'You are already on the latest version.'),
      };
    }

    const fetched = await mod.fetchUpdateAsync();
    if (fetched.isNew) {
      return {
        status: 'downloaded',
        message: tr(
          '已下载最新热更新，立即重启即可体验新功能',
          'Update downloaded. Restart now to apply.'
        ),
      };
    }

    return {
      status: 'up_to_date',
      message: tr('当前已是最新版本', 'Already up to date.'),
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : '';
    return {
      status: 'error',
      message: raw
        ? tr(`检查更新失败：${raw}`, `Update check failed: ${raw}`)
        : tr('检查更新失败，请确认网络畅通后重试', 'Update check failed. Check your connection and try again.'),
    };
  }
}

export async function reloadForOtaUpdate(): Promise<boolean> {
  const mod = getUpdatesModule();
  if (!mod || !mod.isEnabled) return false;
  try {
    await mod.reloadAsync();
    return true;
  } catch {
    return false;
  }
}
