import type { NoteLinkAttachment } from '@/types';

const URL_REGEX = /https?:\/\/[^\s\u3000<>"'）)】，。！？；：]+/gi;

export function extractUrls(content: string): string[] {
  const seen = new Set<string>();
  const matches = content.match(URL_REGEX) ?? [];
  const results: string[] = [];

  for (const raw of matches) {
    // Trim trailing punctuation commonly attached to URLs in Chinese/English text
    const cleaned = raw.replace(/[.,;:!?)}\]]+$/, '');
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      results.push(cleaned);
    }
  }

  return results;
}

export function extractDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchMetaContent(html: string, attrName: string, attrValue: string): string | null {
  const patterns = [
    new RegExp(
      `<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']+)["']`,
      'i'
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrValue}["']`,
      'i'
    ),
  ];
  for (const regex of patterns) {
    const m = html.match(regex);
    if (m?.[1]) return decodeHtmlEntities(m[1]);
  }
  return null;
}

function resolveMaybeRelativeUrl(maybeUrl: string | null, baseUrl: string): string | undefined {
  if (!maybeUrl) return undefined;
  try {
    return new URL(maybeUrl, baseUrl).toString();
  } catch {
    return undefined;
  }
}

export function buildFallbackLinkAttachment(url: string): NoteLinkAttachment {
  const domain = extractDomain(url);
  return {
    id: `link-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    type: 'link',
    url,
    title: domain,
    domain,
  };
}

const MAX_CONTENT_LENGTH_BYTES = 1_500_000;
const MAX_READ_BYTES = 32_768;

async function readHeadSnippet(response: Response, controller: AbortController): Promise<string> {
  const reader = response.body?.getReader?.();
  if (!reader) {
    const fullText = await response.text();
    return fullText.slice(0, 28_000);
  }

  const decoder = new TextDecoder('utf-8');
  let collected = '';
  let bytesRead = 0;

  try {
    while (bytesRead < MAX_READ_BYTES) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      bytesRead += value.byteLength;
      collected += decoder.decode(value, { stream: true });
      if (collected.includes('</head>')) break;
    }
    collected += decoder.decode();
  } finally {
    reader.cancel().catch(() => {});
    controller.abort();
  }

  return collected.slice(0, 28_000);
}

export async function fetchLinkMetadata(url: string): Promise<NoteLinkAttachment> {
  const fallback = buildFallbackLinkAttachment(url);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    if (!response.ok) return fallback;

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      controller.abort();
      return fallback;
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const byteSize = Number(contentLengthHeader);
      if (Number.isFinite(byteSize) && byteSize > MAX_CONTENT_LENGTH_BYTES) {
        controller.abort();
        return fallback;
      }
    }

    const headSnippet = await readHeadSnippet(response, controller);

    const ogTitle =
      matchMetaContent(headSnippet, 'property', 'og:title') ??
      matchMetaContent(headSnippet, 'name', 'twitter:title');
    const titleTagMatch = headSnippet.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = ogTitle ?? (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : fallback.title);

    const description =
      matchMetaContent(headSnippet, 'property', 'og:description') ??
      matchMetaContent(headSnippet, 'name', 'description') ??
      matchMetaContent(headSnippet, 'name', 'twitter:description') ??
      undefined;

    const rawImage =
      matchMetaContent(headSnippet, 'property', 'og:image') ??
      matchMetaContent(headSnippet, 'name', 'twitter:image');

    return {
      ...fallback,
      title: title.slice(0, 120) || fallback.domain,
      description: description ? description.slice(0, 180) : undefined,
      imageUrl: resolveMaybeRelativeUrl(rawImage, url),
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}
