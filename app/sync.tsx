import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Stack } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { isSupabaseConfigured, SUPABASE_SCHEMA_SQL } from '@/services/supabase';
import { formatRelativeCreatedAt } from '@/utils/date';
import { triggerLightHaptic } from '@/utils/haptics';

export default function CloudSyncScreen() {
  const {
    supabaseConfig,
    cloudUserEmail,
    syncState,
    lastSyncedAt,
    syncError,
    palette,
    t,
    updateSupabaseConfig,
    signInCloud,
    signUpCloud,
    signOutCloud,
    triggerSync,
    showToast,
  } = useApp();
  const insets = useSafeAreaInsets();

  const [urlInput, setUrlInput] = useState(supabaseConfig.url);
  const [keyInput, setKeyInput] = useState(supabaseConfig.anonKey);
  const [showKey, setShowKey] = useState(false);

  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const configured = isSupabaseConfigured(supabaseConfig);
  const configDirty =
    urlInput.trim() !== supabaseConfig.url.trim() ||
    keyInput.trim() !== supabaseConfig.anonKey.trim();

  const handleSaveConfig = async () => {
    const cleanUrl = urlInput.trim().replace(/\/+$/, '');
    const cleanKey = keyInput.trim();
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      showToast(t('Project URL 需以 https:// 开头', 'Project URL must start with https://'), 'danger');
      return;
    }
    await updateSupabaseConfig({ url: cleanUrl, anonKey: cleanKey });
    setUrlInput(cleanUrl);
    setKeyInput(cleanKey);
    showToast(
      cleanUrl && cleanKey
        ? t('已保存 Supabase 连接配置', 'Supabase connection saved')
        : t('已清除连接配置', 'Connection cleared'),
      'success'
    );
  };

  const handleAuthSubmit = async () => {
    if (!email.trim() || !password) {
      setAuthError(t('请填写邮箱和密码（至少 6 位）', 'Enter your email and password (6+ characters).'));
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      if (authMode === 'login') {
        const res = await signInCloud(email, password);
        if (!res.ok) setAuthError(res.error ?? t('登录失败', 'Sign in failed'));
      } else {
        const res = await signUpCloud(email, password);
        if (!res.ok) {
          setAuthError(res.error ?? t('注册失败', 'Sign up failed'));
        } else if (res.needsEmailConfirm) {
          setAuthMode('login');
        }
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCopySql = async () => {
    await Clipboard.setStringAsync(SUPABASE_SCHEMA_SQL);
    triggerLightHaptic();
    showToast(
      t('已复制建表 SQL，请到 Supabase SQL Editor 粘贴运行', 'SQL copied — paste and run it in Supabase SQL Editor'),
      'success'
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title: t('Supabase 云端同步', 'Supabase Cloud Sync'),
          headerStyle: { backgroundColor: palette.background },
          headerTintColor: palette.text,
          headerShadowVisible: false,
        }}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 32, 40) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Status Banner */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <View style={styles.heroTop}>
            <View
              style={[
                styles.heroIcon,
                {
                  backgroundColor: cloudUserEmail ? palette.successSoft : palette.accentSoft,
                },
              ]}>
              <Ionicons
                name={cloudUserEmail ? 'cloud-done-outline' : 'cloud-outline'}
                size={22}
                color={cloudUserEmail ? palette.success : palette.accent}
              />
            </View>
            <View style={styles.heroTextCol}>
              <Text style={[styles.heroTitle, { color: palette.text }]}>
                {cloudUserEmail
                  ? t('已开启云端双向同步', 'Two-Way Cloud Sync Active')
                  : t('本地优先 · 可选云端同步', 'Local-First · Optional Cloud Sync')}
              </Text>
              <Text style={[styles.heroSub, { color: palette.textSecondary }]}>
                {cloudUserEmail
                  ? t(
                      `账号：${cloudUserEmail}${
                        lastSyncedAt ? ` · 上次同步 ${formatRelativeCreatedAt(lastSyncedAt)}` : ''
                      }`,
                      `Account: ${cloudUserEmail}${
                        lastSyncedAt ? ` · Synced ${formatRelativeCreatedAt(lastSyncedAt)}` : ''
                      }`
                    )
                  : t(
                      '平时照常离线秒开本地 SQLite，登录 Supabase 后自动在多设备间增量同步文字、提醒与图片。',
                      'Runs offline-first on local SQLite. Connect your free Supabase project to sync notes, tags, reminders, and images across devices.'
                    )}
              </Text>
            </View>
          </View>

          {syncError ? (
            <View style={[styles.errorBanner, { backgroundColor: palette.dangerSoft }]}>
              <Ionicons name="alert-circle-outline" size={15} color={palette.danger} />
              <Text style={[styles.errorBannerText, { color: palette.danger }]}>{syncError}</Text>
            </View>
          ) : null}

          {cloudUserEmail ? (
            <View style={styles.loggedInActions}>
              <Pressable
                onPress={() => triggerSync(true).catch(() => {})}
                disabled={syncState === 'syncing'}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  {
                    backgroundColor: palette.accent,
                    opacity: pressed || syncState === 'syncing' ? 0.8 : 1,
                  },
                ]}>
                {syncState === 'syncing' ? (
                  <ActivityIndicator size="small" color={palette.accentText} />
                ) : (
                  <Ionicons name="sync-outline" size={17} color={palette.accentText} />
                )}
                <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
                  {syncState === 'syncing' ? t('正在双向同步…', 'Syncing…') : t('立即同步', 'Sync Now')}
                </Text>
              </Pressable>

              <View style={[styles.autoSyncRow, { borderTopColor: palette.borderSubtle }]}>
                <View style={styles.autoSyncTextCol}>
                  <Text style={[styles.rowTitle, { color: palette.text }]}>
                    {t('自动静默同步', 'Auto Background Sync')}
                  </Text>
                  <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                    {t('编辑灵感或切回 App 时自动同步云端', 'Syncs automatically after edits and when returning to the app')}
                  </Text>
                </View>
                <Switch
                  value={supabaseConfig.autoSync}
                  onValueChange={(v) => updateSupabaseConfig({ autoSync: v }).catch(() => {})}
                  trackColor={{ false: palette.surfaceSubtle, true: palette.accent }}
                />
              </View>

              <Pressable
                onPress={() => signOutCloud().catch(() => {})}
                style={({ pressed }) => [
                  styles.signOutBtn,
                  {
                    backgroundColor: palette.dangerSoft,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}>
                <Text style={[styles.signOutText, { color: palette.danger }]}>
                  {t('退出云同步账号', 'Sign Out')}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Auth Card (when configured & not logged in) */}
        {configured && !cloudUserEmail ? (
          <>
            <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
              {t('账号登录 / 注册', 'Sign In / Sign Up')}
            </Text>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.borderSubtle,
                },
              ]}>
              <View style={[styles.segmentWrap, { backgroundColor: palette.surfaceSubtle }]}>
                <Pressable
                  onPress={() => {
                    setAuthMode('login');
                    setAuthError(null);
                  }}
                  style={[
                    styles.segmentBtn,
                    authMode === 'login' && { backgroundColor: palette.surface },
                  ]}>
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: authMode === 'login' ? palette.text : palette.textSecondary,
                        fontWeight: authMode === 'login' ? '600' : '500',
                      },
                    ]}>
                    {t('登录已有账号', 'Sign In')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setAuthMode('signup');
                    setAuthError(null);
                  }}
                  style={[
                    styles.segmentBtn,
                    authMode === 'signup' && { backgroundColor: palette.surface },
                  ]}>
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: authMode === 'signup' ? palette.text : palette.textSecondary,
                        fontWeight: authMode === 'signup' ? '600' : '500',
                      },
                    ]}>
                    {t('注册新账号', 'Create Account')}
                  </Text>
                </Pressable>
              </View>

              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder={t('邮箱地址', 'Email address')}
                placeholderTextColor={palette.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.background,
                    borderColor: palette.border,
                    color: palette.text,
                  },
                ]}
              />

              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={t('密码（至少 6 位）', 'Password (6+ characters)')}
                placeholderTextColor={palette.textMuted}
                secureTextEntry
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.background,
                    borderColor: palette.border,
                    color: palette.text,
                  },
                ]}
              />

              {authError ? (
                <Text style={[styles.inlineError, { color: palette.danger }]}>{authError}</Text>
              ) : null}

              <Pressable
                onPress={handleAuthSubmit}
                disabled={authBusy}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  {
                    backgroundColor: palette.accent,
                    opacity: pressed || authBusy ? 0.78 : 1,
                  },
                ]}>
                {authBusy ? <ActivityIndicator size="small" color={palette.accentText} /> : null}
                <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
                  {authMode === 'login' ? t('登录并同步', 'Sign In & Sync') : t('注册账号', 'Sign Up')}
                </Text>
              </Pressable>
            </View>
          </>
        ) : null}

        {/* Supabase Project Connection Config */}
        <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
          {t('第一步：连接你的免费 Supabase 项目', 'Step 1: Connect Your Supabase Project')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>Project URL</Text>
          <TextInput
            value={urlInput}
            onChangeText={setUrlInput}
            placeholder="https://xxxxxxxx.supabase.co"
            placeholderTextColor={palette.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: palette.background,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />

          <View style={styles.keyLabelRow}>
            <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
              Anon / Publishable Key
            </Text>
            <Pressable onPress={() => setShowKey((prev) => !prev)} hitSlop={8}>
              <Text style={[styles.toggleShowText, { color: palette.accent }]}>
                {showKey ? t('隐藏', 'Hide') : t('显示', 'Show')}
              </Text>
            </Pressable>
          </View>
          <TextInput
            value={keyInput}
            onChangeText={setKeyInput}
            placeholder="sb_publishable_... / eyJhbGci..."
            placeholderTextColor={palette.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry={!showKey}
            style={[
              styles.input,
              {
                backgroundColor: palette.background,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />

          <Pressable
            onPress={handleSaveConfig}
            disabled={!configDirty}
            style={({ pressed }) => [
              styles.saveConfigBtn,
              {
                backgroundColor: configDirty ? palette.accent : palette.surfaceSubtle,
                opacity: pressed && configDirty ? 0.8 : 1,
              },
            ]}>
            <Text
              style={[
                styles.saveConfigText,
                { color: configDirty ? palette.accentText : palette.textMuted },
              ]}>
              {configDirty ? t('保存连接配置', 'Save Connection') : t('连接配置已保存', 'Saved')}
            </Text>
          </Pressable>
        </View>

        {/* One-Click Copy SQL Setup */}
        <Text style={[styles.sectionHeader, { color: palette.textMuted }]}>
          {t('第二步：在 Supabase 初始化数据表与图片存储桶', 'Step 2: Initialize Tables & Storage Bucket')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderSubtle,
            },
          ]}>
          <Text style={[styles.guideText, { color: palette.textSecondary }]}>
            {t(
              '1. 打开 supabase.com 免费创建项目，在 Project Settings → API 中复制 Project URL 和 Publishable/Anon Key 填入上方。\n2. 点击下方按钮复制建表 SQL，粘贴到 Supabase 左侧 SQL Editor 中点击 Run，即自动建好数据表、RLS 行级隐私保护与图片存储桶。\n3. 回到本页注册/登录邮箱账号，即可多设备无感同步！',
              '1. Create a free project on supabase.com and paste your Project URL and Publishable/Anon Key above.\n2. Copy the SQL script below and run it in Supabase SQL Editor to create tables, Row Level Security policies, and the media bucket.\n3. Return here to sign up or sign in and enjoy automatic cross-device sync.'
            )}
          </Text>

          <Pressable
            onPress={handleCopySql}
            style={({ pressed }) => [
              styles.copySqlBtn,
              {
                backgroundColor: palette.accentSoft,
                opacity: pressed ? 0.78 : 1,
              },
            ]}>
            <Ionicons name="copy-outline" size={16} color={palette.accent} />
            <Text style={[styles.copySqlText, { color: palette.accent }]}>
              {t('一键复制建表 SQL 脚本', 'Copy Setup SQL Script')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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
  heroCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  heroIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTextCol: {
    flex: 1,
    gap: 4,
  },
  heroTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  heroSub: {
    fontSize: 13,
    lineHeight: 19,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radii.md,
  },
  errorBannerText: {
    fontSize: 12.5,
    flex: 1,
  },
  loggedInActions: {
    gap: 12,
    marginTop: 4,
  },
  autoSyncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  autoSyncTextCol: {
    flex: 1,
    gap: 2,
    paddingRight: 10,
  },
  rowTitle: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
  },
  signOutBtn: {
    paddingVertical: 10,
    borderRadius: Radii.md,
    alignItems: 'center',
  },
  signOutText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  card: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 15,
    gap: 10,
  },
  segmentWrap: {
    flexDirection: 'row',
    borderRadius: Radii.md,
    padding: 3,
    gap: 4,
    marginBottom: 2,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Radii.sm + 2,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 13.5,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  keyLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  toggleShowText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  input: {
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  inlineError: {
    fontSize: 12.5,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: Radii.md,
  },
  primaryBtnText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  saveConfigBtn: {
    paddingVertical: 11,
    borderRadius: Radii.md,
    alignItems: 'center',
    marginTop: 4,
  },
  saveConfigText: {
    fontSize: 14,
    fontWeight: '600',
  },
  guideText: {
    fontSize: 13,
    lineHeight: 20,
  },
  copySqlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: Radii.md,
    marginTop: 2,
  },
  copySqlText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
