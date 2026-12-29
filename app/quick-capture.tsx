import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { View } from 'react-native';

import { useApp } from '@/context/AppContext';

/**
 * Deep-link target for `sparkbox://quick-capture` (triggered from iOS Lock Screen & Home Screen Widgets).
 * Immediately switches to Inbox and auto-focuses the bottom chat input bar.
 */
export default function QuickCaptureRedirectScreen() {
  const { palette, requestFocusComposer } = useApp();

  useEffect(() => {
    requestFocusComposer();
    router.replace('/');
  }, [requestFocusComposer]);

  return <View style={{ flex: 1, backgroundColor: palette.background }} />;
}
