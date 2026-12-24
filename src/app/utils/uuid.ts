const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An id typed in an address goes into the path of the API: only a real one may pass. */
export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}
