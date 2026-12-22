/*
 * How big the number of a KPI card is. Two rules, one per look, and both answer the same owner
 * request: the number FITS its card, never cut and never under an ellipsis.
 */

/** Average advance of one value character, in em (DM Sans semibold, tabular digits), with slack. */
const EM_PER_CHAR = 0.62;

/** Today's look: font size, in `cqi` of the card, at which `text` fills the card's content width. */
export function fitSize(text: string): string {
  const chars = Math.max(1, Array.from(text).length);
  return `${(100 / (chars * EM_PER_CHAR)).toFixed(2)}cqi`;
}

/**
 * The number split so the unit can be small beside it: "-" + "R$ " + "3.292" + ",00 " + "cobrado".
 * Joined in this order the parts are the text itself, spaces included.
 */
export interface KpiFigure {
  /** Minus of an amount, before "R$" as pt-BR writes it: part of the number, never of the unit. */
  readonly sign: string;
  readonly lead: string;
  readonly main: string;
  readonly tail: string;
  /** Words after the number ("cobrado", "de 12"): small, and they wrap apart from it. */
  readonly note: string;
  /** Plain words ("Motorista"), not a number: they may wrap, and never reach the number's size. */
  readonly words: boolean;
}

const MONEY = /^([≈~\s]*[-−])?(.*?R\$\s?)(\S+?)((?:,\d{2})?(?:\s+|(?=\/)|$))(.*)$/;
/** "12 dias", "5 de 12": the count is the number, the words are its unit. */
const COUNT = /^([≈~\s−-]*[\d.,]+%?)(\s+)(\S.*)$/;
/** "HB20 Comfort 2022": a name with digits in it. "1,5k" and "3h 20min" start with the number. */
const NAMED = /^\p{L}\S*\s/u;

/** Pure: which part of `text` is the number and which is only its unit. The text never changes. */
export function splitFigure(text: string): KpiFigure {
  const money = MONEY.exec(text);
  if (money) {
    const [, sign = '', lead, main, tail, note] = money;
    return { sign, lead, main, tail, note, words: false };
  }
  const count = COUNT.exec(text);
  if (count) {
    return { sign: '', lead: '', main: count[1], tail: count[2], note: count[3], words: false };
  }
  const plain = text.trim();
  const words = plain.length > 2 && (!/\d/.test(plain) || NAMED.test(plain));
  return { sign: '', lead: '', main: text, tail: '', note: '', words };
}

/** Widest of the fonts the app falls back to (San Francisco, Inter), regular width, in em. */
function advance(text: string): number {
  let em = 0;
  for (const c of text) {
    if (/\d/.test(c)) em += 0.63;
    else if (c === '.' || c === ',') em += 0.3;
    else if (/\s/.test(c)) em += 0.28;
    else if (c === '%') em += 0.9;
    else em += 0.62;
  }
  return em;
}

/**
 * The new look's `--tracking-figure` and the two numbers inside `--text-unit`. The arithmetic
 * needs them as numbers, which CSS cannot hand over; `ui-next-css.spec.ts` fails if either side
 * moves alone.
 */
export const TRACKING_EM = 0.035;
export const UNIT_RATIO = 0.43;
export const UNIT_FLOOR_REM = 0.9375;
/** Rounding and hinting slack: the number stops a hair before the edge. */
const FILL = 97;

/** An amount stays at this size on the phone by moving "R$" to the line above. */
const NUMBER_FLOOR = 'var(--text-xl)';
/** The smallest size of today's look: nothing in the card goes under it. */
const SMALLEST = 'var(--text-sm)';

const cqi = (n: number): string => `${n.toFixed(2)}cqi`;

const tight = (text: string): number =>
  Math.max(0.3, advance(text) - TRACKING_EM * Array.from(text).length);

/**
 * Size at which `number` plus `unit` (widths in em) fill the card on one line. The unit is
 * `text-unit`: a share of the number, with a floor, and never bigger than it. So there are three
 * regimes and the size is the largest one that still fits. In `cqi`, so the browser solves it for
 * each card without measuring.
 */
function oneLine(number: number, unit: number): string {
  if (unit === 0) return cqi(FILL / number);
  const floored = `${cqi(FILL / number)} - ${((UNIT_FLOOR_REM * unit) / number).toFixed(3)}rem`;
  return `min(${cqi(FILL / (number + UNIT_RATIO * unit))}, max(${floored}, ${cqi(FILL / (number + unit))}))`;
}

/**
 * New look: CSS size of the number, capped at `cap`. The words after it do not count: they wrap.
 * When the whole amount on one line would take the number under its floor, the number stays at the
 * floor and "R$" goes to the line above it (`KpiFigureText` wraps there). Only an amount too long
 * even without "R$" gets smaller than that, because a number is never broken in two.
 */
export function figureSize(figure: KpiFigure, cap: string): string {
  if (figure.words) {
    const longest = figure.main.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '');
    return `min(${cap}, max(${SMALLEST},${cqi(FILL / tight(longest))}))`;
  }
  const main = tight(figure.main);
  const tail = advance(figure.tail);
  const sign = figure.sign ? tight(figure.sign) : 0;
  const whole = oneLine(main + sign, tail + advance(figure.lead));
  if (!figure.lead) return `min(${cap}, max(${SMALLEST}, ${whole}))`;
  return `min(${cap}, max(${SMALLEST}, ${whole}, min(${NUMBER_FLOOR}, ${oneLine(main, tail)})))`;
}
