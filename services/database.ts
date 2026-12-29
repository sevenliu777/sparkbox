import * as SQLite from 'expo-sqlite';

import {
  TRASH_RETENTION_DAYS,
  type Note,
  type NoteAttachment,
  type ReminderStatus,
  type RepeatRule,
  type TagSyncRecord,
  type TagWithCount,
} from '@/types';
import { extractTags, removeTagFromContent, renameTagInContent } from '@/utils/tags';

interface NoteRow {
  id: string;
  content: string;
  is_pinned: number;
  reminder_at: string | null;
  reminder_status: ReminderStatus;
  repeat_rule: RepeatRule | null;
  notification_id: string | null;
  completed_at: string | null;
  deleted_at: string | null;
  attachments_json: string | null;
  sort_order: number | null;
  created_at: string;
  updated_at: string;
  tag_names: string | null;
}

interface TagRow {
  id: string;
  name: string;
  count: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface RawTagRow {
  id: string;
  name: string;
  sort_order: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function generateId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseAttachments(raw: string | null | undefined): NoteAttachment[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NoteAttachment[]) : [];
  } catch {
    return [];
  }
}

async function getNextTopNoteSortOrder(db: SQLite.SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ min_order: number | null }>(
    'SELECT MIN(sort_order) AS min_order FROM notes WHERE deleted_at IS NULL'
  );
  return row?.min_order != null ? Number(row.min_order) - 1000 : 0;
}

async function getNextTagSortOrder(db: SQLite.SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ max_order: number | null }>(
    'SELECT MAX(sort_order) AS max_order FROM tags WHERE deleted_at IS NULL'
  );
  return row?.max_order != null ? Number(row.max_order) + 1 : 0;
}

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('sparkbox.db');
      await db.execAsync(`
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS notes (
          id TEXT PRIMARY KEY NOT NULL,
          content TEXT NOT NULL,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          reminder_at TEXT,
          reminder_status TEXT NOT NULL DEFAULT 'none',
          repeat_rule TEXT NOT NULL DEFAULT 'none',
          notification_id TEXT,
          completed_at TEXT,
          deleted_at TEXT,
          attachments_json TEXT NOT NULL DEFAULT '[]',
          sort_order REAL NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tags (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL UNIQUE,
          sort_order INTEGER NOT NULL DEFAULT 0,
          deleted_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS note_tags (
          note_id TEXT NOT NULL,
          tag_id TEXT NOT NULL,
          PRIMARY KEY (note_id, tag_id),
          FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
          FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_notes_created_at ON notes(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_notes_reminder ON notes(reminder_status, reminder_at);
        CREATE INDEX IF NOT EXISTS idx_note_tags_tag_id ON note_tags(tag_id);
      `);

      const noteColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(notes)');
      if (!noteColumns.some((col) => col.name === 'repeat_rule')) {
        await db.execAsync(
          "ALTER TABLE notes ADD COLUMN repeat_rule TEXT NOT NULL DEFAULT 'none';"
        );
      }
      if (!noteColumns.some((col) => col.name === 'deleted_at')) {
        await db.execAsync('ALTER TABLE notes ADD COLUMN deleted_at TEXT;');
      }
      if (!noteColumns.some((col) => col.name === 'attachments_json')) {
        await db.execAsync(
          "ALTER TABLE notes ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]';"
        );
      }
      let addedNoteSortOrder = false;
      if (!noteColumns.some((col) => col.name === 'sort_order')) {
        await db.execAsync('ALTER TABLE notes ADD COLUMN sort_order REAL NOT NULL DEFAULT 0;');
        addedNoteSortOrder = true;
      }
      await db.execAsync('CREATE INDEX IF NOT EXISTS idx_notes_deleted_at ON notes(deleted_at);');
      await db.execAsync('CREATE INDEX IF NOT EXISTS idx_notes_sort_order ON notes(sort_order ASC);');

      if (addedNoteSortOrder) {
        const existingNotes = await db.getAllAsync<{ id: string }>(
          'SELECT id FROM notes ORDER BY is_pinned DESC, created_at DESC'
        );
        for (let i = 0; i < existingNotes.length; i += 1) {
          await db.runAsync('UPDATE notes SET sort_order = ? WHERE id = ?', [
            i * 1000,
            existingNotes[i].id,
          ]);
        }
      }

      const tagColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(tags)');
      let addedSortOrder = false;
      if (!tagColumns.some((col) => col.name === 'sort_order')) {
        await db.execAsync('ALTER TABLE tags ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;');
        addedSortOrder = true;
      }
      if (!tagColumns.some((col) => col.name === 'deleted_at')) {
        await db.execAsync('ALTER TABLE tags ADD COLUMN deleted_at TEXT;');
      }
      if (!tagColumns.some((col) => col.name === 'updated_at')) {
        await db.execAsync("ALTER TABLE tags ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';");
      }
      await db.execAsync("UPDATE tags SET updated_at = created_at WHERE updated_at = '' OR updated_at IS NULL;");
      await db.execAsync(
        'CREATE INDEX IF NOT EXISTS idx_tags_sort_order ON tags(deleted_at, sort_order ASC);'
      );

      // Assign distinct initial sort orders if migrating from pre-V2.1 schema
      if (addedSortOrder) {
        const existingTags = await db.getAllAsync<{ id: string }>(
          'SELECT id FROM tags WHERE deleted_at IS NULL ORDER BY created_at ASC, name ASC'
        );
        for (let i = 0; i < existingTags.length; i += 1) {
          await db.runAsync('UPDATE tags SET sort_order = ? WHERE id = ?', [i, existingTags[i].id]);
        }
      }

      return db;
    })();
  }
  return dbPromise;
}

