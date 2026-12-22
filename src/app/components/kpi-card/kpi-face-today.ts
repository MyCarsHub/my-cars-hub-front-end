import {
  BLACK_PILL,
  INTERACTIVE,
  KpiCardSize,
  KpiCardTone,
  KpiCardVariant,
  KpiDelta,
  KpiFace,
  KpiFaceState,
  PAINTED_PILL,
  PLAIN_CHIP,
  SELECTED_RING,
  inkOf,
} from './kpi-face';

/*
 * TODAY's look of the KPI card, moved here from `kpi-card.ts` with every class unchanged. It goes
 * away in one piece when the new look (`kpi-face-next.ts`) is on for everyone.
 *
 * Whole class strings, spelled out: Tailwind finds a utility by scanning the source for it,
 * so a name assembled at runtime would silently never be generated.
 */
const CAPTION = 'text-[11px] sm:text-xs'; // gate-ok: fe-loose-font-size moved from kpi-card.ts, today's look must not move a pixel
const QUIET = 'text-gray-500 dark:text-fg-subtle'; // gate-ok: fe-banned-palette moved from kpi-card.ts, today's look
const TRACK = 'bg-gray-100 dark:bg-placeholder-fill'; // gate-ok: fe-banned-palette moved from kpi-card.ts, today's look
const OUTLINE = 'border-gray-200 dark:border-edge'; // gate-ok: fe-banned-palette moved from kpi-card.ts, today's look

interface Look {
  /** Card surface and radius. Padding comes from the size. */
  card: string;
  label: string;
  value: string;
  detail: string;
  skeleton: string;
  bar: string;
  barFill: string;
}

/*
 * Texto pequeno no cartão pintado: branco a 90%, não 70%. No verde-escuro (emerald-700) dá
 * 4,76:1 (AA); a 70% dava 3,52:1. No laranja e no emerald-600 nem o branco puro chega a 4,5:1
 * (3,8:1): é o limite da cor da marca, e 90% só melhora o que havia.
 */
const PAINTED: Omit<Look, 'card'> = {
  label: `${CAPTION} text-white/90 uppercase tracking-wide truncate`,
  value: 'font-semibold text-white mt-1 tabular-nums break-words',
  detail: `${CAPTION} text-white/90 mt-1 break-words`,
  skeleton: 'h-8 mt-2 w-16 rounded bg-white/20 animate-pulse',
  bar: 'mt-2 h-1.5 bg-white/20 rounded-full overflow-hidden',
  barFill: 'h-full rounded-full bg-white',
};

/** Blue and white cards: the same card, in black ink. */
const BLACK: Omit<Look, 'card'> = {
  label: `${CAPTION} text-black uppercase tracking-wide truncate`,
  value: 'font-semibold text-black mt-1 tabular-nums break-words',
  detail: `${CAPTION} text-black mt-1 break-words`,
  skeleton: 'h-8 mt-2 w-16 rounded bg-black/10 animate-pulse',
  bar: 'mt-2 h-1.5 bg-black/10 rounded-full overflow-hidden',
  barFill: 'h-full rounded-full bg-black',
};

const PLAIN: Omit<Look, 'card'> = {
  label: `${CAPTION} ${QUIET} uppercase tracking-wide truncate`,
  value: 'font-semibold mt-1 tabular-nums break-words',
  detail: `${CAPTION} ${QUIET} mt-1 break-words`,
  skeleton: `h-8 mt-2 w-16 rounded ${TRACK} animate-pulse`,
  bar: `mt-2 h-1.5 ${TRACK} rounded-full overflow-hidden`,
  barFill: 'h-full rounded-full bg-primary-500',
};

const LOOKS: Record<KpiCardVariant, Look> = {
  primary: { card: 'block min-w-0 rounded-2xl bg-primary-500 text-white', ...PAINTED },
  emerald: { card: 'block min-w-0 rounded-2xl bg-emerald-600 text-white', ...PAINTED },
  'emerald-dark': { card: 'block min-w-0 rounded-2xl bg-emerald-700 text-white', ...PAINTED },
  blue: { card: 'block min-w-0 rounded-2xl bg-brand-blue text-on-brand-blue', ...BLACK },
  light: { card: 'block min-w-0 rounded-2xl bg-white text-black', ...BLACK, barFill: 'h-full rounded-full bg-emerald-600' },
  white: { card: `block min-w-0 rounded-2xl bg-surface border ${OUTLINE}`, ...PLAIN },
  // lg:p-6: lines up with the page's own sections (p-4 lg:p-6) beside it.
  borderless: { card: 'block min-w-0 rounded-2xl bg-surface lg:p-6', ...PLAIN },
  muted: { card: `block min-w-0 rounded-2xl bg-canvas border border-dashed ${OUTLINE}`, ...PLAIN },
  warning: {
    card: 'block min-w-0 rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10',
    label: `${CAPTION} text-amber-800 dark:text-amber-200 uppercase tracking-wide truncate`,
    value: 'font-semibold mt-1 tabular-nums break-words text-amber-900 dark:text-amber-100',
    detail: `${CAPTION} text-amber-800 dark:text-amber-200 mt-1 break-words`,
    skeleton: 'h-8 mt-2 w-16 rounded bg-amber-200/60 dark:bg-amber-500/20 animate-pulse',
    bar: 'mt-2 h-1.5 bg-amber-200/60 dark:bg-amber-500/20 rounded-full overflow-hidden',
    barFill: 'h-full rounded-full bg-amber-500',
  },
};

