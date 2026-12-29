import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { getActiveLanguage, tr } from '@/i18n';
import type { Note } from '@/types';
import { formatFullDateTime, formatRepeatRuleLabel, pad2 } from '@/utils/date';

function buildDateStamp(date = new Date()): string {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(
    date.getHours()
  )}${pad2(date.getMinutes())}`;
}

export function buildMarkdownExport(notes: Note[]): string {
  const lang = getActiveLanguage();
  const lines: string[] = [
    tr('# 闪念箱（SparkBox）导出备份', '# SparkBox Backup Export', lang),
    '',
    tr(
      `> 导出时间：${formatFullDateTime(new Date().toISOString(), lang)}  `,
      `> Exported: ${formatFullDateTime(new Date().toISOString(), lang)}  `,
      lang
    ),
    tr(`> 总计条目：${notes.length} 条`, `> Total Notes: ${notes.length}`, lang),
    '',
    '---',
    '',
  ];

  for (const note of notes) {
    const badges: string[] = [];
    if (note.isPinned) badges.push(tr('📌 置顶', '📌 Pinned', lang));
    const repeatSuffix =
      note.repeatRule !== 'none'
        ? tr(
            `（重复：${formatRepeatRuleLabel(note.repeatRule, lang)}）`,
            ` (Repeats: ${formatRepeatRuleLabel(note.repeatRule, lang)})`,
            lang
          )
        : '';

    if (note.reminderStatus === 'pending' && note.reminderAt) {
      badges.push(
        tr(
          `🔔 待提醒：${formatFullDateTime(note.reminderAt, lang)}${repeatSuffix}`,
          `🔔 Reminder: ${formatFullDateTime(note.reminderAt, lang)}${repeatSuffix}`,
          lang
        )
      );
    } else if (note.reminderStatus === 'completed' && note.reminderAt) {
      badges.push(
        tr(
          `✅ 已完成提醒：${formatFullDateTime(note.reminderAt, lang)}${repeatSuffix}`,
          `✅ Completed: ${formatFullDateTime(note.reminderAt, lang)}${repeatSuffix}`,
          lang
        )
      );
    }

    lines.push(`### ${formatFullDateTime(note.createdAt, lang)}`);
    if (badges.length > 0) {
      lines.push(`> ${badges.join(' · ')}`);
    }
    lines.push('');
    lines.push(note.content);

    const links = note.attachments.filter((a) => a.type === 'link');
    const images = note.attachments.filter((a) => a.type === 'image');
    if (links.length > 0) {
      lines.push('');
      for (const link of links) {
        lines.push(`- 🔗 [${link.title}](${link.url})`);
      }
    }
    if (images.length > 0) {
      lines.push('');
      lines.push(
        tr(
          `- 🖼 包含 ${images.length} 张图片附件`,
          `- 🖼 ${images.length} image attachment${images.length > 1 ? 's' : ''}`,
          lang
        )
      );
    }

    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}

export function buildJsonExport(notes: Note[]): string {
  return JSON.stringify(
    {
      app: 'SparkBox',
      version: '2.4.0',
      exportedAt: new Date().toISOString(),
      total: notes.length,
      notes,
    },
    null,
    2
  );
}

function triggerWebDownload(filename: string, content: string, mimeType: string) {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function exportNotesFile(
  notes: Note[],
  format: 'markdown' | 'json'
): Promise<{ success: boolean; message: string }> {
  const stamp = buildDateStamp();
  const isMarkdown = format === 'markdown';
  const filename = isMarkdown ? `sparkbox-backup-${stamp}.md` : `sparkbox-backup-${stamp}.json`;
  const mimeType = isMarkdown ? 'text/markdown' : 'application/json';
  const content = isMarkdown ? buildMarkdownExport(notes) : buildJsonExport(notes);

  if (Platform.OS === 'web') {
    triggerWebDownload(filename, content, mimeType);
    return { success: true, message: tr(`已下载 ${filename}`, `Downloaded ${filename}`) };
  }

  try {
    const file = new File(Paths.cache, filename);
    file.create({ overwrite: true });
    await file.write(content);

    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      return {
        success: false,
        message: tr('当前设备不支持系统分享导出', 'System share sheet is unavailable on this device'),
      };
    }

    await Sharing.shareAsync(file.uri, {
      mimeType,
      dialogTitle: isMarkdown
        ? tr('导出 Markdown 备份', 'Export Markdown Backup')
        : tr('导出 JSON 备份', 'Export JSON Backup'),
      UTI: isMarkdown ? 'net.daringfireball.markdown' : 'public.json',
    });

    return { success: true, message: tr('已唤起系统分享面板', 'Opened share sheet') };
  } catch {
    return { success: false, message: tr('导出失败，请稍后重试', 'Export failed. Please try again.') };
  }
}
