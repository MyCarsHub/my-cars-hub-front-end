/** A link that came from outside opens in the browser: only https, never http, `javascript:` and co. */
export function httpsLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}
