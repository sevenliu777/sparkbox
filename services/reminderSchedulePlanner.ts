import { getActiveLanguage, tr } from '@/i18n';
import type { AppSettings, Note, RepeatRule, ResolvedLanguage } from '@/types';
import { computeNextRepeatDate, formatRepeatRuleLabel } from '@/utils/date';

export const MAX_TOTAL_REMINDER_SLOTS = 60; // iOS hard cap is 64; keep 4 slots headroom
export const MAX_FOLLOWUPS_PER_NOTE = 36; // 36 * 20 min = 12 hours while app stays closed
export const DEMO_NOTIFICATION_PREFIX = 'sb_demo:';

const MANAGED_PREFIX = 'sb:';
const IMMINENT_HORIZON_MS = 48 * 60 * 60 * 1000; // 48 hours
const PASS1_BASELINE_FOLLOWUPS = 6;
const PASS2_DEEP_FOLLOWUPS = 18;

export type PlannedTriggerSpec =
  | { kind: 'primary'; triggerDateMs: number; repeatRule: RepeatRule }
  | { kind: 'date'; triggerDateMs: number }
  | { kind: 'interval_repeat'; intervalSeconds: number };

export interface PlannedNotification {
  identifier: string;
  noteId: string;
  kind: 'primary' | 'followup' | 'overdue_nag' | 'overdue_bridge';
  title: string;
  body: string;
  threadIdentifier: string;
  data: Record<string, unknown>;
  trigger: PlannedTriggerSpec;
}

export function normalizeReminderBody(
  content: string,
  lang: ResolvedLanguage = getActiveLanguage()
): string {
  const cleanBody = content.replace(/\s+/g, ' ').trim();
  if (!cleanBody) return tr('你有一条灵感提醒到期了', 'You have a reminder due now', lang);
  return cleanBody.length > 100 ? `${cleanBody.slice(0, 100)}…` : cleanBody;
}

/**
 * Deterministic short hash (FNV-1a 32-bit -> base36) to detect content changes in IDs.
 */
export function hashNotificationText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function isManagedReminderNotification(
  identifier: string,
  data?: Record<string, unknown> | null
): boolean {
  if (identifier.startsWith(DEMO_NOTIFICATION_PREFIX)) return false;
  if (identifier.startsWith(MANAGED_PREFIX)) return true;
  // Also catch legacy V2.2.0 random UUID reminder notifications carrying data.noteId
  return typeof data?.noteId === 'string' && data.noteId.length > 0;
}

export function doesNotificationBelongToNote(
  identifier: string,
  data: Record<string, unknown> | null | undefined,
  noteId: string
): boolean {
  if (identifier.startsWith(DEMO_NOTIFICATION_PREFIX)) return false;
  if (data?.noteId === noteId) return true;
  if (identifier.startsWith(MANAGED_PREFIX) && identifier.includes(`:${noteId}:`)) return true;
  return false;
}

