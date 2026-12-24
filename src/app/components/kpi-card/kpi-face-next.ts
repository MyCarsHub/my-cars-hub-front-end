import {
  BLACK_PILL,
  DELTA_INK,
  INTERACTIVE,
  KpiCardTone,
  KpiCardVariant,
  KpiDelta,
  KpiFace,
  KpiFaceState,
  PAINTED_PILL,
  PLAIN_CHIP,
  SELECTED_RING,
  STATE_INK,
} from './kpi-face';

/*
 * The NEW look of the KPI card (approved drawings, 22/12/2026): the card is painted whole, the
 * number is big and light with a small unit beside it, the label is a sentence, and the icon (or
 * the ring of the card's own data) sits in the corner. The order inside is the same in every card
 * and each part has a fixed height, so in a row the numbers share one baseline and the feet
 * another, with or without a variation line.
 *
 * Whole class strings: Tailwind finds a utility by scanning the source.
 */
interface Paint {
  readonly card: string;
  readonly number: string;
  readonly text: string;
  /** Circle behind the icon. */
  readonly circle: string;
  readonly pill: string;
  readonly track: string;
  readonly fill: string;
}

const WHITE_INK = {
  number: 'text-white',
  text: 'text-white',
  circle: 'bg-white/25 text-white',
  pill: PAINTED_PILL,
  track: 'bg-white/25',
  fill: 'bg-white',
} as const;

const BLACK_INK = {
  number: 'text-black',
  text: 'text-black',
  circle: 'bg-black/15 text-black',
  pill: BLACK_PILL,
  track: 'bg-black/10',
  fill: 'bg-black',
} as const;

const PLAIN_INK = {
  number: '',
  text: 'text-fg-muted',
  circle: 'bg-surface-strong text-fg',
  pill: '',
  track: 'bg-placeholder-fill',
  fill: 'bg-primary-500',
} as const;

/*
 * One green on every card, the one of the painted cards and of the green button: `emerald` and
 * `emerald-dark` differ only in today's look. The lighter step fails AA under small white text.
 */
const PAINTS: Record<KpiCardVariant, Paint> = {
  primary: { card: 'bg-primary-500 text-white', ...WHITE_INK },
  emerald: { card: 'bg-emerald-700 text-white', ...WHITE_INK },
  'emerald-dark': { card: 'bg-emerald-700 text-white', ...WHITE_INK },
  blue: { card: 'bg-brand-blue text-on-brand-blue', ...BLACK_INK },
  light: {
    card: 'bg-white text-black',
    ...BLACK_INK,
    circle: 'bg-emerald-600 text-white',
    fill: 'bg-emerald-700',
  },
  white: { card: 'bg-surface text-fg', ...PLAIN_INK },
  borderless: { card: 'bg-surface text-fg', ...PLAIN_INK },
  muted: { card: 'bg-canvas border border-dashed border-edge-strong text-fg', ...PLAIN_INK },
  warning: {
    card: 'bg-amber-50 dark:bg-amber-500/10 text-amber-900 dark:text-amber-100',
    number: 'text-fg',
    text: 'text-amber-800 dark:text-amber-200',
    circle: 'bg-amber-500/20 text-amber-800 dark:text-amber-200',
    pill: 'bg-amber-500/20 text-amber-800 dark:text-amber-200',
    track: 'bg-amber-500/20',
    fill: 'bg-amber-500',
  },
};

/** `tone` colours only the ring and the blocks. The number never takes a state colour. */
const DRAWING_TONES: Record<KpiCardTone, string> = {
  ...STATE_INK,
  default: 'text-fg',
  muted: 'text-fg-muted',
};

const DELTA_TEXT: Record<KpiDelta['tone'], string> = { ...DELTA_INK, neutral: 'text-fg-muted' };

/** The neutral chip is not a surface: it has its own token, visible on any card. */
const CHIPS: Record<KpiDelta['tone'], string> = {
  ...PLAIN_CHIP,
  neutral: 'bg-chip-neutral text-fg',
};

/** Colour of the ring and of the blocks: the card's own ink, green on the white card. */
export function drawingInk(variant: KpiCardVariant, tone: KpiCardTone): string {
  if (variant === 'light') return 'text-emerald-700';
  if (variant === 'warning') return PAINTS.warning.text;
  return PAINTS[variant].number || DRAWING_TONES[tone];
}

