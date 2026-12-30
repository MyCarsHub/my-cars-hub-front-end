import type {
  AccessLevel,
  AccessOption,
  AccessSet,
} from '../../../../types/staff-access-options.types';
import { actWord, areaWord, byDrawing, isMoneyArea } from './access-look';

/** Pure rules of a permission set, all of them read from what the server says about each key. */

export interface AccessGroup {
  readonly title: string;
  readonly areas: readonly AccessOption[];
}

export interface AccessCount {
  readonly manage: number;
  readonly view: number;
  readonly none: number;
  readonly total: number;
}

export interface AccessChange {
  readonly key: string;
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly gains: boolean;
}

const LEVEL_WORD: Readonly<Record<AccessLevel, string>> = {
  NONE: 'Não vê',
  VIEW: 'Só vê',
  MANAGE: 'Pode mexer',
  ON: 'Ligado',
};

export const levelWord = (level: AccessLevel): string => LEVEL_WORD[level];

export const areasOf = (options: readonly AccessOption[]): AccessOption[] =>
  options.filter((o) => !o.action).sort(byDrawing);
export const actsOf = (options: readonly AccessOption[], area: string): AccessOption[] =>
  options.filter((o) => o.action && o.area === area);
/** The acts without an area: today only "Excluir registros". */
export const looseActs = (options: readonly AccessOption[]): AccessOption[] =>
  options.filter((o) => o.action && o.area === null);

export function groupsOf(options: readonly AccessOption[]): AccessGroup[] {
  const areas = areasOf(options);
  return [
    { title: 'Dinheiro', areas: areas.filter((o) => isMoneyArea(o.key)) },
    { title: 'Dia a dia', areas: areas.filter((o) => !isMoneyArea(o.key)) },
  ].filter((group) => group.areas.length > 0);
}

/** A key that is missing from the set is at the least it can be: never a permission by silence. */
export function levelOf(option: AccessOption, set: AccessSet): AccessLevel {
  const level = Object.hasOwn(set, option.key) ? set[option.key] : null;
  return level && option.levels.includes(level) ? level : option.levels[0];
}

const fill = (
  options: readonly AccessOption[],
  pick: (option: AccessOption) => AccessLevel,
): AccessSet => Object.fromEntries(options.map((o) => [o.key, pick(o)]));

/** The least of each key: "não vê" only where it is true. */
export const leastAccess = (options: readonly AccessOption[]): AccessSet =>
  fill(options, (o) => o.levels[0]);
/** The most of each key: what a manager has. */
export const fullAccess = (options: readonly AccessOption[]): AccessSet =>
  fill(options, (o) => o.levels[o.levels.length - 1]);
/** The set with every key the server knows, and none it does not. */
export const completeSet = (options: readonly AccessOption[], set: AccessSet): AccessSet =>
  fill(options, (o) => levelOf(o, set));

export const canChangeAny = (options: readonly AccessOption[], set: AccessSet): boolean =>
  areasOf(options).some((o) => levelOf(o, set) === 'MANAGE');

/** Can this act be turned on now? */
export function actIsOpen(
  options: readonly AccessOption[],
  set: AccessSet,
  act: AccessOption,
): boolean {
  if (act.area === null) return canChangeAny(options, set);
  const area = options.find((o) => o.key === act.area);
  return !!area && levelOf(area, set) === 'MANAGE';
}

export interface Moved {
  readonly set: AccessSet;
  /** The other areas that had to change with it, to be told to the person. */
  readonly moved: readonly AccessOption[];
}

/**
 * Puts one area at a level and settles the rest as the server asks: what the level needs to see goes
 * up to "só vê", what no longer sees what it needs comes down, and an act of an area that is not at
 * "pode mexer" goes off. An act that was off never turns on by itself.
 */
export function withLevel(
  options: readonly AccessOption[],
  before: AccessSet,
  key: string,
  level: AccessLevel,
): Moved {
  const set: Record<string, AccessLevel> = { ...completeSet(options, before), [key]: level };
  const byKey = new Map(options.map((o) => [o.key, o]));
  const hides = (area: string): boolean => (set[area] ?? 'NONE') === 'NONE';

  for (const needed of byKey.get(key)?.mustSee[level] ?? []) {
    const seen = byKey.get(needed)?.levels.find((l) => l !== 'NONE');
    if (hides(needed) && seen) set[needed] = seen;
  }
  for (const option of areasOf(options)) {
    let at = option.levels.indexOf(set[option.key]);
    while (at > 0 && (option.mustSee[option.levels[at]] ?? []).some(hides)) at -= 1;
    set[option.key] = option.levels[at];
  }
  for (const act of options.filter((o) => o.action)) {
    if (!actIsOpen(options, set, act)) set[act.key] = 'NONE';
  }
  return {
    set,
    moved: areasOf(options).filter((o) => o.key !== key && set[o.key] !== levelOf(o, before)),
  };
}