function parseBridgeFireMs(identifier: string, noteId: string, hash: string): number | null {
  const prefix = `${MANAGED_PREFIX}bridge:${noteId}:`;
  const suffix = `:${hash}`;
  if (!identifier.startsWith(prefix) || !identifier.endsWith(suffix)) return null;
  const raw = identifier.slice(prefix.length, identifier.length - suffix.length);
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function getSafeIntervalMin(settings: AppSettings): number {
  const raw = settings.persistentReminderIntervalMin;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 20;
  return Math.max(1, Math.min(180, Math.round(raw)));
}

/**
 * Pure, deterministic planner that builds the exact set of iOS/Android local notifications
 * to keep scheduled for all active pending reminders within iOS's 64-notification limit.
 */
export function planReminderNotifications(
  notes: Note[],
  settings: AppSettings,
  nowMs: number = Date.now(),
  existingIdentifiers: ReadonlySet<string> = new Set(),
  lang: ResolvedLanguage = getActiveLanguage()
): PlannedNotification[] {
  const persistentEnabled = settings.persistentReminderEnabled !== false;
  const intervalMin = getSafeIntervalMin(settings);
  const intervalMs = intervalMin * 60 * 1000;

  const pending = notes.filter(
    (n) => !n.deletedAt && n.reminderStatus === 'pending' && Boolean(n.reminderAt)
  );

  if (pending.length === 0) return [];

  const overdue: { note: Note; reminderMs: number }[] = [];
  const upcoming: { note: Note; reminderMs: number }[] = [];

  for (const note of pending) {
    const reminderMs = new Date(note.reminderAt!).getTime();
    if (!Number.isFinite(reminderMs)) continue;
    if (reminderMs <= nowMs) {
      overdue.push({ note, reminderMs });
    } else {
      upcoming.push({ note, reminderMs });
    }
  }

  overdue.sort((a, b) => a.reminderMs - b.reminderMs);
  upcoming.sort((a, b) => a.reminderMs - b.reminderMs);

  const planned: PlannedNotification[] = [];
  const usedIds = new Set<string>();

  const pushPlan = (item: PlannedNotification): boolean => {
    if (planned.length >= MAX_TOTAL_REMINDER_SLOTS) return false;
    if (usedIds.has(item.identifier)) return false;
    usedIds.add(item.identifier);
    planned.push(item);
    return true;
  };

  // ---------------------------------------------------------------------------
  // 1. Overdue notes: reserve 1 repeating TIME_INTERVAL slot each (infinite nag)
  // ---------------------------------------------------------------------------
  const overdueBridgeCandidates: PlannedNotification[] = [];

  for (const { note, reminderMs } of overdue) {
    if (planned.length >= MAX_TOTAL_REMINDER_SLOTS) break;

    const body = normalizeReminderBody(note.content, lang);
    const hash = hashNotificationText(`${lang}|${body}`);
    const threadIdentifier = `sparkbox_note_${note.id}`;

    if (persistentEnabled) {
      const nagId = `${MANAGED_PREFIX}nag:${note.id}:${intervalMin}:${hash}`;
      const alreadyHasNag = existingIdentifiers.has(nagId);

      pushPlan({
        identifier: nagId,
        noteId: note.id,
        kind: 'overdue_nag',
        title: tr(
          `闪念提醒 · 尚未完成（每 ${intervalMin} 分钟）`,
          `SparkBox · Still Pending (Every ${intervalMin}m)`,
          lang
        ),
        body,
        threadIdentifier,
        data: { noteId: note.id, kind: 'overdue_nag', intervalMin },
        trigger: { kind: 'interval_repeat', intervalSeconds: intervalMin * 60 },
      });

      // Preserve an active unexpired bridge, or add one if we are right before the next cadence mark
      if (alreadyHasNag) {
        for (const existingId of existingIdentifiers) {
          const bridgeMs = parseBridgeFireMs(existingId, note.id, hash);
          if (bridgeMs !== null && bridgeMs > nowMs + 2000 && bridgeMs <= nowMs + intervalMs) {
            overdueBridgeCandidates.push({
              identifier: existingId,
              noteId: note.id,
              kind: 'overdue_bridge',
              title: tr('闪念提醒 · 尚未完成', 'SparkBox · Still Pending', lang),
              body,
              threadIdentifier,
              data: { noteId: note.id, kind: 'overdue_bridge' },
              trigger: { kind: 'date', triggerDateMs: bridgeMs },
            });
            break;
          }
        }
      } else {
        const elapsedMs = Math.max(0, nowMs - reminderMs);
        const remInCycle = elapsedMs % intervalMs;
        const msUntilNextBoundary = remInCycle === 0 ? intervalMs : intervalMs - remInCycle;
        const bridgeWindowMs = Math.min(5 * 60 * 1000, Math.floor(intervalMs * 0.25));

        if (msUntilNextBoundary > 5000 && msUntilNextBoundary <= bridgeWindowMs) {
          const bridgeMs = nowMs + msUntilNextBoundary;
          overdueBridgeCandidates.push({
            identifier: `${MANAGED_PREFIX}bridge:${note.id}:${bridgeMs}:${hash}`,
            noteId: note.id,
            kind: 'overdue_bridge',
            title: tr('闪念提醒 · 尚未完成', 'SparkBox · Still Pending', lang),
            body,
            threadIdentifier,
            data: { noteId: note.id, kind: 'overdue_bridge' },
            trigger: { kind: 'date', triggerDateMs: bridgeMs },
          });
        }
      }
    } else if (note.repeatRule !== 'none') {
      // Persistent nag disabled, but keep next cycle alive for repeating habits
      const nextRepeat = computeNextRepeatDate(note.reminderAt!, note.repeatRule, new Date(nowMs));
      if (nextRepeat && nextRepeat.getTime() > nowMs) {
        const nextMs = nextRepeat.getTime();
        const repeatLabel = formatRepeatRuleLabel(note.repeatRule, lang);
        pushPlan({
          identifier: `${MANAGED_PREFIX}pri:${note.id}:${nextMs}:${note.repeatRule}:${hash}`,
          noteId: note.id,
          kind: 'primary',
          title: repeatLabel
            ? tr(`闪念提醒 · ${repeatLabel}`, `SparkBox · ${repeatLabel}`, lang)
            : tr('闪念提醒', 'SparkBox Reminder', lang),
          body,
          threadIdentifier,
          data: { noteId: note.id, kind: 'primary' },
          trigger: { kind: 'primary', triggerDateMs: nextMs, repeatRule: note.repeatRule },
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Upcoming notes: reserve 1 primary slot each (chronological order)
  // ---------------------------------------------------------------------------
  const scheduledUpcoming: {
    note: Note;
    reminderMs: number;
    body: string;
    hash: string;
    threadIdentifier: string;
    maxAllowedFollowUps: number;
    allocatedFollowUps: number;
  }[] = [];

  for (const { note, reminderMs } of upcoming) {
    if (planned.length >= MAX_TOTAL_REMINDER_SLOTS) break;

    const body = normalizeReminderBody(note.content, lang);
    const hash = hashNotificationText(`${lang}|${body}`);
    const threadIdentifier = `sparkbox_note_${note.id}`;
    const repeatLabel = formatRepeatRuleLabel(note.repeatRule, lang);

    const added = pushPlan({
      identifier: `${MANAGED_PREFIX}pri:${note.id}:${reminderMs}:${note.repeatRule}:${hash}`,
      noteId: note.id,
      kind: 'primary',
      title: repeatLabel
        ? tr(`闪念提醒 · ${repeatLabel}`, `SparkBox · ${repeatLabel}`, lang)
        : tr('闪念提醒', 'SparkBox Reminder', lang),
      body,
      threadIdentifier,
      data: { noteId: note.id, kind: 'primary' },
      trigger: { kind: 'primary', triggerDateMs: reminderMs, repeatRule: note.repeatRule },
    });

    if (added && persistentEnabled) {
      let maxAllowedFollowUps = MAX_FOLLOWUPS_PER_NOTE;
      if (note.repeatRule !== 'none') {
        const nextCycle = computeNextRepeatDate(
          note.reminderAt!,
          note.repeatRule,
          new Date(reminderMs)
        );
        if (nextCycle) {
          const spanMs = nextCycle.getTime() - reminderMs - 60 * 1000;
          maxAllowedFollowUps = Math.max(
            0,
            Math.min(MAX_FOLLOWUPS_PER_NOTE, Math.floor(spanMs / intervalMs))
          );
        }
      }

      if (maxAllowedFollowUps > 0) {
        scheduledUpcoming.push({
          note,
          reminderMs,
          body,
          hash,
          threadIdentifier,
          maxAllowedFollowUps,
          allocatedFollowUps: 0,
        });
      }
    }
  }

  // Add overdue bridge notifications after all essential primaries are secured
  for (const bridge of overdueBridgeCandidates) {
    if (planned.length >= MAX_TOTAL_REMINDER_SLOTS) break;
    pushPlan(bridge);
  }

  // ---------------------------------------------------------------------------
  // 3. Allocate remaining slots as pre-scheduled follow-ups for upcoming notes
  // ---------------------------------------------------------------------------
  if (!persistentEnabled || scheduledUpcoming.length === 0) {
    return planned;
  }

  let remainingSlots = MAX_TOTAL_REMINDER_SLOTS - planned.length;
  if (remainingSlots <= 0) return planned;

  // Pass 1: Guarantee baseline follow-ups for imminent notes (within 48h)
  const imminentEntries = scheduledUpcoming.filter(
    (entry) => entry.reminderMs - nowMs <= IMMINENT_HORIZON_MS
  );
  if (imminentEntries.length > 0 && remainingSlots > 0) {
    const baseline = Math.min(
      PASS1_BASELINE_FOLLOWUPS,
      Math.max(1, Math.floor(remainingSlots / imminentEntries.length))
    );
    for (const entry of imminentEntries) {
      if (remainingSlots <= 0) break;
      const grant = Math.min(baseline, entry.maxAllowedFollowUps, remainingSlots);
      entry.allocatedFollowUps += grant;
      remainingSlots -= grant;
    }
  }

  // Pass 2: Deep coverage (up to 18 follow-ups = 6h at 20m) soonest-first
  for (const entry of scheduledUpcoming) {
    if (remainingSlots <= 0) break;
    const cap = Math.min(PASS2_DEEP_FOLLOWUPS, entry.maxAllowedFollowUps);
    const need = Math.max(0, cap - entry.allocatedFollowUps);
    if (need === 0) continue;
    const grant = Math.min(need, remainingSlots);
    entry.allocatedFollowUps += grant;
    remainingSlots -= grant;
  }

  // Pass 3: Extended coverage (up to 36 follow-ups = 12h at 20m) soonest-first
  for (const entry of scheduledUpcoming) {
    if (remainingSlots <= 0) break;
    const need = Math.max(0, entry.maxAllowedFollowUps - entry.allocatedFollowUps);
    if (need === 0) continue;
    const grant = Math.min(need, remainingSlots);
    entry.allocatedFollowUps += grant;
    remainingSlots -= grant;
  }

  // Emit follow-up DATE notifications
  for (const entry of scheduledUpcoming) {
    for (let k = 1; k <= entry.allocatedFollowUps; k += 1) {
      const fireMs = entry.reminderMs + k * intervalMs;
      if (fireMs <= nowMs + 2000) continue;
      pushPlan({
        identifier: `${MANAGED_PREFIX}fu:${entry.note.id}:${fireMs}:${entry.hash}`,
        noteId: entry.note.id,
        kind: 'followup',
        title: tr(
          `闪念提醒 · 尚未完成（第 ${k} 次）`,
          `SparkBox · Reminder #${k} (Pending)`,
          lang
        ),
        body: entry.body,
        threadIdentifier: entry.threadIdentifier,
        data: {
          noteId: entry.note.id,
          kind: 'followup',
          followUpIndex: k,
          intervalMin,
        },
        trigger: { kind: 'date', triggerDateMs: fireMs },
      });
    }
  }

  return planned;
}