/** The blocks still to fill: the card's own faint track, one step stronger on the dark card. */
export function emptyBlock(variant: KpiCardVariant): string {
  const paint = PAINTS[variant];
  return paint.pill ? paint.track : 'bg-surface-strong';
}

/*
 * The padding follows the CARD (a percentage is of the grid cell), so a narrow card on a 360px
 * phone keeps room for the number and a wide one breathes: 16 up to `--spacing-card`.
 */
const REGULAR = {
  card: 'rounded-card p-[clamp(1rem,11%,var(--spacing-card))]',
  tall: ' min-h-39 lg:min-h-46',
  label:
    'grid grid-cols-[minmax(0,1fr)_auto] content-start gap-x-1.5 min-h-9 lg:min-h-11 text-sm/5 @min-[8rem]:text-base/5',
  icon:
    'empty:hidden @max-[6rem]:hidden col-start-2 row-start-1 row-span-2 -mt-1.5 -mr-1.5 grid size-9' +
    ' @min-[8rem]:size-11 @min-[8rem]:lg:size-12 place-items-center rounded-full [&_svg]:size-5 ',
  tag: 'col-start-1 justify-self-start rounded-full px-2 text-xs/4.5 font-semibold ',
  value: 'lg:mt-1 text-figure font-semibold tabular-nums',
  words: 'text-figure-sm font-semibold break-words min-h-10 lg:min-h-11.5',
  skeleton: 'my-1.5 h-7 w-3/4 rounded-lg animate-pulse lg:h-8.5 ',
  caption: 'text-xs/4.5 @min-[8rem]:text-sm/4.5',
} as const;

const COMPACT = {
  card: 'rounded-inner p-3.5',
  tall: '',
  label: 'flex items-center gap-2 text-xs/4 sm:text-sm/4.5',
  icon: 'contents',
  tag: 'shrink-0 rounded-full px-2 text-xs/4.5 font-semibold ',
  value: 'mt-1 text-figure-sm font-semibold tabular-nums',
  words: 'mt-1 text-lg/6 font-semibold break-words',
  skeleton: 'mt-2 mb-1 h-5 w-2/3 rounded-lg animate-pulse ',
  caption: 'text-xs/4 sm:text-sm/4.5',
} as const;

/** The classes of the new look for this card. */
export function nextFace(s: KpiFaceState): KpiFace {
  const paint = PAINTS[s.variant];
  const compact = s.size === 'compact';
  const size = compact ? COMPACT : REGULAR;
  const plain = paint.pill === '';
  const green = s.variant === 'emerald' || s.variant === 'light';
  return {
    card:
      `flex min-w-0 flex-col @container ${size.card} ${paint.card}` +
      (s.foot ? size.tall : '') +
      (s.entering ? ' enter-up lift' : '') +
      (s.interactive ? INTERACTIVE : '') +
      (s.selected ? ` ${SELECTED_RING[green ? 'emerald-dark' : s.variant]}` : ''),
    label: `${size.label} ${compact || !plain ? paint.text : 'text-fg'}`,
    labelText: 'min-w-0 break-words',
    icon: s.ring ? 'hidden' : size.icon + (compact ? '' : s.plainIcon ? 'bg-black text-white' : paint.circle),
    tag: size.tag + (paint.pill || 'bg-chip-neutral text-fg'),
    value:
      `${s.words ? size.words : size.value} ${paint.number || (s.tone === 'muted' ? 'text-fg-muted' : 'text-fg')}` +
      (compact && s.anchored && !s.valueTop ? ' mt-auto' : ''),
    skeleton: size.skeleton + paint.track,
    spacer: compact && !(s.anchored && s.valueTop) ? '' : 'min-h-1.5 lg:min-h-2 flex-1',
    deltaText: `${size.caption} break-words ${plain ? DELTA_TEXT[s.delta] : paint.text}`,
    deltaRow: `mb-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 ${size.caption} ${paint.text}`,
    chip:
      'shrink-0 rounded-full px-2 py-0.5 font-semibold tabular-nums ' +
      (paint.pill || CHIPS[s.delta]),
    detail: `${size.caption} break-words ${paint.text}`,
    bar: `mt-2 h-2 shrink-0 overflow-hidden rounded-full ${paint.track}`,
    barFill: `h-full rounded-full ${paint.fill}`,
  };
}
