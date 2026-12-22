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

/** The number split so the unit can be small beside it: "R$ " + "3.292" + ",00". */
export interface KpiFigure {
  readonly lead: string;
  readonly main: string;
  readonly tail: string;
  /** Plain words ("Motorista"), not a number: they may wrap, and never reach the number's size. */
  readonly words: boolean;
}

const MONEY = /^(.*?R\$\s?)([\d.]+)(,\d{2}(?!\d).*)?$/;
const MONEY_SHORT = /^(.*?R\$\s?)(.+)$/;
/** "12 dias", "5 de 12": the count is the number, the words are its unit. */
const COUNT = /^([≈~\s-]*[\d.,]+)(\s.+)$/;

/** Pure: which part of `text` is the number and which is only its unit. The text never changes. */
export function splitFigure(text: string): KpiFigure {
  const money = MONEY.exec(text) ?? MONEY_SHORT.exec(text);
  if (money) return { lead: money[1], main: money[2], tail: money[3] ?? '', words: false };
  const count = COUNT.exec(text);
  if (count) return { lead: '', main: count[1], tail: count[2], words: false };
  return { lead: '', main: text, tail: '', words: text.trim().length > 2 && !/\d/.test(text) };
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

/** `--tracking-figure` of the new look, and the two numbers inside `--text-unit` (`styles.css`). */
const TRACKING = 0.035;
const UNIT_RATIO = 0.43;
const UNIT_FLOOR_REM = 0.9375;
/** Rounding and hinting slack: the number stops a hair before the edge. */
const FILL = 97;

/**
 * New look: CSS size of the number so that number + unit fill the card and no more, capped at
 * `cap`. The unit (`text-unit`) is 43% of the number but never under 15px, so there are three
 * regimes (unit at 43%, unit at its floor, unit as big as the number) and the size is the largest
 * one that still fits. In `cqi`, so the browser solves it for each card without measuring.
 */
export function figureSize(figure: KpiFigure, cap: string): string {
  const tight = (s: string): number => Math.max(0.3, advance(s) - TRACKING * Array.from(s).length);
  if (figure.words) {
    const longest = figure.main.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '');
    return `min(${cap}, ${cqi(FILL / tight(longest))})`;
  }
  const main = tight(figure.main);
  const unit = advance(figure.lead + figure.tail);
  if (unit === 0) return `min(${cap}, ${cqi(FILL / main)})`;
  const floored = `${cqi(FILL / main)} - ${((UNIT_FLOOR_REM * unit) / main).toFixed(3)}rem`;
  return `min(${cap}, ${cqi(FILL / (main + UNIT_RATIO * unit))}, max(${floored}, ${cqi(FILL / (main + unit))}))`;
}

const cqi = (n: number): string => `${n.toFixed(2)}cqi`;
