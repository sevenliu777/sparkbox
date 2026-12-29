import { requireOptionalNativeModule } from 'expo';
import type {
  ExpoSpeechRecognitionErrorEvent,
  ExpoSpeechRecognitionModule,
  ExpoSpeechRecognitionResultEvent,
} from 'expo-speech-recognition';
import { Platform } from 'react-native';

import { getSpeechLocaleForLanguage, tr } from '@/i18n';

type SpeechModule = typeof ExpoSpeechRecognitionModule;

export interface NativeSpeechStatus {
  available: boolean;
  onDeviceSupported: boolean;
}

export interface StartSpeechCallbacks {
  lang?: string;
  contextualStrings?: string[];
  onResult: (transcript: string, isFinal: boolean) => void;
  onError?: (code: string, message: string) => void;
  onEnd?: () => void;
}

export interface SpeechSessionHandle {
  stop: () => void;
  abort: () => void;
  cleanup: () => void;
  isOnDevice: boolean;
}

function getNativeModule(): SpeechModule | null {
  if (Platform.OS === 'web') return null;
  try {
    return requireOptionalNativeModule<SpeechModule>('ExpoSpeechRecognition');
  } catch {
    return null;
  }
}

export function getNativeSpeechStatus(): NativeSpeechStatus {
  const mod = getNativeModule();
  if (!mod) {
    return { available: false, onDeviceSupported: false };
  }
  let onDeviceSupported = false;
  try {
    onDeviceSupported = Boolean(mod.supportsOnDeviceRecognition?.());
  } catch {
    onDeviceSupported = false;
  }
  return {
    available: true,
    onDeviceSupported,
  };
}

export async function isOnDeviceLocaleInstalled(lang = 'zh-CN'): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    if (!mod.supportsOnDeviceRecognition()) return false;
    const { installedLocales } = await mod.getSupportedLocales({});
    const targetPrefix = lang.toLowerCase().replace('_', '-').slice(0, 2);
    return installedLocales.some((loc) =>
      loc.toLowerCase().replace('_', '-').startsWith(targetPrefix)
    );
  } catch {
    return false;
  }
}

export function localizeSpeechError(code: string): string {
  switch (code) {
    case 'not-allowed':
      return tr(
        '未开启麦克风或语音识别权限，请在 iOS 设置中允许访问',
        'Microphone or Speech Recognition permission denied. Enable it in iOS Settings.'
      );
    case 'service-not-allowed':
      return tr(
        '当前设备未启用系统听写服务，请在 iOS 设置 → 通用 → 键盘中开启听写',
        'Dictation is disabled on this device. Enable it in Settings → General → Keyboard.'
      );
    case 'language-not-supported':
      return tr(
        '当前设备暂不支持该语言离线模型，请检查系统语言设置',
        'Offline speech model for this language is unavailable on this device.'
      );
    case 'no-speech':
      return tr('没有听到清晰语音，请靠近麦克风重试', 'No speech detected. Speak closer to the mic and try again.');
    case 'audio-capture':
      return tr('麦克风被其他应用占用，请稍后重试', 'Microphone is busy in another app. Try again shortly.');
    case 'network':
      return tr(
        '本地离线模型尚未下载，联网使用一次后即可支持完全离线识别',
        'Offline speech model not downloaded yet. Connect online once to download it.'
      );
    case 'aborted':
      return '';
    default:
      return tr('语音识别中断，请再试一次', 'Speech recognition interrupted. Please try again.');
  }
}

export async function startNativeSpeechSession(
  callbacks: StartSpeechCallbacks
): Promise<{ ok: true; session: SpeechSessionHandle } | { ok: false; needsStandaloneBuild?: boolean; error: string }> {
  const mod = getNativeModule();
  if (!mod) {
    return {
      ok: false,
      needsStandaloneBuild: true,
      error: tr(
        '当前运行在 Expo Go 中；安装独立 iOS 包后，长按即可离线实时转文字',
        'Running in Expo Go. Install the standalone iOS build for offline live speech-to-text.'
      ),
    };
  }

  try {
    const perm = await mod.requestPermissionsAsync();
    if (!perm.granted) {
      return {
        ok: false,
        error: tr(
          '需要开启「麦克风」和「语音识别」权限才能离线语音速记',
          'Microphone and Speech Recognition permissions are required for offline voice capture.'
        ),
      };
    }

    const lang = callbacks.lang ?? getSpeechLocaleForLanguage();
    const useOnDevice = await isOnDeviceLocaleInstalled(lang);

    const resultSub = mod.addListener('result', (event: ExpoSpeechRecognitionResultEvent) => {
      const transcript = event.results?.[0]?.transcript ?? '';
      if (transcript) {
        callbacks.onResult(transcript, Boolean(event.isFinal));
      }
    });

    const errorSub = mod.addListener('error', (event: ExpoSpeechRecognitionErrorEvent) => {
      const friendly = localizeSpeechError(event.error);
      if (friendly) {
        callbacks.onError?.(event.error, friendly);
      }
    });

    const endSub = mod.addListener('end', () => {
      callbacks.onEnd?.();
    });

    const cleanup = () => {
      resultSub.remove();
      errorSub.remove();
      endSub.remove();
    };

    mod.start({
      lang,
      interimResults: true,
      continuous: true,
      addsPunctuation: true,
      requiresOnDeviceRecognition: useOnDevice,
      contextualStrings: callbacks.contextualStrings?.slice(0, 30),
    });

    return {
      ok: true,
      session: {
        isOnDevice: useOnDevice,
        stop: () => {
          try {
            mod.stop();
          } catch {
            // Ignore
          }
        },
        abort: () => {
          try {
            mod.abort();
          } catch {
            // Ignore
          }
        },
        cleanup,
      },
    };
  } catch {
    return {
      ok: false,
      error: tr('启动 iOS 本地语音识别失败，请稍后重试', 'Failed to start on-device speech recognition.'),
    };
  }
}
