/**
 * The colours of a KPI strip. Nothing else exists: no new colour, no new radius.
 * `primary`/`emerald`/`emerald-dark` are PAINTED (solid, white text); `blue` (the official blue)
 * and `light` (white, green accent) are painted too, with BLACK text; `white` is the plain
 * surface (dark in the dark theme) and the default; `borderless` is the same surface with no
 * outline (owner rule: no lines between information); `muted` is the dashed "forecast" surface;
 * `warning` is the tinted amber surface.
 */
export type KpiCardVariant =
  | 'primary'
  | 'emerald'
  | 'emerald-dark'
  | 'blue'
  | 'light'
  | 'white'
  | 'borderless'
  | 'muted'
  | 'warning';

/** Colour of the number on the unpainted variants. Painted cards keep the ink of their colour. */
export type KpiCardTone = 'default' | 'success' | 'danger' | 'warning' | 'primary' | 'muted';

/** `regular` is the strip card; `compact` is the tighter one for calendars and summaries. */
export type KpiCardSize = 'regular' | 'compact';

export interface KpiDelta {
  readonly text: string;
  /** `good`/`bad` colour the text; `neutral` is the quiet caption colour. No dot, no icon. */
  readonly tone: 'good' | 'bad' | 'neutral';
  /** Prototype delta chip ("↗ 8%") drawn before `text` as a tinted pill; `text` is then the caption. */
  readonly chip?: string;
}

/** What the card knows about itself when it picks its classes. */
export interface KpiFaceState {
  readonly variant: KpiCardVariant;
  readonly size: KpiCardSize;
  readonly tone: KpiCardTone;
  readonly anchored: boolean;
  readonly valueTop: boolean;
  readonly wrapLabel: boolean;
  readonly entering: boolean;
  readonly interactive: boolean;
  readonly selected: boolean;
  readonly delta: KpiDelta['tone'];
  /** The card has, or is still loading, something under the number. */
  readonly foot: boolean;
  /** A ring took the place of the icon. */
  readonly ring: boolean;
  /** New look: the circle behind the icon in black on a white card, for a number that is not good news. */
  readonly plainIcon?: boolean;
  /** The value is plain words, not a number. */
  readonly words: boolean;
}

/** The classes of every part of the card: one set per look (`kpi-face-today`, `kpi-face-next`). */
export interface KpiFace {
  readonly card: string;
  readonly label: string;
  readonly labelText: string;
  readonly icon: string;
  readonly tag: string;
  readonly value: string;
  readonly skeleton: string;
  /** Pushes what comes after it to the foot of the card; '' = no spacer. */
  readonly spacer: string;
  readonly deltaText: string;
  readonly deltaRow: string;
  readonly chip: string;
  readonly detail: string;
  readonly bar: string;
  readonly barFill: string;
}

/** Text colour over each card: white on orange and green, black on blue and white. */
export type KpiInk = 'white' | 'black' | 'amber' | 'plain';

const INKS: Record<KpiCardVariant, KpiInk> = {
  primary: 'white',
  emerald: 'white',
  'emerald-dark': 'white',
  blue: 'black',
  light: 'black',
  white: 'plain',
  borderless: 'plain',
  muted: 'plain',
  warning: 'amber',
};

export const inkOf = (variant: KpiCardVariant): KpiInk => INKS[variant];

/** Pill over a painted card: DARK ink under it, so white passes 5,5:1 on the three colours. */
export const PAINTED_PILL = 'bg-black/20 text-white';
export const BLACK_PILL = 'bg-black/10 text-black';

/** State colours of the number, the same in both looks; each look adds its own neutrals. */
export const STATE_INK = {
  success: 'text-emerald-700 dark:text-emerald-300',
  danger: 'text-rose-700 dark:text-rose-300',
  warning: 'text-amber-700 dark:text-amber-300',
  primary: 'text-primary-700 dark:text-primary-400',
} as const satisfies Partial<Record<KpiCardTone, string>>;

/** Variation line on an unpainted card: the state colours again, so good is one green. */
export const DELTA_INK = {
  good: STATE_INK.success,
  bad: STATE_INK.danger,
} as const satisfies Partial<Record<KpiDelta['tone'], string>>;

/** Chip of the variation on an unpainted card. */
export const PLAIN_CHIP: Record<KpiDelta['tone'], string> = {
  good: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
  bad: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
  neutral: 'bg-surface-muted text-fg-muted',
};

/** Press feedback shared by every clickable card: 44px target, iOS-like squeeze, visible focus. */
export const INTERACTIVE =
  ' min-h-[44px] cursor-pointer select-none transition-transform duration-150 active:scale-[0.98]' +
  ' motion-reduce:transition-none motion-reduce:active:scale-100 outline-none' +
  ' focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2';

/** Ring of the selected (filtering) card: the card's own colour, 2px, off the card by 2px. */
export const SELECTED_RING: Record<KpiCardVariant, string> = {
  primary: 'ring-2 ring-primary-500 ring-offset-2 ring-offset-canvas',
  emerald: 'ring-2 ring-emerald-600 ring-offset-2 ring-offset-canvas',
  'emerald-dark': 'ring-2 ring-emerald-700 ring-offset-2 ring-offset-canvas',
  blue: 'ring-2 ring-brand-blue ring-offset-2 ring-offset-canvas',
  light: 'ring-2 ring-emerald-600 ring-offset-2 ring-offset-canvas',
  white: 'ring-2 ring-fg-subtle ring-offset-2 ring-offset-canvas',
  borderless: 'ring-2 ring-fg-subtle ring-offset-2 ring-offset-canvas',
  muted: 'ring-2 ring-fg-subtle ring-offset-2 ring-offset-canvas',
  warning: 'ring-2 ring-amber-500 ring-offset-2 ring-offset-canvas',
};
