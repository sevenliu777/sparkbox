import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import { tr } from '@/i18n';

import {
  getAllNotesIncludingDeleted,
  getAllTagsIncludingDeleted,
  updateNoteAttachmentsRecord,
  upsertSyncedNoteRecord,
  upsertSyncedTagRecord,
} from '@/services/database';
import { cancelAllNotificationsForNote } from '@/services/notifications';
import { getSupabaseClient } from '@/services/supabase';
import type {
  Note,
  NoteAttachment,
  NoteImageAttachment,
  ReminderStatus,
  RepeatRule,
  SupabaseConfig,
} from '@/types';
import { extractTags } from '@/utils/tags';

interface CloudNoteRow {
  id: string;
  user_id: string;
  content: string;
  is_pinned: boolean;
  reminder_at: string | null;
  reminder_status: ReminderStatus;
  repeat_rule: RepeatRule;
  completed_at: string | null;
  deleted_at: string | null;
  attachments: NoteAttachment[] | null;
  sort_order: number | null;
  created_at: string;
  updated_at: string;
}

interface CloudTagRow {
  user_id: string;
  name: string;
  sort_order: number | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface SyncResult {
  ok: boolean;
  pushed: number;
  pulled: number;
  uploadedImages: number;
  syncedAt?: string;
  error?: string;
}

async function uploadImageToStorage(
  supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
  userId: string,
  att: NoteImageAttachment
): Promise<string | null> {
  if (att.remoteUrl) return att.remoteUrl;
  if (!att.localUri) return null;

  try {
    const extMatch = att.localUri.match(/\.(jpg|jpeg|png|webp|heic)(?:\?|$)/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const storagePath = `${userId}/${att.id}.${ext}`;

    let body: Uint8Array | Blob;
    if (Platform.OS === 'web') {
      const resp = await fetch(att.localUri);
      body = await resp.blob();
    } else {
      const file = new File(att.localUri);
      if (!file.exists) return null;
      body = await file.bytes();
    }

    const { error } = await supabase.storage
      .from('sparkbox-media')
      .upload(storagePath, body, { contentType, upsert: true });

    if (error) return null;

    const { data } = supabase.storage.from('sparkbox-media').getPublicUrl(storagePath);
    return data.publicUrl ?? null;
  } catch {
    return null;
  }
}

export async function runSupabaseSync(config: SupabaseConfig): Promise<SyncResult> {
  const supabase = getSupabaseClient(config);
  if (!supabase) {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      uploadedImages: 0,
      error: tr('未配置 Supabase', 'Supabase is not configured'),
    };
  }

  try {
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData.user) {
      return {
        ok: false,
        pushed: 0,
        pulled: 0,
        uploadedImages: 0,
        error: tr('尚未登录云同步账号', 'Not signed in to cloud sync'),
      };
    }

    const userId = userData.user.id;
    let uploadedImages = 0;

    // 1. Load local notes and upload any pending local image attachments first
    const localNotes = await getAllNotesIncludingDeleted();
    for (const note of localNotes) {
      if (note.deletedAt || !note.attachments.length) continue;

      let changed = false;
      const nextAttachments: NoteAttachment[] = [];

      for (const att of note.attachments) {
        if (att.type === 'image' && !att.remoteUrl) {
          const remoteUrl = await uploadImageToStorage(supabase, userId, att);
          if (remoteUrl) {
            nextAttachments.push({ ...att, remoteUrl });
            uploadedImages += 1;
            changed = true;
            continue;
          }
        }
        nextAttachments.push(att);
      }

      if (changed) {
        note.attachments = nextAttachments;
        await updateNoteAttachmentsRecord(note.id, nextAttachments, true);
      }
    }

    // 2. Fetch cloud notes for this user
    const { data: remoteRows, error: fetchErr } = await supabase
      .from('sparkbox_notes')
      .select('*')
      .eq('user_id', userId);

    if (fetchErr) {
      return {
        ok: false,
        pushed: 0,
        pulled: 0,
        uploadedImages,
        error: tr(`读取云端失败：${fetchErr.message}`, `Failed to fetch cloud data: ${fetchErr.message}`),
      };
    }

    const remoteMap = new Map<string, CloudNoteRow>();
    for (const row of (remoteRows ?? []) as CloudNoteRow[]) {
      remoteMap.set(row.id, row);
    }

    const localMap = new Map<string, Note>();
    for (const note of localNotes) {
      localMap.set(note.id, note);
    }

    const toPush: CloudNoteRow[] = [];
    let pulled = 0;

    // 3. Reconcile local vs remote using Last-Write-Wins on updated_at
    for (const local of localNotes) {
      const remote = remoteMap.get(local.id);
      const localTime = new Date(local.updatedAt).getTime();
      const remoteTime = remote ? new Date(remote.updated_at).getTime() : 0;

      if (!remote || localTime > remoteTime + 500) {
        toPush.push({
          id: local.id,
          user_id: userId,
          content: local.content,
          is_pinned: local.isPinned,
          reminder_at: local.reminderAt,
          reminder_status: local.reminderStatus,
          repeat_rule: local.repeatRule,
          completed_at: local.completedAt,
          deleted_at: local.deletedAt,
          attachments: local.attachments,
          sort_order: local.sortOrder,
          created_at: local.createdAt,
          updated_at: local.updatedAt,
        });
      }
    }

    for (const remote of remoteMap.values()) {
      const local = localMap.get(remote.id);
      const localTime = local ? new Date(local.updatedAt).getTime() : 0;
      const remoteTime = new Date(remote.updated_at).getTime();

      if (!local || remoteTime > localTime + 500) {
        // Preserve existing localUri for matching image attachments when merging
        const localImageUriById = new Map<string, string>();
        for (const att of local?.attachments ?? []) {
          if (att.type === 'image' && att.localUri) {
            localImageUriById.set(att.id, att.localUri);
          }
        }

        const mergedAttachments: NoteAttachment[] = (remote.attachments ?? []).map((att) => {
          if (att.type === 'image') {
            return {
              ...att,
              localUri: localImageUriById.get(att.id) ?? att.remoteUrl ?? att.localUri ?? '',
            };
          }
          return att;
        });

        await cancelAllNotificationsForNote(remote.id, local?.notificationId);

        await upsertSyncedNoteRecord({
          id: remote.id,
          content: remote.content,
          isPinned: remote.is_pinned,
          reminderAt: remote.reminder_at,
          reminderStatus: remote.reminder_status,
          repeatRule: remote.repeat_rule ?? 'none',
          notificationId: null,
          completedAt: remote.completed_at,
          deletedAt: remote.deleted_at,
          sortOrder: typeof remote.sort_order === 'number' ? remote.sort_order : 0,
          createdAt: remote.created_at,
          updatedAt: remote.updated_at,
          tags: extractTags(remote.content),
          attachments: mergedAttachments,
        });
        pulled += 1;
      }
    }

    if (toPush.length > 0) {
      const { error: upsertErr } = await supabase
        .from('sparkbox_notes')
        .upsert(toPush, { onConflict: 'user_id,id' });
      if (upsertErr) {
        return {
          ok: false,
          pushed: 0,
          pulled,
          uploadedImages,
          error: tr(`上传云端失败：${upsertErr.message}`, `Failed to upload to cloud: ${upsertErr.message}`),
        };
      }
    }

    // 4. Sync tags with Last-Write-Wins on updated_at (supports sort order & deletion tombstones)
    const localTags = await getAllTagsIncludingDeleted();
    const { data: remoteTagRows } = await supabase
      .from('sparkbox_tags')
      .select('user_id, name, sort_order, deleted_at, created_at, updated_at')
      .eq('user_id', userId);

    const remoteTagMap = new Map<string, CloudTagRow>();
    for (const row of (remoteTagRows ?? []) as CloudTagRow[]) {
      remoteTagMap.set(row.name, row);
    }

    const localTagMap = new Map(localTags.map((t) => [t.name, t]));
    const tagsToPush: CloudTagRow[] = [];

    for (const localTag of localTags) {
      const remote = remoteTagMap.get(localTag.name);
      const localTime = new Date(localTag.updatedAt || localTag.createdAt).getTime();
      const remoteTime = remote
        ? new Date(remote.updated_at || remote.created_at).getTime()
        : 0;

      if (!remote || localTime > remoteTime + 500) {
        tagsToPush.push({
          user_id: userId,
          name: localTag.name,
          sort_order: localTag.sortOrder,
          deleted_at: localTag.deletedAt,
          created_at: localTag.createdAt,
          updated_at: localTag.updatedAt || localTag.createdAt,
        });
      }
    }

    for (const remoteTag of remoteTagMap.values()) {
      const localTag = localTagMap.get(remoteTag.name);
      const localTime = localTag
        ? new Date(localTag.updatedAt || localTag.createdAt).getTime()
        : 0;
      const remoteTime = new Date(remoteTag.updated_at || remoteTag.created_at).getTime();

      if (!localTag || remoteTime > localTime + 500) {
        await upsertSyncedTagRecord({
          name: remoteTag.name,
          sortOrder: Number(remoteTag.sort_order ?? 0),
          deletedAt: remoteTag.deleted_at ?? null,
          createdAt: remoteTag.created_at,
          updatedAt: remoteTag.updated_at || remoteTag.created_at,
        });
      }
    }

    if (tagsToPush.length > 0) {
      await supabase.from('sparkbox_tags').upsert(tagsToPush, { onConflict: 'user_id,name' });
    }

    return {
      ok: true,
      pushed: toPush.length,
      pulled,
      uploadedImages,
      syncedAt: new Date().toISOString(),
    };
  } catch {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      uploadedImages: 0,
      error: tr('同步遇到网络异常，请稍后重试', 'Network error during sync. Please try again.'),
    };
  }
}