function mapRowToNote(row: NoteRow): Note {
  const tagsFromJoin = row.tag_names ? row.tag_names.split('\u001F').filter(Boolean) : [];
  const tags = tagsFromJoin.length > 0 ? tagsFromJoin : extractTags(row.content);
  return {
    id: row.id,
    content: row.content,
    isPinned: row.is_pinned === 1,
    reminderAt: row.reminder_at,
    reminderStatus: row.reminder_status,
    repeatRule: row.repeat_rule ?? 'none',
    notificationId: row.notification_id,
    completedAt: row.completed_at,
    deletedAt: row.deleted_at,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    tags,
    attachments: parseAttachments(row.attachments_json),
  };
}

async function syncTagsForNote(
  db: SQLite.SQLiteDatabase,
  noteId: string,
  content: string,
  reviveDeletedTags = true
): Promise<string[]> {
  const tagNames = extractTags(content);
  const now = new Date().toISOString();

  await db.runAsync('DELETE FROM note_tags WHERE note_id = ?', [noteId]);

  for (const name of tagNames) {
    let existing = await db.getFirstAsync<{ id: string; deleted_at: string | null }>(
      'SELECT id, deleted_at FROM tags WHERE name = ?',
      [name]
    );
    if (!existing) {
      const tagId = generateId();
      const nextOrder = await getNextTagSortOrder(db);
      await db.runAsync(
        'INSERT OR IGNORE INTO tags (id, name, sort_order, deleted_at, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)',
        [tagId, name, nextOrder, now, now]
      );
      existing = await db.getFirstAsync<{ id: string; deleted_at: string | null }>(
        'SELECT id, deleted_at FROM tags WHERE name = ?',
        [name]
      );
    } else if (existing.deleted_at && reviveDeletedTags) {
      const nextOrder = await getNextTagSortOrder(db);
      await db.runAsync(
        'UPDATE tags SET deleted_at = NULL, sort_order = ?, updated_at = ? WHERE id = ?',
        [nextOrder, now, existing.id]
      );
      existing = { id: existing.id, deleted_at: null };
    }

    if (existing && !existing.deleted_at) {
      await db.runAsync('INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)', [
        noteId,
        existing.id,
      ]);
    }
  }

  return tagNames;
}

export async function initDatabase(): Promise<void> {
  await getDb();
}

export async function purgeExpiredTrashRecords(retentionDays = TRASH_RETENTION_DAYS): Promise<number> {
  const db = await getDb();
  const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  const result = await db.runAsync(
    'DELETE FROM notes WHERE deleted_at IS NOT NULL AND deleted_at < ?',
    [cutoffIso]
  );
  return result.changes;
}

export async function getAllNotes(): Promise<Note[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<NoteRow>(`
    SELECT
      n.*,
      GROUP_CONCAT(t.name, CHAR(31)) AS tag_names
    FROM notes n
    LEFT JOIN note_tags nt ON n.id = nt.note_id
    LEFT JOIN tags t ON nt.tag_id = t.id AND t.deleted_at IS NULL
    WHERE n.deleted_at IS NULL
    GROUP BY n.id
    ORDER BY n.is_pinned DESC, n.created_at DESC
  `);
  return rows.map(mapRowToNote);
}

