import { describe, expect, it } from 'vitest';
import raw from '../vercel.json?raw';

interface Header {
  key: string;
  value: string;
}
interface Config {
  rewrites: { source: string; destination: string }[];
  headers: { source: string; headers: Header[] }[];
}

const config = JSON.parse(raw) as Config;

/** Vercel's `source` patterns are path-to-regexp; the ones used here have no named parameters, so they are plain anchored regular expressions. */
const matches = (source: string, path: string) => new RegExp(`^${source}$`).test(path);

/** What the browser ends up with: every matching rule's headers, a later rule replacing an earlier one's header of the same name. */
function headersFor(path: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const rule of config.headers) {
    if (!matches(rule.source, path)) continue;
    for (const h of rule.headers) out.set(h.key.toLowerCase(), h.value);
  }
  return out;
}

describe('vercel.json', () => {
  it('lets the embed player be framed anywhere, and nothing else', () => {
    const embed = headersFor('/embed/some-token');
    expect(embed.get('content-security-policy')).toContain('frame-ancestors *');
    expect(embed.get('content-security-policy')).not.toContain("frame-ancestors 'none'");
    expect(embed.has('x-frame-options')).toBe(false);
  });

  it('keeps every other page unframeable', () => {
    for (const path of ['/', '/projects', '/share/abc', '/docs', '/embedded', '/projects/1/embed/x']) {
      const h = headersFor(path);
      expect(h.get('content-security-policy'), path).toContain("frame-ancestors 'none'");
      expect(h.get('x-frame-options'), path).toBe('DENY');
    }
  });

  it('applies the rest of the policy to the embed page too', () => {
    const embed = headersFor('/embed/t');
    const page = headersFor('/projects');
    const strip = (csp: string) => csp.replace(/frame-ancestors [^;]+;?\s*/, '');
    expect(strip(embed.get('content-security-policy')!)).toBe(strip(page.get('content-security-policy')!));
    expect(embed.get('x-content-type-options')).toBe('nosniff');
    expect(embed.get('referrer-policy')).toBe(page.get('referrer-policy'));
    expect(embed.get('permissions-policy')).toBe(page.get('permissions-policy'));
  });

  it('still sends every path, including the embed player, to the single page app', () => {
    expect(config.rewrites).toEqual([{ source: '/(.*)', destination: '/index.html' }]);
    for (const path of ['/', '/embed/x', '/projects/1']) expect(matches(config.rewrites[0].source, path)).toBe(true);
  });
});
