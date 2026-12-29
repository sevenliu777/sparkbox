/**
 * Matches inline hashtags like #工作, #iOS开发, #2026-目标.
 * Must be preceded by start-of-string or whitespace (or punctuation) so URLs like https://a.b/#frag are ignored.
 */
const TAG_CHAR_CLASS = '[\\u4e00-\\u9fff\\u3400-\\u4dbfA-Za-z0-9_\\-]';
const TAG_REGEX = new RegExp(`(^|[\\s\\u3000，。！？、；：（）()\\[\\]])#(${TAG_CHAR_CLASS}{1,30})`, 'g');

export function extractTags(content: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  TAG_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG_REGEX.exec(content)) !== null) {
    const tag = match[2].trim();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      result.push(tag);
    }
  }
  return result;
}

export interface ContentSegment {
  type: 'text' | 'tag';
  value: string;
  tagName?: string;
}

export function splitContentWithTags(content: string): ContentSegment[] {
  const segments: ContentSegment[] = [];
  TAG_REGEX.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TAG_REGEX.exec(content)) !== null) {
    const prefix = match[1];
    const tagName = match[2];
    const hashStart = match.index + prefix.length;

    if (hashStart > lastIndex) {
      segments.push({
        type: 'text',
        value: content.slice(lastIndex, hashStart),
      });
    }

    segments.push({
      type: 'tag',
      value: `#${tagName}`,
      tagName,
    });

    lastIndex = hashStart + 1 + tagName.length;
  }

  if (lastIndex < content.length) {
    segments.push({
      type: 'text',
      value: content.slice(lastIndex),
    });
  }

  return segments;
}

export function sanitizeTagName(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[^\u4e00-\u9fff\u3400-\u4dbfA-Za-z0-9_\-]/g, '')
    .slice(0, 30);
}

export function renameTagInContent(content: string, oldName: string, newName: string): string {
  const escaped = escapeRegExp(oldName);
  const regex = new RegExp(
    `(^|[\\s\\u3000，。！？、；：（）()\\[\\]])#${escaped}(?![\\u4e00-\\u9fff\\u3400-\\u4dbfA-Za-z0-9_\\-])`,
    'g'
  );
  return content.replace(regex, `$1#${newName}`);
}

export function removeTagFromContent(content: string, tagName: string): string {
  const escaped = escapeRegExp(tagName);
  const regex = new RegExp(
    `(^|[\\s\\u3000，。！？、；：（）()\\[\\]])#${escaped}(?![\\u4e00-\\u9fff\\u3400-\\u4dbfA-Za-z0-9_\\-])`,
    'g'
  );
  return content
    .replace(regex, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .trim();
}

/**
 * Extracts active partial tag when user is typing "#xxx" at the end of the text.
 */
export function getActiveTagQuery(text: string): string | null {
  const match = text.match(/(?:^|[\s\u3000])#([\u4e00-\u9fff\u3400-\u4dbfA-Za-z0-9_\-]*)$/);
  return match ? match[1] : null;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
