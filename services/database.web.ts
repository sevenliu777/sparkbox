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

const WEB_STORAGE_KEY = 'sparkbox_notes_web_v1';
const WEB_TAGS_KEY = 'sparkbox_tags_web_v1';

interface StoredTag {
  id: string;
  name: string;
  sortOrder: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function generateId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function readStandaloneTags(): StoredTag[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(WEB_TAGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredTag>[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is Partial<StoredTag> & { name: string } => Boolean(t?.name))
      .map((t, index) => ({
        id: t.id ?? generateId(),
        name: t.name,
        sortOrder: typeof t.sortOrder === 'number' ? t.sortOrder : index,
        deletedAt: t.deletedAt ?? null,
        createdAt: t.createdAt ?? new Date().toISOString(),
        updatedAt: t.updatedAt ?? t.createdAt ?? new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

function writeStandaloneTags(tags: StoredTag[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(WEB_TAGS_KEY, JSON.stringify(tags));
  } catch {
    // Ignore storage quota errors
  }
}

function getNextSortOrder(tags: StoredTag[]): number {
  const active = tags.filter((t) => !t.deletedAt);
  if (active.length === 0) return 0;
  return Math.max(...active.map((t) => t.sortOrder)) + 1;
}

function ensureTagsFromContent(content: string, reviveDeleted = true): void {
  const names = extractTags(content);
  if (names.length === 0) return;

  const list = readStandaloneTags();
  const now = new Date().toISOString();
  let changed = false;

  for (const name of names) {
    const existing = list.find((t) => t.name === name);
    if (!existing) {
      list.push({
        id: generateId(),
        name,
        sortOrder: getNextSortOrder(list),
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      changed = true;
    } else if (existing.deletedAt && reviveDeleted) {
      existing.deletedAt = null;
      existing.sortOrder = getNextSortOrder(list);
      existing.updatedAt = now;
      changed = true;
    }
  }

  if (changed) writeStandaloneTags(list);
}

function readAll(): Note[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(WEB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<Note>[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, idx) => ({
      id: item.id ?? generateId(),
      content: item.content ?? '',
      isPinned: Boolean(item.isPinned),
      reminderAt: item.reminderAt ?? null,
      reminderStatus: item.reminderStatus ?? 'none',
      repeatRule: item.repeatRule ?? 'none',
      notificationId: item.notificationId ?? null,
      completedAt: item.completedAt ?? null,
      deletedAt: item.deletedAt ?? null,
      sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx * 1000,
      createdAt: item.createdAt ?? new Date().toISOString(),
      updatedAt: item.updatedAt ?? new Date().toISOString(),
      tags: Array.isArray(item.tags) ? item.tags : extractTags(item.content ?? ''),
      attachments: Array.isArray(item.attachments) ? item.attachments : [],
    }));
  } catch {
    return [];
  }
}

function writeAll(notes: Note[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage quota errors
  }
}

function sortActiveNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export async function initDatabase(): Promise<void> {
  // No-op on web localStorage
}

export async function purgeExpiredTrashRecords(retentionDays = TRASH_RETENTION_DAYS): Promise<number> {
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const all = readAll();
  const kept = all.filter((n) => !n.deletedAt || new Date(n.deletedAt).getTime() >= cutoffMs);
  const removed = all.length - kept.length;
  if (removed > 0) writeAll(kept);
  return removed;
}

export async function getAllNotes(): Promise<Note[]> {
  return sortActiveNotes(readAll().filter((n) => !n.deletedAt));
}

export async function getAllNotesIncludingDeleted(): Promise<Note[]> {
  return readAll().sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export async function getTrashedNotes(): Promise<Note[]> {
  return readAll()
    .filter((n) => Boolean(n.deletedAt))
    .sort((a, b) => new Date(b.deletedAt!).getTime() - new Date(a.deletedAt!).getTime());
}

export async function getNoteById(id: string): Promise<Note | null> {
  return readAll().find((item) => item.id === id) ?? null;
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
  const now = input.createdAt ?? new Date().toISOString();
  const notes = readAll();
  const activeOrders = notes.filter((n) => !n.deletedAt).map((n) => n.sortOrder);
  const sortOrder = activeOrders.length > 0 ? Math.min(...activeOrders) - 1000 : 0;

  const note: Note = {
    id: generateId(),
    content: input.content,
    isPinned: Boolean(input.isPinned),
    reminderAt: input.reminderAt ?? null,
    reminderStatus: input.reminderAt ? input.reminderStatus ?? 'pending' : 'none',
    repeatRule: input.reminderAt ? input.repeatRule ?? 'none' : 'none',
    notificationId: input.notificationId ?? null,
    completedAt: null,
    deletedAt: null,
    sortOrder,
    createdAt: now,
    updatedAt: now,
    tags: extractTags(input.content),
    attachments: input.attachments ?? [],
  };

  notes.unshift(note);
  writeAll(notes);
  ensureTagsFromContent(input.content, true);
  return note;
}

export async function updateNoteContentRecord(id: string, content: string): Promise<Note | null> {
  const notes = readAll();
  const index = notes.findIndex((n) => n.id === id);
  if (index === -1) return null;

  const updated: Note = {
    ...notes[index],
    content,
    tags: extractTags(content),
    updatedAt: new Date().toISOString(),
  };
  notes[index] = updated;
  writeAll(notes);
  ensureTagsFromContent(content, true);
  return updated;
}

export async function updateNoteAttachmentsRecord(
  id: string,
  attachments: NoteAttachment[],
  preserveUpdatedAt = false
): Promise<void> {
  const notes = readAll();
  const index = notes.findIndex((n) => n.id === id);
  if (index === -1) return;
  notes[index] = {
    ...notes[index],
    attachments,
    updatedAt: preserveUpdatedAt ? notes[index].updatedAt : new Date().toISOString(),
  };
  writeAll(notes);
}

export async function upsertSyncedNoteRecord(note: Note): Promise<void> {
  const notes = readAll();
  const index = notes.findIndex((n) => n.id === note.id);
  const normalized: Note = {
    ...note,
    tags: extractTags(note.content),
    attachments: note.attachments ?? [],
  };
  if (index === -1) {
    notes.push(normalized);
  } else {
    notes[index] = normalized;
  }
  writeAll(notes);
  if (!note.deletedAt) {
    ensureTagsFromContent(note.content, false);
  }
}

export async function updateNotePinRecord(id: string, isPinned: boolean): Promise<void> {
  const notes = readAll();
  const index = notes.findIndex((n) => n.id === id);
  if (index === -1) return;
  notes[index] = {
    ...notes[index],
    isPinned,
    updatedAt: new Date().toISOString(),
  };
  writeAll(notes);
}

export async function updateNoteSortOrderRecord(id: string, sortOrder: number): Promise<void> {
  const notes = readAll();
  const index = notes.findIndex((n) => n.id === id);
  if (index === -1) return;
  notes[index] = {
    ...notes[index],
    sortOrder,
    updatedAt: new Date().toISOString(),
  };
  writeAll(notes);
}

export async function rebalanceNotesSortOrderRecords(orderedIds: string[]): Promise<void> {
  const now = new Date().toISOString();
  const map = new Map(orderedIds.map((id, i) => [id, i * 1000]));
  const notes = readAll().map((n) =>
    map.has(n.id) ? { ...n, sortOrder: map.get(n.id)!, updatedAt: now } : n
  );
  writeAll(notes);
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
  const notes = readAll();
  const index = notes.findIndex((n) => n.id === id);
  if (index === -1) return;
  notes[index] = {
    ...notes[index],
    reminderAt: params.reminderAt,
    reminderStatus: params.reminderStatus,
    repeatRule: params.repeatRule,
    notificationId: params.notificationId,
    completedAt: params.completedAt,
    updatedAt: new Date().toISOString(),
  };
  writeAll(notes);
}

export async function softDeleteNoteRecord(id: string): Promise<void> {
  const now = new Date().toISOString();
  const notes = readAll().map((n) =>
    n.id === id ? { ...n, deletedAt: now, notificationId: null, updatedAt: now } : n
  );
  writeAll(notes);
}

export async function restoreNoteRecord(id: string): Promise<Note | null> {
  const now = new Date().toISOString();
  let restored: Note | null = null;
  const notes = readAll().map((n) => {
    if (n.id !== id) return n;
    restored = { ...n, deletedAt: null, updatedAt: now };
    return restored;
  });
  writeAll(notes);
  if (restored) {
    ensureTagsFromContent((restored as Note).content, true);
  }
  return restored;
}

export async function permanentlyDeleteNoteRecord(id: string): Promise<void> {
  const notes = readAll().filter((n) => n.id !== id);
  writeAll(notes);
}

export async function emptyTrashRecords(): Promise<void> {
  const notes = readAll().filter((n) => !n.deletedAt);
  writeAll(notes);
}

export async function getTagsWithCounts(): Promise<TagWithCount[]> {
  const activeNotes = readAll().filter((n) => !n.deletedAt);
  const stored = readStandaloneTags();
  const deletedSet = new Set(stored.filter((t) => Boolean(t.deletedAt)).map((t) => t.name));

  const counts = new Map<
    string,
    { id: string; count: number; sortOrder: number; createdAt: string; updatedAt: string }
  >();

  for (const tag of stored) {
    if (tag.deletedAt) continue;
    counts.set(tag.name, {
      id: tag.id,
      count: 0,
      sortOrder: tag.sortOrder,
      createdAt: tag.createdAt,
      updatedAt: tag.updatedAt,
    });
  }

  let fallbackOrder = getNextSortOrder(stored);
  for (const note of activeNotes) {
    const tags = extractTags(note.content);
    for (const name of tags) {
      if (deletedSet.has(name)) continue;
      const current = counts.get(name);
      if (current) {
        current.count += 1;
      } else {
        counts.set(name, {
          id: name,
          count: 1,
          sortOrder: fallbackOrder++,
          createdAt: note.createdAt,
          updatedAt: note.updatedAt,
        });
      }
    }
  }

  return Array.from(counts.entries())
    .map(([name, info]) => ({
      id: info.id,
      name,
      count: info.count,
      sortOrder: info.sortOrder,
      createdAt: info.createdAt,
      updatedAt: info.updatedAt,
    }))
    .sort((a, b) =>
      a.sortOrder !== b.sortOrder
        ? a.sortOrder - b.sortOrder
        : a.createdAt.localeCompare(b.createdAt)
    );
}

export async function getAllTagsIncludingDeleted(): Promise<TagSyncRecord[]> {
  return readStandaloneTags();
}

export async function upsertSyncedTagRecord(tag: Omit<TagSyncRecord, 'id'>): Promise<void> {
  const current = readStandaloneTags();
  const existing = current.find((t) => t.name === tag.name);
  if (existing) {
    existing.sortOrder = tag.sortOrder;
    existing.deletedAt = tag.deletedAt;
    existing.updatedAt = tag.updatedAt;
  } else {
    current.push({
      id: generateId(),
      name: tag.name,
      sortOrder: tag.sortOrder,
      deletedAt: tag.deletedAt,
      createdAt: tag.createdAt,
      updatedAt: tag.updatedAt,
    });
  }
  writeStandaloneTags(current);
}

export async function createTagRecord(name: string, explicitSortOrder?: number): Promise<void> {
  const current = readStandaloneTags();
  const now = new Date().toISOString();
  const existing = current.find((t) => t.name === name);
  if (existing && !existing.deletedAt) return;

  const sortOrder = explicitSortOrder ?? getNextSortOrder(current);
  if (existing && existing.deletedAt) {
    existing.deletedAt = null;
    existing.sortOrder = sortOrder;
    existing.updatedAt = now;
  } else {
    current.push({
      id: generateId(),
      name,
      sortOrder,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }
  writeStandaloneTags(current);
}

export async function reorderTagsRecords(orderedNames: string[]): Promise<void> {
  const current = readStandaloneTags();
  const now = new Date().toISOString();
  orderedNames.forEach((name, index) => {
    const existing = current.find((t) => t.name === name && !t.deletedAt);
    if (existing) {
      existing.sortOrder = index;
      existing.updatedAt = now;
    } else {
      current.push({
        id: generateId(),
        name,
        sortOrder: index,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  });
  writeStandaloneTags(current);
}

export async function renameTagAcrossNotes(oldName: string, newName: string): Promise<void> {
  const now = new Date().toISOString();
  const notes = readAll().map((note) => {
    if (!extractTags(note.content).includes(oldName)) return note;
    const content = renameTagInContent(note.content, oldName, newName);
    return {
      ...note,
      content,
      tags: extractTags(content),
      updatedAt: now,
    };
  });
  writeAll(notes);

  const standalone = readStandaloneTags();
  const oldTag = standalone.find((t) => t.name === oldName);
  const preservedOrder = oldTag?.sortOrder ?? getNextSortOrder(standalone);

  if (oldTag) {
    oldTag.deletedAt = now;
    oldTag.updatedAt = now;
  }

  const target = standalone.find((t) => t.name === newName);
  if (target) {
    target.deletedAt = null;
    target.sortOrder = preservedOrder;
    target.updatedAt = now;
  } else {
    standalone.push({
      id: generateId(),
      name: newName,
      sortOrder: preservedOrder,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }
  writeStandaloneTags(standalone);
}

export async function removeTagAcrossNotes(tagName: string): Promise<void> {
  const now = new Date().toISOString();
  const notes = readAll().map((note) => {
    if (!extractTags(note.content).includes(tagName)) return note;
    const nextContent = removeTagFromContent(note.content, tagName);
    return {
      ...note,
      content: nextContent,
      tags: extractTags(nextContent),
      updatedAt: now,
    };
  });
  writeAll(notes);

  const standalone = readStandaloneTags();
  const existing = standalone.find((t) => t.name === tagName);
  if (existing) {
    existing.deletedAt = now;
    existing.updatedAt = now;
  } else {
    standalone.push({
      id: generateId(),
      name: tagName,
      sortOrder: 0,
      deletedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  }
  writeStandaloneTags(standalone);
}
