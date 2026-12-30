import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { exportNotesFile } from '@/services/export';
import { getNativeSpeechStatus } from '@/services/nativeSpeech';
import { scheduleDemoActionNotification } from '@/services/notifications';
import {
  checkAndDownloadOtaUpdate,
  getOtaUpdateInfo,
  reloadForOtaUpdate,
} from '@/services/updates';
import { areNativeWidgetsAvailable } from '@/services/widgets';
import {
  PERSISTENT_REMINDER_INTERVAL_OPTIONS,
  TRASH_RETENTION_DAYS,
  type LanguagePreference,
  type ThemePreference,
} from '@/types';
import { formatHourMinute, groupReminderNotes } from '@/utils/date';

const LANGUAGE_OPTIONS: { key: LanguagePreference; labelZh: string; labelEn: string }[] = [
  { key: 'system', labelZh: '跟随系统', labelEn: 'System' },
  { key: 'zh', labelZh: '简体中文', labelEn: '简体中文' },
  { key: 'en', labelZh: 'English', labelEn: 'English' },
];

export default function SettingsScreen() {
  const {
    notes,
    trashedNotes,
    tags,
    settings,
    cloudUserEmail,
    syncState,
    palette,
    t,
    permissionState,
    requestPermission,
    updateSettings,
    showToast,
  } = useApp();

  const themeOptions: { key: ThemePreference; label: string }[] = useMemo(
    () => [
      { key: 'system', label: t('跟随系统', 'System') },
      { key: 'light', label: t('浅色', 'Light') },
      { key: 'dark', label: t('深色', 'Dark') },
    ],
    [t]
  );
  const insets = useSafeAreaInsets();
  const [exporting, setExporting] = useState<'markdown' | 'json' | null>(null);
  const [checkingOta, setCheckingOta] = useState(false);
  const nativeSpeech = useMemo(() => getNativeSpeechStatus(), []);
  const widgetsReady = useMemo(() => areNativeWidgetsAvailable(), []);
  const otaInfo = useMemo(() => getOtaUpdateInfo(), []);

  const stats = useMemo(() => {
    const groups = groupReminderNotes(notes);
    return {
      totalNotes: notes.length,
      totalTags: tags.length,
      pendingReminders: groups.overdue.length + groups.today.length + groups.upcoming.length,
      completedReminders: groups.completed.length,
    };
  }, [notes, tags]);

  const adjustPresetTime = (kind: 'morning' | 'evening', deltaMinutes: number) => {
    const curHour = kind === 'morning' ? settings.morningHour : settings.eveningHour;
    const curMinute = kind === 'morning' ? settings.morningMinute : settings.eveningMinute;
    const total = (curHour * 60 + curMinute + deltaMinutes + 24 * 60) % (24 * 60);
    const nextHour = Math.floor(total / 60);
    const nextMinute = total % 60;

    if (kind === 'morning') {
      updateSettings({ morningHour: nextHour, morningMinute: nextMinute }).catch(() => {});
    } else {
      updateSettings({ eveningHour: nextHour, eveningMinute: nextMinute }).catch(() => {});
    }
  };

  const handlePermissionAction = async () => {
    if (Platform.OS === 'web') {
      showToast(
        t('网页预览不支持 iOS 系统推送，请在 iPhone 中体验', 'Push notifications are only available on mobile devices.')
      );
      return;
    }

    if (permissionState === 'denied') {
      await Linking.openSettings();
      return;
    }

    const next = await requestPermission();
    if (next === 'granted') {
      showToast(t('已开启本地提醒推送', 'Local notifications enabled'), 'success');
    } else if (next === 'denied') {
      showToast(t('权限被拒绝，可前往 iOS 设置开启', 'Permission denied. Enable it in iOS Settings.'), 'danger');
    }
  };

  const handleTestNotification = async () => {
    if (Platform.OS === 'web') {
      showToast(
        t('网页预览不支持 iOS 系统通知，请在 iPhone 中体验', 'System notifications are only available on mobile devices.')
      );
      return;
    }
    const ok = await scheduleDemoActionNotification();
    if (ok) {
      showToast(
        t(
          '已安排 5 秒后推送：通知弹出后可长按体验「标记完成 / 推迟 15 分钟」',
          'Scheduled in 5s: long-press the banner to try "Mark Complete" or "Snooze 15m".'
        ),
        'success'
      );
    } else {
      showToast(t('请先开启系统通知权限', 'Please enable notification permission first.'), 'danger');
    }
  };

  const handleCheckOtaUpdate = async () => {
    if (checkingOta) return;
    setCheckingOta(true);
    try {
      const result = await checkAndDownloadOtaUpdate();
      if (result.status === 'downloaded') {
        if (Platform.OS === 'web') {
          showToast(result.message, 'success');
        } else {
          Alert.alert(
            t('发现新热更新', 'Update Ready'),
            t('最新版界面与功能已下载完成，立即重启生效？', 'The latest update has been downloaded. Restart now to apply?'),
            [
              { text: t('稍后', 'Later'), style: 'cancel' },
              {
                text: t('立即重启', 'Restart Now'),
                onPress: () => {
                  reloadForOtaUpdate().catch(() => {});
                },
              },
            ]
          );
        }
      } else if (result.status === 'error') {
        showToast(result.message, 'danger');
      } else {
        showToast(result.message, result.status === 'up_to_date' ? 'success' : 'default');
      }
    } finally {
      setCheckingOta(false);
    }
  };

  const handleExport = async (format: 'markdown' | 'json') => {
    if (exporting) return;
    if (notes.length === 0) {
      showToast(t('当前没有可导出的灵感记录', 'No notes to export'));
      return;
    }
    setExporting(format);
    try {
      const result = await exportNotesFile(notes, format);
      showToast(result.message, result.success ? 'success' : 'danger');
    } finally {
      setExporting(null);
    }
  };

  const permissionBadge = (() => {
    switch (permissionState) {
      case 'granted':
        return { text: t('已开启', 'Enabled'), bg: palette.successSoft, fg: palette.success };
      case 'denied':
        return { text: t('未开启', 'Disabled'), bg: palette.dangerSoft, fg: palette.danger };
      case 'undetermined':
        return { text: t('待授权', 'Not Set'), bg: palette.warningSoft, fg: palette.warning };
      default:
        return { text: t('仅移动端支持', 'Mobile Only'), bg: palette.surfaceSubtle, fg: palette.textMuted };
    }
  })();

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <Stack.Screen
        options={{
          title: t('设置', 'Settings'),
          headerStyle: { backgroundColor: palette.background },
          headerTintColor: palette.text,
          headerShadowVisible: false,
        }}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 28, 36) },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Section 0: Cloud Sync, Voice & Widgets */}
        <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
          {t('云端同步与语音', 'Cloud Sync, Voice & Widgets')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <Pressable
            onPress={() => router.push('/sync')}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View
                style={[
                  styles.rowIcon,
                  { backgroundColor: cloudUserEmail ? palette.successSoft : palette.accentSoft },
                ]}>
                <Ionicons
                  name={cloudUserEmail ? 'cloud-done-outline' : 'cloud-outline'}
                  size={18}
                  color={cloudUserEmail ? palette.success : palette.accent}
                />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('Supabase 云端同步', 'Supabase Cloud Sync')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]} numberOfLines={1}>
                  {cloudUserEmail
                    ? `${cloudUserEmail} · ${
                        syncState === 'syncing'
                          ? t('同步中…', 'Syncing…')
                          : syncState === 'error'
                            ? t('同步异常', 'Sync error')
                            : t('多端实时同步已开启', 'Sync active')
                      }`
                    : t('免费多设备同步文字、提醒与图片附件', 'Sync notes, reminders & images across devices')}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: cloudUserEmail ? palette.successSoft : palette.surfaceSubtle,
                },
              ]}>
              <Text
                style={[
                  styles.statusBadgeText,
                  { color: cloudUserEmail ? palette.success : palette.textMuted },
                ]}>
                {cloudUserEmail ? t('已开启', 'On') : t('未开启', 'Off')}
              </Text>
            </View>
          </Pressable>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          <Pressable
            onPress={() => {
              showToast(
                nativeSpeech.available
                  ? t(
                      '已启用 iOS 本地离线语音识别：长按底部发送键即可实时转文字',
                      'On-device iOS speech recognition ready: hold the capture button to dictate offline.'
                    )
                  : t(
                      '当前在 Expo Go 中预览；安装独立 iOS App 后自动启用离线语音识别',
                      'Previewing in Expo Go. Install the standalone iOS build for offline speech-to-text.'
                    )
              );
            }}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.pinSoft }]}>
                <Ionicons name="mic-outline" size={18} color={palette.pin} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('iOS 离线语音速记', 'On-Device Voice Capture')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]} numberOfLines={2}>
                  {nativeSpeech.available
                    ? t(
                        '调用 iPhone 本地端侧语音引擎，断网可用、零密钥、长按发送键实时出字',
                        'Uses Apple on-device Speech engine — works offline with zero API keys.'
                      )
                    : t(
                        '已集成 iOS 原生离线引擎，需安装独立包后生效',
                        'Requires standalone iOS build to activate native speech engine.'
                      )}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: nativeSpeech.available
                    ? palette.successSoft
                    : palette.surfaceSubtle,
                },
              ]}>
              <Text
                style={[
                  styles.statusBadgeText,
                  {
                    color: nativeSpeech.available ? palette.success : palette.textMuted,
                  },
                ]}>
                {nativeSpeech.available
                  ? nativeSpeech.onDeviceSupported
                    ? t('离线就绪', 'Offline')
                    : t('已就绪', 'Ready')
                  : t('需独立包', 'IPA Only')}
              </Text>
            </View>
          </Pressable>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          <Pressable
            onPress={() => {
              showToast(
                widgetsReady
                  ? t(
                      '长按主屏幕或锁屏界面添加「闪念箱」桌面小组件与「锁屏一键速记」',
                      'Long-press your Home or Lock Screen to add SparkBox widgets.'
                    )
                  : t(
                      '已集成 iOS 桌面与锁屏小组件，安装独立 .ipa 包后即可在主屏和锁屏添加',
                      'Install the standalone .ipa build to add Home & Lock Screen widgets.'
                    )
              );
            }}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name="grid-outline" size={18} color={palette.accent} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('桌面与锁屏小组件', 'Home & Lock Screen Widgets')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]} numberOfLines={2}>
                  {widgetsReady
                    ? t(
                        '支持主屏小/中号卡片与锁屏一键速记（圆形/矩形/顶部）',
                        'Small & Medium Home cards plus Circular, Rectangular & Inline Lock Screen capture.'
                      )
                    : t(
                        '已内置原生 WidgetKit 扩展，安装独立包后即可添加至桌面与锁屏',
                        'Native WidgetKit extension included in standalone iOS builds.'
                      )}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: widgetsReady ? palette.successSoft : palette.surfaceSubtle,
                },
              ]}>
              <Text
                style={[
                  styles.statusBadgeText,
                  { color: widgetsReady ? palette.success : palette.textMuted },
                ]}>
                {widgetsReady ? t('已就绪', 'Ready') : t('需独立包', 'IPA Only')}
              </Text>
            </View>
          </Pressable>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          <Pressable
            onPress={() => handleCheckOtaUpdate().catch(() => {})}
            disabled={checkingOta}
            style={({ pressed }) => [styles.row, { opacity: pressed || checkingOta ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View
                style={[
                  styles.rowIcon,
                  { backgroundColor: otaInfo.enabled ? palette.successSoft : palette.surfaceSubtle },
                ]}>
                <Ionicons
                  name="sparkles-outline"
                  size={18}
                  color={otaInfo.enabled ? palette.success : palette.textSecondary}
                />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('应用热更新（EAS Update）', 'Over-the-Air Updates')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]} numberOfLines={2}>
                  {checkingOta
                    ? t('正在检查云端热更新…', 'Checking for updates…')
                    : otaInfo.enabled
                      ? t(
                          `通道 ${otaInfo.channel ?? 'production'} · 运行时 v${otaInfo.runtimeVersion ?? '2.1.0'} · ${
                            otaInfo.isEmbeddedLaunch ? '内置版本' : '已运行热更新'
                          }`,
                          `Channel ${otaInfo.channel ?? 'production'} · Runtime v${otaInfo.runtimeVersion ?? '2.1.0'} · ${
                            otaInfo.isEmbeddedLaunch ? 'Embedded' : 'OTA Active'
                          }`
                        )
                      : t('独立 .ipa 包已支持在线热更新，轻点检查新版', 'Available when linked with an EAS Update project')}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: otaInfo.enabled ? palette.accentSoft : palette.surfaceSubtle,
                },
              ]}>
              <Text
                style={[
                  styles.statusBadgeText,
                  { color: otaInfo.enabled ? palette.accent : palette.textMuted },
                ]}>
                {checkingOta ? t('检查中', 'Checking') : t('检查更新', 'Check')}
              </Text>
            </View>
          </Pressable>
        </View>

        {/* Section 1: Notifications & Reminder Presets */}
        <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
          {t('提醒与通知', 'Reminders & Notifications')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <Pressable
            onPress={handlePermissionAction}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name="notifications-outline" size={18} color={palette.accent} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('系统本地推送权限', 'Notification Permission')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                  {permissionState === 'denied'
                    ? t('点此跳转系统设置开启提醒通知', 'Tap to open iOS Settings and allow notifications')
                    : permissionState === 'granted'
                      ? t('到点将通过 iOS 通知提醒你', 'Alerts will be delivered locally on schedule')
                      : t('点击授权，确保提醒准时触达', 'Tap to authorize local reminder alerts')}
                </Text>
              </View>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: permissionBadge.bg }]}>
              <Text style={[styles.statusBadgeText, { color: permissionBadge.fg }]}>
                {permissionBadge.text}
              </Text>
            </View>
          </Pressable>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          {/* Persistent follow-up reminder toggle */}
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <View
                style={[
                  styles.rowIcon,
                  {
                    backgroundColor: settings.persistentReminderEnabled
                      ? palette.dangerSoft
                      : palette.surfaceSubtle,
                  },
                ]}>
                <Ionicons
                  name="alarm-outline"
                  size={18}
                  color={settings.persistentReminderEnabled ? palette.danger : palette.textMuted}
                />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('未完成持续提醒', 'Persistent Follow-Up Reminders')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                  {settings.persistentReminderEnabled
                    ? t(
                        `到点未点「完成」时，每隔 ${settings.persistentReminderIntervalMin} 分钟再次推送，直到点完成为止`,
                        `Repeats every ${settings.persistentReminderIntervalMin}m until you mark the reminder complete`
                      )
                    : t('仅在设定时间推送一次，不重复催办', 'Alerts once at the scheduled time without nagging')}
                </Text>
              </View>
            </View>
            <Switch
              value={settings.persistentReminderEnabled}
              onValueChange={(value) => {
                updateSettings({ persistentReminderEnabled: value })
                  .then(() => {
                    showToast(
                      value
                        ? t(
                            `已开启未完成持续提醒（每 ${settings.persistentReminderIntervalMin} 分钟）`,
                            `Persistent reminders on (every ${settings.persistentReminderIntervalMin}m)`
                          )
                        : t('已关闭未完成持续提醒', 'Persistent reminders turned off'),
                      value ? 'success' : 'default'
                    );
                  })
                  .catch(() => {});
              }}
              trackColor={{ false: palette.border, true: palette.accent }}
              thumbColor="#FFFFFF"
              ios_backgroundColor={palette.border}
            />
          </View>

          {settings.persistentReminderEnabled ? (
            <View style={styles.intervalPanel}>
              <View style={styles.intervalPillsRow}>
                {PERSISTENT_REMINDER_INTERVAL_OPTIONS.map((min) => {
                  const active = settings.persistentReminderIntervalMin === min;
                  return (
                    <Pressable
                      key={min}
                      onPress={() => {
                        if (active) return;
                        updateSettings({ persistentReminderIntervalMin: min })
                          .then(() => {
                            showToast(
                              t(
                                `持续提醒间隔已调整为每 ${min} 分钟`,
                                `Follow-up interval set to every ${min}m`
                              ),
                              'success'
                            );
                          })
                          .catch(() => {});
                      }}
                      style={({ pressed }) => [
                        styles.intervalPill,
                        {
                          backgroundColor: active ? palette.accent : palette.surfaceSubtle,
                          borderColor: active ? palette.accent : palette.borderSubtle,
                          opacity: pressed ? 0.78 : 1,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.intervalPillText,
                          { color: active ? palette.accentText : palette.textSecondary },
                        ]}>
                        {t(`${min}分钟`, `${min}m`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.intervalHint, { color: palette.textMuted }]}>
                {t(
                  '彻底关闭 App 后也能自动持续提醒（长按通知可直接点「标记完成」停止；受 iOS 64 条通知上限约束，后台单次最多预排 12 小时，打开 App 后自动续排）。',
                  'Works even when the app is completely closed (long-press any alert to Mark Complete). Pre-schedules up to 12h within iOS’s 64-notification cap and repeats indefinitely once opened.'
                )}
              </Text>
            </View>
          ) : null}

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          {/* Morning preset stepper */}
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.pinSoft }]}>
                <Ionicons name="sunny-outline" size={18} color={palette.pin} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('「明早」默认时间', '"Tomorrow AM" Default Time')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                  {t('快捷设提醒时的默认早晨时刻', 'Default morning time for quick reminder presets')}
                </Text>
              </View>
            </View>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => adjustPresetTime('morning', -30)}
                style={[styles.stepBtn, { backgroundColor: palette.surfaceSubtle }]}>
                <Ionicons name="remove" size={15} color={palette.text} />
              </Pressable>
              <Text style={[styles.timeValue, { color: palette.text }]}>
                {formatHourMinute(settings.morningHour, settings.morningMinute)}
              </Text>
              <Pressable
                onPress={() => adjustPresetTime('morning', 30)}
                style={[styles.stepBtn, { backgroundColor: palette.surfaceSubtle }]}>
                <Ionicons name="add" size={15} color={palette.text} />
              </Pressable>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          {/* Evening preset stepper */}
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.tagBg }]}>
                <Ionicons name="moon-outline" size={18} color={palette.tagText} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('「今晚」默认时间', '"Tonight" Default Time')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                  {t('快捷设提醒时的默认晚间时刻', 'Default evening time for quick reminder presets')}
                </Text>
              </View>
            </View>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => adjustPresetTime('evening', -30)}
                style={[styles.stepBtn, { backgroundColor: palette.surfaceSubtle }]}>
                <Ionicons name="remove" size={15} color={palette.text} />
              </Pressable>
              <Text style={[styles.timeValue, { color: palette.text }]}>
                {formatHourMinute(settings.eveningHour, settings.eveningMinute)}
              </Text>
              <Pressable
                onPress={() => adjustPresetTime('evening', 30)}
                style={[styles.stepBtn, { backgroundColor: palette.surfaceSubtle }]}>
                <Ionicons name="add" size={15} color={palette.text} />
              </Pressable>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          {/* Test interactive notification banner */}
          <Pressable
            onPress={handleTestNotification}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.successSoft }]}>
                <Ionicons name="paper-plane-outline" size={18} color={palette.success} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('体验通知长按快捷操作', 'Test Interactive Notification')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                  {t(
                    '5 秒后发送测试推送，长按可直接「标记完成」或「推迟 15 分钟」',
                    'Sends a test alert in 5s — long-press it to Mark Complete or Snooze 15m'
                  )}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
          </Pressable>
        </View>

        {/* Section 2: Appearance & Language */}
        <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
          {t('外观主题', 'Appearance')}
        </Text>
        <View
          style={[
            styles.card,
            styles.themeCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <View style={[styles.segmentWrap, { backgroundColor: palette.surfaceSubtle }]}>
            {themeOptions.map((opt) => {
              const active = settings.themePreference === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => updateSettings({ themePreference: opt.key }).catch(() => {})}
                  style={[
                    styles.segmentBtn,
                    active && {
                      backgroundColor: palette.surface,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: active ? palette.text : palette.textSecondary,
                        fontWeight: active ? '600' : '500',
                      },
                    ]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
          {t('语言 / Language', 'Language / 语言')}
        </Text>
        <View
          style={[
            styles.card,
            styles.themeCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <View style={[styles.segmentWrap, { backgroundColor: palette.surfaceSubtle }]}>
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = settings.languagePreference === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => updateSettings({ languagePreference: opt.key }).catch(() => {})}
                  style={[
                    styles.segmentBtn,
                    active && {
                      backgroundColor: palette.surface,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: active ? palette.text : palette.textSecondary,
                        fontWeight: active ? '600' : '500',
                      },
                    ]}>
                    {t(opt.labelZh, opt.labelEn)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Section 3: Organization, Trash & Backup */}
        <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
          {t('整理、回收站与备份', 'Organization, Trash & Backup')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <View style={styles.statsGrid}>
            <StatCell label={t('灵感总数', 'Notes')} value={stats.totalNotes} />
            <StatCell label={t('标签数', 'Tags')} value={stats.totalTags} />
            <StatCell label={t('待提醒', 'Pending')} value={stats.pendingReminders} />
            <StatCell label={t('已完成', 'Done')} value={stats.completedReminders} />
          </View>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          <Pressable
            onPress={() => router.push('/tags')}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.tagBg }]}>
                <Ionicons name="pricetags-outline" size={18} color={palette.tagText} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('标签管理', 'Manage Tags')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                  {t(
                    `共 ${stats.totalTags} 个标签 · 支持新建、排序、重命名与移除`,
                    `${stats.totalTags} tags · Create, drag-reorder, rename, or remove`
                  )}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          <Pressable
            onPress={() => router.push('/trash')}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.dangerSoft }]}>
                <Ionicons name="trash-bin-outline" size={18} color={palette.danger} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('回收站', 'Trash')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                  {trashedNotes.length > 0
                    ? t(
                        `${trashedNotes.length} 条暂存灵感 · ${TRASH_RETENTION_DAYS} 天内可恢复`,
                        `${trashedNotes.length} deleted note${trashedNotes.length > 1 ? 's' : ''} · Recoverable for ${TRASH_RETENTION_DAYS} days`
                      )
                    : t(
                        `误删灵感保留 ${TRASH_RETENTION_DAYS} 天，随时可恢复`,
                        `Deleted notes are kept for ${TRASH_RETENTION_DAYS} days before auto-cleanup`
                      )}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          <Pressable
            onPress={() => handleExport('markdown')}
            disabled={exporting !== null}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name="document-text-outline" size={18} color={palette.accent} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('导出为 Markdown', 'Export as Markdown')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                  {t(
                    '生成人类可读的 .md 笔记文件，方便归档到 Notion / Obsidian',
                    'Readable .md archive compatible with Notion & Obsidian'
                  )}
                </Text>
              </View>
            </View>
            <Ionicons name="share-outline" size={19} color={palette.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          <Pressable
            onPress={() => handleExport('json')}
            disabled={exporting !== null}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.72 : 1 }]}>
            <View style={styles.rowLeft}>
              <View style={[styles.rowIcon, { backgroundColor: palette.surfaceSubtle }]}>
                <Ionicons name="code-slash-outline" size={18} color={palette.textSecondary} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>
                  {t('导出为 JSON 备份', 'Export JSON Backup')}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                  {t(
                    '保留完整时间与提醒状态字段的结构化数据备份',
                    'Full structured export preserving timestamps, tags & reminder state'
                  )}
                </Text>
              </View>
            </View>
            <Ionicons name="share-outline" size={19} color={palette.textMuted} />
          </Pressable>
        </View>

        {/* Footer Info */}
        <View style={styles.footerInfo}>
          <Text style={[styles.footerTitle, { color: palette.textSecondary }]}>
            {t('闪念箱 · SparkBox v2.4.1（双语支持）', 'SparkBox v2.4.1 (Bilingual EN / 中文)')}
          </Text>
          <Text style={[styles.footerSub, { color: palette.textMuted }]}>
            {t(
              '所有灵感与提醒均保存在本机 SQLite 数据库中，无需登录、离线可用、隐私完全属于你。',
              'All notes and reminders stay in your local SQLite database — offline-first, no account required.'
            )}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function StatCell({ label, value }: { label: string; value: number }) {
  const { palette } = useApp();
  return (
    <View style={styles.statCell}>
      <Text style={[styles.statValue, { color: palette.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: palette.textMuted }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 14,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  card: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  themeCard: {
    padding: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 10,
  },
  rowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextWrap: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 60,
  },
  intervalPanel: {
    paddingLeft: 60,
    paddingRight: 14,
    paddingBottom: 13,
    gap: 8,
  },
  intervalPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  intervalPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  intervalPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  intervalHint: {
    fontSize: 11.5,
    lineHeight: 16.5,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeValue: {
    fontSize: 14,
    fontWeight: '700',
    minWidth: 44,
    textAlign: 'center',
  },
  segmentWrap: {
    flexDirection: 'row',
    borderRadius: Radii.md,
    padding: 3,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: Radii.sm + 2,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 13.5,
  },
  statsGrid: {
    flexDirection: 'row',
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  statValue: {
    fontSize: 19,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 11.5,
  },
  footerInfo: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 26,
    gap: 5,
  },
  footerTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  footerSub: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
});