export function withAct(
  options: readonly AccessOption[],
  before: AccessSet,
  act: AccessOption,
  on: boolean,
): AccessSet {
  const set = completeSet(options, before);
  return { ...set, [act.key]: on && actIsOpen(options, set, act) ? 'ON' : 'NONE' };
}

export function countLevels(areas: readonly AccessOption[], set: AccessSet): AccessCount {
  const at = (level: AccessLevel): number => areas.filter((o) => levelOf(o, set) === level).length;
  return { manage: at('MANAGE'), view: at('VIEW'), none: at('NONE'), total: areas.length };
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function joinWords(words: readonly string[]): string {
  if (words.length < 2) return words.join('');
  return words.slice(0, -1).join(', ') + ' e ' + words[words.length - 1];
}

/** "Mexe em 3, só vê 1", under the title of a group. */
export function countLine({ manage, view, none, total }: AccessCount): string {
  if (manage === total) return 'Pode mexer em tudo';
  if (view === total) return 'Só vê';
  if (none === total) return 'Não vê nada';
  const parts = [
    manage ? `mexe em ${manage}` : '',
    view ? `só vê ${view}` : '',
    none ? `não vê ${none}` : '',
  ];
  return capital(parts.filter(Boolean).join(', '));
}

/** "Pode mexer, menos cancelar", under the name of an area. */
export function areaLine(
  options: readonly AccessOption[],
  set: AccessSet,
  area: AccessOption,
): string {
  const level = levelOf(area, set);
  if (level !== 'MANAGE') return levelWord(level);
  const off = actsOf(options, area.key).filter((act) => levelOf(act, set) !== 'ON');
  return levelWord(level) + (off.length > 0 ? ', menos ' + joinWords(off.map(actWord)) : '');
}

/** Up to five by name; from six on, the first three and how many more. */
const named = (words: readonly string[]): string =>
  joinWords(words.length > 5 ? [...words.slice(0, 3), `mais ${words.length - 3} áreas`] : words);

/**
 * "mexe em cobranças, gastos e multas e só vê o resto": how the invite tells the access. The invite
 * e-mail says the same words (`InviteArrival` in the back end): change both.
 */
export function accessSentence(options: readonly AccessOption[], set: AccessSet): string {
  const areas = areasOf(options);
  const words = (level: AccessLevel): string[] =>
    areas.filter((o) => levelOf(o, set) === level).map(areaWord);
  const [manage, view, none] = [words('MANAGE'), words('VIEW'), words('NONE')];
  if (manage.length === 0) {
    if (view.length === 0) return '';
    // Nothing to change: there is no "rest" to speak of.
    return none.length === 0 ? 'vê tudo e não mexe em nada' : 'só vê ' + named(view);
  }
  const sees =
    none.length === 0 ? 'o resto' : view.length > 3 ? `${view.length} áreas` : joinWords(view);
  return 'mexe em ' + named(manage) + (view.length > 0 ? ' e só vê ' + sees : '');
}

/** What is different, in the order of the screen. An act that only followed its area is not told. */
export function changesBetween(
  options: readonly AccessOption[],
  before: AccessSet,
  after: AccessSet,
): AccessChange[] {
  const rank = (option: AccessOption, set: AccessSet): number =>
    option.levels.indexOf(levelOf(option, set));
  const areas = areasOf(options)
    .filter((o) => levelOf(o, before) !== levelOf(o, after))
    .map((o) => ({
      key: o.key,
      name: o.name,
      from: levelWord(levelOf(o, before)).toLowerCase(),
      to: levelWord(levelOf(o, after)).toLowerCase(),
      gains: rank(o, after) > rank(o, before),
    }));
  const moved = new Set(areas.map((c) => c.key));
  const acts = options
    .filter((o) => o.action && levelOf(o, before) !== levelOf(o, after))
    .filter((o) => o.area === null || !moved.has(o.area) || levelOf(o, after) === 'ON')
    .map((o) => {
      const on = levelOf(o, after) === 'ON';
      return {
        key: o.key,
        name: o.name,
        from: on ? 'desligado' : 'ligado',
        to: on ? 'ligado' : 'desligado',
        gains: on,
      };
    });
  return [...areas, ...acts];
}
