import { CHOICE_FILL } from '../../core/selection-marker/selection-marker';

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
