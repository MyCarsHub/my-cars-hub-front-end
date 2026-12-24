const DAY_MS = 86_400_000;
const NEAR_DAYS = 180;

/** Whole days from `today` to `iso` (both `yyyy-MM-dd…`): negative = already gone. */
export function daysUntil(iso: string, today: string): number {
  return Math.round(
    (Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS,
  );
}

/**
 * The day in a list row: "26/12", and "26/12/2024" when it is far enough from today for the year
 * to be a doubt. No date = a dash.
 */
export function nearDay(iso: string | null | undefined, today: string): string {
  if (!iso || iso.length < 10) return '—';
  const [year, month, day] = iso.slice(0, 10).split('-');
  const short = `${day}/${month}`;
  return Math.abs(daysUntil(iso, today)) <= NEAR_DAYS ? short : `${short}/${year}`;
}

/** "2026-12-22" becomes "22/12/2026", without a `Date`: the zone never changes the day. */
export function fullDay(iso: string | null | undefined): string {
  return iso && iso.length >= 10 ? iso.slice(0, 10).split('-').reverse().join('/') : '—';
}
