import type { FilterChipOption } from '../filter-chip-group/filter-chip-group';

/**
 * The tabs of a list with how many records each has. The totals are of the whole company, so they
 * are only shown while no OTHER filter is on (`shown`): beside a filtered list they would lie.
 */
export function tabsWithCounts<T>(
  options: readonly { readonly value: T; readonly label: string }[],
  count: (value: T) => number | null,
  shown: boolean,
): FilterChipOption<T>[] {
  return options.map(({ value, label }) => ({ value, label, count: shown ? count(value) : null }));
}
