/** How the finance adapters read a field of the server's answer. */

export type Raw = Record<string, unknown>;

export const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});

export const int = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Money. An amount the server did not send is `NaN`, never zero: every sum with it stays unknown
 * and `brl` writes a dash, so the screen cannot say "R$ 0,00" about something nobody told it.
 */
export const cents = (v: unknown): number =>
  v === null || v === undefined || v === '' ? Number.NaN : Number(v);

export const opt = (v: unknown): number | null =>
  v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);
