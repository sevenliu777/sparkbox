import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { tr } from '@/i18n';
import type { Note, NoteAttachment, NoteImageAttachment } from '@/types';

const IMAGES_DIR_NAME = 'sparkbox_images';
// Avoid repeated synchronous disk stat() calls during FlatList scrolling & re-renders
const fileExistsCache = new Map<string, boolean>();

function makeAttachmentId(): string {
  return `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function getImagesDir(): Directory {
  const dir = new Directory(Paths.document, IMAGES_DIR_NAME);
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

export async function persistLocalImage(
  sourceUri: string,
  width?: number,
  height?: number
): Promise<NoteImageAttachment> {
  const id = makeAttachmentId();

  if (Platform.OS === 'web') {
    return {
      id,
      type: 'image',
      localUri: sourceUri,
      remoteUrl: null,
      width,
      height,
    };
  }

  try {
    const extMatch = sourceUri.match(/\.(jpg|jpeg|png|webp|heic)(?:\?|$)/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const destDir = getImagesDir();
    const destFile = new File(destDir, `${id}.${ext}`);
    const srcFile = new File(sourceUri);
    await srcFile.copy(destFile);
    fileExistsCache.set(destFile.uri, true);

    return {
      id,
      type: 'image',
      localUri: destFile.uri,
      remoteUrl: null,
      width,
      height,
    };
  } catch {
    // Fallback to original URI if copy fails
    return {
      id,
      type: 'image',
      localUri: sourceUri,
      remoteUrl: null,
      width,
      height,
    };
  }
}

export async function pickImagesFromLibrary(
  maxRemaining = 4
): Promise<{ ok: boolean; attachments: NoteImageAttachment[]; error?: string }> {
  try {
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        return {
          ok: false,
          attachments: [],
          error: tr(
            '需要相册权限才能选择图片，请在 iOS 设置中开启',
            'Photo library access is required. Enable it in iOS Settings.'
          ),
        };
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: maxRemaining > 1,
      selectionLimit: maxRemaining,
      quality: 0.72,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { ok: true, attachments: [] };
    }

    const saved: NoteImageAttachment[] = [];
    for (const asset of result.assets.slice(0, maxRemaining)) {
      const att = await persistLocalImage(asset.uri, asset.width, asset.height);
      saved.push(att);
    }

    return { ok: true, attachments: saved };
  } catch {
    return {
      ok: false,
      attachments: [],
      error: tr('打开相册失败，请稍后重试', 'Could not open photo library. Please try again.'),
    };
  }
}

export async function takePhotoAttachment(): Promise<{
  ok: boolean;
  attachment: NoteImageAttachment | null;
  error?: string;
}> {
  if (Platform.OS === 'web') {
    return {
      ok: false,
      attachment: null,
      error: tr(
        '网页端不支持直接调用系统相机，请从相册选图',
        'Camera capture is unavailable on web. Pick an image from files instead.'
      ),
    };
  }

  try {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      return {
        ok: false,
        attachment: null,
        error: tr(
          '需要相机权限才能拍照，请在 iOS 设置中开启',
          'Camera access is required. Enable it in iOS Settings.'
        ),
      };
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.72,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { ok: true, attachment: null };
    }

    const asset = result.assets[0];
    const att = await persistLocalImage(asset.uri, asset.width, asset.height);
    return { ok: true, attachment: att };
  } catch {
    return {
      ok: false,
      attachment: null,
      error: tr('打开相机失败，请稍后重试', 'Could not open camera. Please try again.'),
    };
  }
}

export function getDisplayImageUri(att: NoteImageAttachment): string {
  if (Platform.OS !== 'web' && att.localUri) {
    const cached = fileExistsCache.get(att.localUri);
    if (cached === true) return att.localUri;
    if (cached === false) return att.remoteUrl || att.localUri;

    try {
      const exists = new File(att.localUri).exists;
      fileExistsCache.set(att.localUri, exists);
      if (exists) return att.localUri;
    } catch {
      fileExistsCache.set(att.localUri, false);
    }
  }
  return att.remoteUrl || att.localUri;
}

/**
 * Deletes local sandbox image files belonging to removed attachments or permanently deleted notes.
 */
export function deleteLocalImageFiles(attachments: NoteAttachment[]): void {
  if (Platform.OS === 'web' || !attachments.length) return;

  for (const att of attachments) {
    if (att.type !== 'image' || !att.localUri) continue;
    if (!att.localUri.includes(IMAGES_DIR_NAME)) continue;
    try {
      const file = new File(att.localUri);
      if (file.exists) {
        file.delete();
      }
      fileExistsCache.delete(att.localUri);
    } catch {
      // Ignore individual cleanup errors
    }
  }
}

/**
 * Sweeps orphan image files inside sparkbox_images/ that are no longer referenced by any note.
 */
export function cleanupOrphanLocalImages(allNotes: Note[]): void {
  if (Platform.OS === 'web') return;

  try {
    const dir = new Directory(Paths.document, IMAGES_DIR_NAME);
    if (!dir.exists) return;

    const referencedUris = new Set<string>();
    const referencedNames = new Set<string>();
    for (const note of allNotes) {
      for (const att of note.attachments) {
        if (att.type === 'image' && att.localUri) {
          referencedUris.add(att.localUri);
          const seg = att.localUri.split('/').pop();
          if (seg) referencedNames.add(seg);
        }
      }
    }

    for (const entry of dir.list()) {
      if (!(entry instanceof File)) continue;
      if (referencedUris.has(entry.uri) || referencedNames.has(entry.name)) continue;
      try {
        entry.delete();
        fileExistsCache.delete(entry.uri);
      } catch {
        // Ignore locked/missing files
      }
    }
  } catch {
    // Ignore directory listing errors
  }
}