const TONES: Record<KpiCardTone, string> = {
  default: 'text-gray-900 dark:text-fg', // gate-ok: fe-banned-palette moved from kpi-card.ts, today's look
  success: 'text-emerald-700 dark:text-emerald-300',
  danger: 'text-rose-700 dark:text-rose-300',
  warning: 'text-amber-700 dark:text-amber-300',
  primary: 'text-primary-700 dark:text-primary-400',
  muted: 'text-gray-600 dark:text-fg-muted', // gate-ok: fe-banned-palette moved from kpi-card.ts, today's look
};

const DELTA_PLAIN: Record<KpiDelta['tone'], string> = {
  good: 'text-emerald-700 dark:text-emerald-300',
  bad: 'text-rose-700 dark:text-rose-300',
  neutral: QUIET,
};

/*
 * The number FITS its card, never cut: its size is the card width divided by the text length
 * (`--kpi-fit`, in `cqi` of the card, which is a size container), capped at the old sizes
 * (20/24px regular, 16/18px compact) and floored at a size that stays readable. Short numbers
 * keep the old size; "R$ 120.400,00" shrinks until it fits on one line. Below the floor it may
 * wrap (`break-words`), never overflow and never hide under an ellipsis.
 * `--kpi-fit-sm` is the same for the text shown below `md` (`formatCompact`, when there is one).
 */
const SIZES: Record<KpiCardSize, { pad: string; value: string }> = {
  regular: {
    pad: 'p-4',
    value:
      'leading-[1.35] text-[length:clamp(14px,var(--kpi-fit-sm),20px)]' +
      ' sm:text-[length:clamp(14px,var(--kpi-fit-sm),24px)] md:text-[length:clamp(14px,var(--kpi-fit),24px)]',
  },
  compact: {
    pad: 'p-3',
    value:
      'leading-[1.35] text-[length:clamp(13px,var(--kpi-fit-sm),16px)]' +
      ' sm:text-[length:clamp(13px,var(--kpi-fit-sm),18px)] md:text-[length:clamp(13px,var(--kpi-fit),18px)]',
  },
};

/** The classes of today's look for this card. */
export function todayFace(s: KpiFaceState): KpiFace {
  const look = LOOKS[s.variant];
  const ink = inkOf(s.variant);
  const caption = ink === 'white' ? 'text-white/90' : ink === 'black' ? 'text-black' : '';
  return {
    card:
      `${look.card} @container ${SIZES[s.size].pad}` +
      (s.anchored ? ' flex! flex-col min-h-[112px]' : '') +
      (s.entering ? ' enter-up lift' : '') +
      (s.interactive ? INTERACTIVE : '') +
      (s.selected ? ` ${SELECTED_RING[s.variant]}` : ''),
    // Cartão ancorado (com ícone): rótulo em caixa normal, que cabe inteiro em 375px.
    label:
      (s.wrapLabel ? look.label.replace(' truncate', ' break-words') : look.label) +
      ' flex items-center gap-1.5' +
      (s.anchored ? ' normal-case! tracking-normal! text-xs! sm:text-xs!' : ''),
    labelText: s.wrapLabel ? 'min-w-0' : 'truncate',
    icon: 'contents',
    tag:
      'shrink-0 ml-0.5 rounded-full px-1.5 text-[11px] leading-4 font-semibold normal-case tracking-normal ' + // gate-ok: fe-loose-font-size moved from kpi-card.ts, today's look
      (ink === 'white' ? PAINTED_PILL : ink === 'black' ? BLACK_PILL : 'bg-surface-strong text-fg'),
    value:
      `${look.value} ${SIZES[s.size].value}` +
      (ink === 'plain' ? ` ${TONES[s.tone]}` : '') +
      (s.anchored && !s.valueTop ? ' mt-auto' : ''),
    skeleton: look.skeleton,
    spacer: s.anchored && s.valueTop ? 'flex-1' : '',
    deltaText: `${CAPTION} mt-1 break-words ${caption || DELTA_PLAIN[s.delta]}`,
    deltaRow: `mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 ${CAPTION} ${caption || QUIET}`,
    chip:
      'shrink-0 rounded-full px-2 py-0.5 font-semibold tabular-nums ' +
      (ink === 'white' ? PAINTED_PILL : ink === 'black' ? BLACK_PILL : PLAIN_CHIP[s.delta]),
    detail: look.detail,
    bar: look.bar,
    barFill: look.barFill,
  };
}
