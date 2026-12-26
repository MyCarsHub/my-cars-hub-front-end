import { CHOICE_FILL } from '../../core/selection-marker/selection-marker';

/**
 * Literal class strings per breakpoint (Tailwind only generates classes it can read in source).
 * `table` = the table wrapper, `cards` = the phone card list.
 */
export const LAYOUT: Record<'sm' | 'md' | 'lg', { table: string; cards: string }> = {
  sm: { table: 'hidden sm:block', cards: 'sm:hidden' },
  md: { table: 'hidden md:block', cards: 'md:hidden' },
  lg: { table: 'hidden lg:block', cards: 'lg:hidden' },
};

/**
 * No lines at all, outlines included (owner rule "sem linhas entre informações"): the record
 * stands out by FILL in light — the list area is the muted surface and each record the plain
 * surface (white), separated by the area showing through the space between them.
 *
 * Dark has TWO tones only (owner rule, 19/11/2026: page #000000, card #0E0E0E): the muted area
 * and the record both resolve to the card tone, so the list sits on the card and records are
 * apart by SPACE alone. Hover/press never paint a grey there: the row text brightens on hover
 * and a pressed card dims, the same opacity/text cues the rest of the app uses.
 */
export const AREA = 'bg-surface-muted rounded-2xl p-2';
const ROW_FILL = 'bg-surface';
export const CARD_PRESS = 'active:bg-surface-sunken dark:active:opacity-70';

/** Each table cell paints its slice of the row's box; the ends round the row. */
export const CELL_BOX =
  `${ROW_FILL} first:rounded-l-xl last:rounded-r-xl ` +
  'transition-colors duration-150 motion-reduce:transition-none';
export const CELL_HOVER = 'group-hover:bg-surface-sunken dark:group-hover:text-fg-strong';

export const CARD_BOX =
  `${ROW_FILL} rounded-xl p-4 min-w-0 transition-[background-color,opacity] duration-150 ` +
  'motion-reduce:transition-none';

/**
 * New look: no box per record. On the phone each one is text on the page, apart by space; the table
 * is one card. Hover brightens the text and a press dims the row, never a grey.
 */
export const NEXT_TABLE = 'rounded-3xl bg-surface pt-1 pb-3';
/**
 * Two columns once each has 20rem, never three. By the size of the tracks and not by a container
 * query: a query container around the kebab displaces its `fixed` menu in older Safari.
 */
export const NEXT_CARDS =
  'grid gap-x-8 gap-y-6 py-1 ' +
  'grid-cols-[repeat(auto-fill,minmax(min(100%,max(20rem,50%_-_1rem)),1fr))]';
export const NEXT_CARD =
  'flex items-start min-w-0 transition-opacity duration-tap motion-reduce:transition-none';

export const EXPORT =
  'inline-flex items-center min-h-[44px] sm:min-h-[36px] px-4 rounded-xl bg-surface-sunken text-fg-body text-sm font-semibold hover:bg-surface-strong dark:hover:bg-transparent dark:hover:text-fg-strong transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-50';
export const NEXT_EXPORT =
  `inline-flex items-center min-h-[44px] px-5 rounded-full ${CHOICE_FILL} text-fg text-sm ` +
  'font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-primary-400 disabled:opacity-50';