export async function getAllNotesIncludingDeleted(): Promise<Note[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<NoteRow>(`
    SELECT
      n.*,
      GROUP_CONCAT(t.name, CHAR(31)) AS tag_names
    FROM notes n
    LEFT JOIN note_tags nt ON n.id = nt.note_id
    LEFT JOIN tags t ON nt.tag_id = t.id AND t.deleted_at IS NULL
    GROUP BY n.id
    ORDER BY n.updated_at DESC
  `);
  return rows.map(mapRowToNote);
}

export async function getTrashedNotes(): Promise<Note[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<NoteRow>(`
    SELECT
      n.*,
      GROUP_CONCAT(t.name, CHAR(31)) AS tag_names
    FROM notes n
    LEFT JOIN note_tags nt ON n.id = nt.note_id
    LEFT JOIN tags t ON nt.tag_id = t.id AND t.deleted_at IS NULL
    WHERE n.deleted_at IS NOT NULL
    GROUP BY n.id
    ORDER BY n.deleted_at DESC
  `);
  return rows.map(mapRowToNote);
}

export async function getNoteById(id: string): Promise<Note | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<NoteRow>(
    `
    SELECT
      n.*,
      GROUP_CONCAT(t.name, CHAR(31)) AS tag_names
    FROM notes n
    LEFT JOIN note_tags nt ON n.id = nt.note_id
    LEFT JOIN tags t ON nt.tag_id = t.id AND t.deleted_at IS NULL
    WHERE n.id = ?
    GROUP BY n.id
  `,
    [id]
  );
  return row ? mapRowToNote(row) : null;
}

export interface CreateNoteInput {
  content: string;
  isPinned?: boolean;
  reminderAt?: string | null;
  reminderStatus?: ReminderStatus;
  repeatRule?: RepeatRule;
  notificationId?: string | null;
  attachments?: NoteAttachment[];
  createdAt?: string;
}

export async function createNoteRecord(input: CreateNoteInput): Promise<Note> {
  const db = await getDb();
  const id = generateId();
  const now = input.createdAt ?? new Date().toISOString();
  const reminderStatus: ReminderStatus = input.reminderAt
    ? input.reminderStatus ?? 'pending'
    : 'none';
  const repeatRule: RepeatRule = input.reminderAt ? input.repeatRule ?? 'none' : 'none';
  const attachments = input.attachments ?? [];
  const sortOrder = await getNextTopNoteSortOrder(db);

  await db.runAsync(
    `INSERT INTO notes (
      id, content, is_pinned, reminder_at, reminder_status, repeat_rule, notification_id, completed_at, deleted_at, attachments_json, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?)`,
    [
      id,
      input.content,
      input.isPinned ? 1 : 0,
      input.reminderAt ?? null,
      reminderStatus,
      repeatRule,
      input.notificationId ?? null,
      JSON.stringify(attachments),
      sortOrder,
      now,
      now,
    ]
  );

  const tags = await syncTagsForNote(db, id, input.content, true);

  return {
    id,
    content: input.content,
    isPinned: Boolean(input.isPinned),
    reminderAt: input.reminderAt ?? null,
    reminderStatus,
    repeatRule,
    notificationId: input.notificationId ?? null,
    completedAt: null,
    deletedAt: null,
    sortOrder,
    createdAt: now,
    updatedAt: now,
    tags,
    attachments,
  };
}

export async function updateNoteContentRecord(id: string, content: string): Promise<Note | null> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync('UPDATE notes SET content = ?, updated_at = ? WHERE id = ?', [content, now, id]);
  await syncTagsForNote(db, id, content, true);
  return getNoteById(id);
}

export async function updateNoteAttachmentsRecord(
  id: string,
  attachments: NoteAttachment[],
  preserveUpdatedAt = false
): Promise<void> {
  const db = await getDb();
  if (preserveUpdatedAt) {
    await db.runAsync('UPDATE notes SET attachments_json = ? WHERE id = ?', [
      JSON.stringify(attachments),
      id,
    ]);
  } else {
    const now = new Date().toISOString();
    await db.runAsync('UPDATE notes SET attachments_json = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify(attachments),
      now,
      id,
    ]);
  }
}

