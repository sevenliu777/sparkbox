import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import React, { memo, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { getDisplayImageUri } from '@/services/media';
import type { NoteAttachment, NoteImageAttachment, NoteLinkAttachment } from '@/types';

interface NoteAttachmentsViewProps {
  attachments: NoteAttachment[];
  compact?: boolean;
  editable?: boolean;
  onRemoveAttachment?: (attachmentId: string) => void;
}

export const NoteAttachmentsView = memo(function NoteAttachmentsView({
  attachments,
  compact = false,
  editable = false,
  onRemoveAttachment,
}: NoteAttachmentsViewProps) {
  const { palette } = useApp();
  const [lightboxUri, setLightboxUri] = useState<string | null>(null);

  const images = useMemo(
    () => (attachments ?? []).filter((a): a is NoteImageAttachment => a.type === 'image'),
    [attachments]
  );
  const links = useMemo(
    () => (attachments ?? []).filter((a): a is NoteLinkAttachment => a.type === 'link'),
    [attachments]
  );

  if (images.length === 0 && links.length === 0) return null;

  const handleOpenLink = (url: string) => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') window.open(url, '_blank');
      return;
    }
    WebBrowser.openBrowserAsync(url).catch(() => {});
  };

  return (
    <View style={styles.container}>
      {/* Image Attachments */}
      {images.length === 1 && !editable ? (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            setLightboxUri(getDisplayImageUri(images[0]));
          }}
          style={[
            styles.singleImageWrap,
            {
              borderColor: palette.borderSubtle,
              backgroundColor: palette.surfaceSubtle,
            },
          ]}>
          <Image
            source={{ uri: getDisplayImageUri(images[0]) }}
            style={compact ? styles.singleImageCompact : styles.singleImageFull}
            resizeMode="cover"
          />
        </Pressable>
      ) : images.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.imageStrip}>
          {images.map((img) => {
            const uri = getDisplayImageUri(img);
            return (
              <View key={img.id} style={styles.thumbWrap}>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    setLightboxUri(uri);
                  }}
                  style={[
                    styles.thumbFrame,
                    {
                      borderColor: palette.borderSubtle,
                      backgroundColor: palette.surfaceSubtle,
                    },
                  ]}>
                  <Image source={{ uri }} style={styles.thumbImage} resizeMode="cover" />
                </Pressable>
                {editable && onRemoveAttachment ? (
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      onRemoveAttachment(img.id);
                    }}
                    hitSlop={6}
                    style={[styles.removeBadge, { backgroundColor: palette.danger }]}>
                    <Ionicons name="close" size={12} color="#FFFFFF" />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Link Bookmark Cards */}
      {links.map((link) => (
        <Pressable
          key={link.id}
          onPress={(e) => {
            e.stopPropagation();
            handleOpenLink(link.url);
          }}
          style={({ pressed }) => [
            styles.linkCard,
            {
              backgroundColor: palette.surfaceSubtle,
              borderColor: palette.border,
              opacity: pressed ? 0.78 : 1,
            },
          ]}>
          <View style={styles.linkTextCol}>
            <View style={styles.linkDomainRow}>
              <Ionicons name="link-outline" size={13} color={palette.accent} />
              <Text style={[styles.linkDomain, { color: palette.accent }]} numberOfLines={1}>
                {link.domain}
              </Text>
            </View>
            <Text style={[styles.linkTitle, { color: palette.text }]} numberOfLines={1}>
              {link.title}
            </Text>
            {link.description ? (
              <Text
                style={[styles.linkDesc, { color: palette.textSecondary }]}
                numberOfLines={compact ? 1 : 2}>
                {link.description}
              </Text>
            ) : null}
          </View>

          {link.imageUrl ? (
            <Image
              source={{ uri: link.imageUrl }}
              style={[styles.linkThumb, { backgroundColor: palette.surface }]}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.linkIconFallback, { backgroundColor: palette.surface }]}>
              <Ionicons name="open-outline" size={17} color={palette.textMuted} />
            </View>
          )}
        </Pressable>
      ))}

      {/* Fullscreen Image Lightbox */}
      <Modal
        visible={lightboxUri !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxUri(null)}>
        <Pressable style={styles.lightboxBackdrop} onPress={() => setLightboxUri(null)}>
          <Pressable
            onPress={() => setLightboxUri(null)}
            hitSlop={12}
            style={styles.lightboxCloseBtn}>
            <Ionicons name="close-circle" size={32} color="#FFFFFF" />
          </Pressable>
          {lightboxUri ? (
            <Image
              source={{ uri: lightboxUri }}
              style={styles.lightboxImage}
              resizeMode="contain"
            />
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginTop: 10,
    gap: 8,
  },
  singleImageWrap: {
    borderRadius: Radii.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  singleImageCompact: {
    width: '100%',
    height: 168,
  },
  singleImageFull: {
    width: '100%',
    height: 240,
  },
  imageStrip: {
    gap: 8,
  },
  thumbWrap: {
    position: 'relative',
  },
  thumbFrame: {
    width: 92,
    height: 92,
    borderRadius: Radii.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  removeBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  linkTextCol: {
    flex: 1,
    gap: 3,
  },
  linkDomainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  linkDomain: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  linkTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  linkDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  linkThumb: {
    width: 48,
    height: 48,
    borderRadius: Radii.sm,
  },
  linkIconFallback: {
    width: 36,
    height: 36,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  lightboxCloseBtn: {
    position: 'absolute',
    top: 52,
    right: 20,
    zIndex: 10,
  },
  lightboxImage: {
    width: '100%',
    height: '80%',
  },
});
