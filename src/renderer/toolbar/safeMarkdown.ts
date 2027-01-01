import { Marked, type Tokens } from 'marked';
import DOMPurify from 'dompurify';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(href: string | null | undefined): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// Layer 1: Custom marked instance that NEVER passes raw HTML through and
// strips non-http(s) link protocols (e.g., javascript:, data:, file:).
const safeMarked = new Marked({
  breaks: true,
  gfm: true,
  renderer: {
    html(token: Tokens.HTML | Tokens.Tag): string {
      return escapeHtml(token.raw ?? token.text ?? '');
    },
    link(token: Tokens.Link): string {
      const label = this.parser.parseInline(token.tokens);
      if (!isSafeHttpUrl(token.href)) return label;
      const href = escapeHtml(token.href);
      const titleAttr = token.title ? ` title="${escapeHtml(token.title)}"` : '';
      return `<a href="${href}"${titleAttr} rel="noopener noreferrer">${label}</a>`;
    },
    image(token: Tokens.Image): string {
      // Never auto-load remote tracking pixels or untrusted images from LLM output.
      return escapeHtml(token.text || token.href || '');
    },
  },
});

// Layer 2: DOMPurify strict allowlist sanitization (fails closed to escaped text
// if DOMPurify is ever unavailable in a given environment).
export function renderSafeMarkdown(src: string): string {
  const html = safeMarked.parse(src) as string;
  if (!DOMPurify || !DOMPurify.isSupported) {
    return `<p>${escapeHtml(src)}</p>`;
  }
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
      'br',
      'strong',
      'em',
      'code',
      'pre',
      'ul',
      'ol',
      'li',
      'blockquote',
      'h1',
      'h2',
      'h3',
      'h4',
      'a',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'hr',
      'del',
      'span',
    ],
    ALLOWED_ATTR: ['href', 'title', 'class', 'rel'],
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
  });
}