export async function upsertSyncedNoteRecord(note: Note): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO notes (
      id, content, is_pinned, reminder_at, reminder_status, repeat_rule, notification_id, completed_at, deleted_at, attachments_json, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      content = excluded.content,
      is_pinned = excluded.is_pinned,
      reminder_at = excluded.reminder_at,
      reminder_status = excluded.reminder_status,
      repeat_rule = excluded.repeat_rule,
      notification_id = excluded.notification_id,
      completed_at = excluded.completed_at,
      deleted_at = excluded.deleted_at,
      attachments_json = excluded.attachments_json,
      sort_order = excluded.sort_order,
      updated_at = excluded.updated_at`,
    [
      note.id,
      note.content,
      note.isPinned ? 1 : 0,
      note.reminderAt,
      note.reminderStatus,
      note.repeatRule,
      note.notificationId,
      note.completedAt,
      note.deletedAt,
      JSON.stringify(note.attachments ?? []),
      typeof note.sortOrder === 'number' ? note.sortOrder : 0,
      note.createdAt,
      note.updatedAt,
    ]
  );

  // Never let a trashed note or an already-tombstoned tag resurrect deleted tags during cloud sync
  if (note.deletedAt) {
    await db.runAsync('DELETE FROM note_tags WHERE note_id = ?', [note.id]);
  } else {
    await syncTagsForNote(db, note.id, note.content, false);
  }
}

export async function updateNotePinRecord(id: string, isPinned: boolean): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync('UPDATE notes SET is_pinned = ?, updated_at = ? WHERE id = ?', [
    isPinned ? 1 : 0,
    now,
    id,
  ]);
}

export async function updateNoteSortOrderRecord(id: string, sortOrder: number): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync('UPDATE notes SET sort_order = ?, updated_at = ? WHERE id = ?', [
    sortOrder,
    now,
    id,
  ]);
}

export async function rebalanceNotesSortOrderRecords(orderedIds: string[]): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (let i = 0; i < orderedIds.length; i += 1) {
      await db.runAsync('UPDATE notes SET sort_order = ?, updated_at = ? WHERE id = ?', [
        i * 1000,
        now,
        orderedIds[i],
      ]);
    }
  });
}

export async function updateNoteReminderRecord(
  id: string,
  params: {
    reminderAt: string | null;
    reminderStatus: ReminderStatus;
    repeatRule: RepeatRule;
    notificationId: string | null;
    completedAt: string | null;
  }
): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE notes
     SET reminder_at = ?, reminder_status = ?, repeat_rule = ?, notification_id = ?, completed_at = ?, updated_at = ?
     WHERE id = ?`,
    [
      params.reminderAt,
      params.reminderStatus,
      params.repeatRule,
      params.notificationId,
      params.completedAt,
      now,
      id,
    ]
  );
}

export async function softDeleteNoteRecord(id: string): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync(
    'UPDATE notes SET deleted_at = ?, notification_id = NULL, updated_at = ? WHERE id = ?',
    [now, now, id]
  );
}

export async function restoreNoteRecord(id: string): Promise<Note | null> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync('UPDATE notes SET deleted_at = NULL, updated_at = ? WHERE id = ?', [now, id]);
  const note = await getNoteById(id);
  if (note) {
    await syncTagsForNote(db, note.id, note.content, true);
  }
  return getNoteById(id);
}

export async function permanentlyDeleteNoteRecord(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM notes WHERE id = ?', [id]);
}

export async function emptyTrashRecords(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM notes WHERE deleted_at IS NOT NULL');
}

export async function getTagsWithCounts(): Promise<TagWithCount[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<TagRow>(`
    SELECT
      t.id,
      t.name,
      t.sort_order,
      t.created_at,
      t.updated_at,
      COUNT(n.id) AS count
    FROM tags t
    LEFT JOIN note_tags nt ON t.id = nt.tag_id
    LEFT JOIN notes n ON nt.note_id = n.id AND n.deleted_at IS NULL
    WHERE t.deleted_at IS NULL
    GROUP BY t.id
    ORDER BY t.sort_order ASC, t.created_at ASC, t.name ASC
  `);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    count: Number(row.count),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  }));
}

export async function getAllTagsIncludingDeleted(): Promise<TagSyncRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<RawTagRow>(
    'SELECT id, name, sort_order, deleted_at, created_at, updated_at FROM tags ORDER BY sort_order ASC, created_at ASC'
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    sortOrder: Number(row.sort_order ?? 0),
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  }));
}

