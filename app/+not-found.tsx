import { Link, Stack } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useApp } from '@/context/AppContext';

export default function NotFoundScreen() {
  const { palette, t } = useApp();

  return (
    <>
      <Stack.Screen options={{ title: t('页面不存在', 'Page Not Found') }} />
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <Text style={[styles.title, { color: palette.text }]}>
          {t('没有找到这个页面', 'This screen does not exist')}
        </Text>

        <Link href="/" style={styles.link}>
          <Text style={[styles.linkText, { color: palette.accent }]}>
            {t('返回闪念箱首页', 'Back to SparkBox')}
          </Text>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  link: {
    marginTop: 14,
    paddingVertical: 10,
  },
  linkText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
});