export async function upsertSyncedTagRecord(tag: Omit<TagSyncRecord, 'id'>): Promise<void> {
  const db = await getDb();
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM tags WHERE name = ?', [
    tag.name,
  ]);
  if (existing) {
    await db.runAsync(
      'UPDATE tags SET sort_order = ?, deleted_at = ?, updated_at = ? WHERE id = ?',
      [tag.sortOrder, tag.deletedAt, tag.updatedAt, existing.id]
    );
    if (tag.deletedAt) {
      await db.runAsync('DELETE FROM note_tags WHERE tag_id = ?', [existing.id]);
    }
  } else {
    await db.runAsync(
      'INSERT INTO tags (id, name, sort_order, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [generateId(), tag.name, tag.sortOrder, tag.deletedAt, tag.createdAt, tag.updatedAt]
    );
  }
}

export async function createTagRecord(name: string, explicitSortOrder?: number): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  const existing = await db.getFirstAsync<{ id: string; deleted_at: string | null }>(
    'SELECT id, deleted_at FROM tags WHERE name = ?',
    [name]
  );

  if (existing && !existing.deleted_at) return;

  const sortOrder = explicitSortOrder ?? (await getNextTagSortOrder(db));
  if (existing && existing.deleted_at) {
    await db.runAsync(
      'UPDATE tags SET deleted_at = NULL, sort_order = ?, updated_at = ? WHERE id = ?',
      [sortOrder, now, existing.id]
    );
    return;
  }

  await db.runAsync(
    'INSERT INTO tags (id, name, sort_order, deleted_at, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)',
    [generateId(), name, sortOrder, now, now]
  );
}

export async function reorderTagsRecords(orderedNames: string[]): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (let index = 0; index < orderedNames.length; index += 1) {
      await db.runAsync(
        'UPDATE tags SET sort_order = ?, updated_at = ? WHERE name = ? AND deleted_at IS NULL',
        [index, now, orderedNames[index]]
      );
    }
  });
}

export async function renameTagAcrossNotes(oldName: string, newName: string): Promise<void> {
  const db = await getDb();
  const oldTag = await db.getFirstAsync<{ id: string; sort_order: number }>(
    'SELECT id, sort_order FROM tags WHERE name = ?',
    [oldName]
  );

  await createTagRecord(newName, oldTag ? Number(oldTag.sort_order) : undefined);

  const candidates = await db.getAllAsync<{ id: string; content: string; deleted_at: string | null }>(
    'SELECT id, content, deleted_at FROM notes WHERE content LIKE ?',
    [`%#${oldName}%`]
  );
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    for (const row of candidates) {
      if (!extractTags(row.content).includes(oldName)) continue;
      const nextContent = renameTagInContent(row.content, oldName, newName);
      await db.runAsync('UPDATE notes SET content = ?, updated_at = ? WHERE id = ?', [
        nextContent,
        now,
        row.id,
      ]);
      if (!row.deleted_at) {
        await syncTagsForNote(db, row.id, nextContent, true);
      }
    }

    if (oldTag) {
      await db.runAsync('DELETE FROM note_tags WHERE tag_id = ?', [oldTag.id]);
      await db.runAsync('UPDATE tags SET deleted_at = ?, updated_at = ? WHERE id = ?', [
        now,
        now,
        oldTag.id,
      ]);
    }
  });
}

export async function removeTagAcrossNotes(tagName: string): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();

  const existingTag = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM tags WHERE name = ?',
    [tagName]
  );

  // Strip #tagName from matching notes (including trashed notes) inside one atomic transaction
  const candidates = await db.getAllAsync<{ id: string; content: string; deleted_at: string | null }>(
    'SELECT id, content, deleted_at FROM notes WHERE content LIKE ?',
    [`%#${tagName}%`]
  );

  await db.withTransactionAsync(async () => {
    for (const row of candidates) {
      if (!extractTags(row.content).includes(tagName)) continue;
      const nextContent = removeTagFromContent(row.content, tagName);
      await db.runAsync('UPDATE notes SET content = ?, updated_at = ? WHERE id = ?', [
        nextContent,
        now,
        row.id,
      ]);
      if (!row.deleted_at) {
        await syncTagsForNote(db, row.id, nextContent, false);
      }
    }

    if (existingTag) {
      await db.runAsync('DELETE FROM note_tags WHERE tag_id = ?', [existingTag.id]);
      await db.runAsync('UPDATE tags SET deleted_at = ?, updated_at = ? WHERE id = ?', [
        now,
        now,
        existingTag.id,
      ]);
    }
  });
}
