import type { IconName } from '../../../../components/core/icon/icon-set';

/**
 * How each key LOOKS on the permissions screen: icon, group and the short word of a sentence. It
 * decides nothing. What exists, its name and its levels come from the server, and a key that is not
 * here is still shown, in "Dia a dia", under the name the server gives it.
 */
interface AreaLook {
  readonly icon: IconName;
  readonly word: string;
  readonly money?: true;
}

const AREAS: Readonly<Record<string, AreaLook>> = {
  CHARGES: { icon: 'money', word: 'cobranças', money: true },
  EXPENSES: { icon: 'receipt', word: 'gastos', money: true },
  PAYOUTS: { icon: 'bank', word: 'repasses', money: true },
  REPORTS: { icon: 'bar-chart', word: 'relatórios', money: true },
  VEHICLES: { icon: 'car', word: 'carros' },
  DRIVERS: { icon: 'driver', word: 'motoristas' },
  RENTALS: { icon: 'key', word: 'aluguéis' },
  FINES: { icon: 'fine', word: 'multas' },
  MAINTENANCE: { icon: 'wrench', word: 'manutenções' },
  INSPECTIONS: { icon: 'camera', word: 'vistorias' },
  NOTES: { icon: 'note', word: 'anotações' },
};

/** The order of the drawing. A key that is not here goes last. */
const ORDER = Object.keys(AREAS);

/** "Pode mexer, menos cancelar". */
const ACTS: Readonly<Record<string, string>> = {
  CHARGE_DISCOUNT_CANCEL: 'desconto e cancelamento',
  CHARGE_RETRY: 'cobrar de novo',
  FINE_PAID_LOOKUP: 'consulta paga',
  RENTAL_CANCEL: 'cancelar',
  VEHICLE_SELL: 'vender',
};

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const own = <T>(map: Readonly<Record<string, T>>, key: string): T | null =>
  Object.hasOwn(map, key) ? map[key] : null;

export const areaIcon = (key: string): IconName => own(AREAS, key)?.icon ?? 'shield';
export const isMoneyArea = (key: string): boolean => own(AREAS, key)?.money === true;
export const areaWord = (option: { key: string; name: string }): string =>
  own(AREAS, option.key)?.word ?? lowerFirst(option.name);
export const actWord = (option: { key: string; name: string }): string =>
  own(ACTS, option.key) ?? lowerFirst(option.name);
export const byDrawing = (a: { key: string }, b: { key: string }): number =>
  place(a.key) - place(b.key);

function place(key: string): number {
  const at = ORDER.indexOf(key);
  return at < 0 ? ORDER.length : at;
}

interface StartLook {
  readonly icon: IconName;
  readonly line: string | null;
  readonly ask: string | null;
}

const STARTS: Readonly<Record<string, StartLook>> = {
  Financeiro: { icon: 'money', line: 'Cuida do dinheiro', ask: 'Quem cuida do financeiro?' },
  Administrativo: {
    icon: 'edit',
    line: 'Cadastra e só vê o dinheiro',
    ask: 'Quem faz os cadastros?',
  },
};

/** The words of a starting point. A new one of the server shows what its set says instead. */
export const startLook = (name: string): StartLook =>
  own(STARTS, name) ?? { icon: 'users', line: null, ask: 'Quem vai entrar?' };

/** An area that registers a value which another area owns afterwards. */
const LIMITS: Readonly<Record<string, readonly [owner: string, text: string]>> = {
  RENTALS: ['CHARGES', 'O aluguel sai no preço do plano. Para mudar o preço, libere Cobranças.'],
  FINES: ['EXPENSES', 'O valor só entra no cadastro. Para mudar depois, libere Gastos.'],
  MAINTENANCE: ['EXPENSES', 'O valor só entra no cadastro. Para mudar depois, libere Gastos.'],
  INSPECTIONS: ['EXPENSES', 'O valor só entra no cadastro. Para mudar depois, libere Gastos.'],
};

/** What "pode mexer" does not reach while the area of the money is not at "pode mexer" too. */
export function limitOf(key: string, set: Readonly<Record<string, string>>): string {
  const limit = own(LIMITS, key);
  return limit && set[key] === 'MANAGE' && set[limit[0]] !== 'MANAGE' ? limit[1] : '';
}

/** The block of the popup that carries the numbers: white on the dark sheet, grey on the white one. */
export const PAPER = 'rounded-3xl bg-canvas text-fg dark:bg-white dark:text-black';
export const PAPER_SOFT = 'text-fg-muted dark:text-neutral-600';
export const BLOCK = 'rounded-3xl bg-canvas dark:bg-fg/[0.07]';
/** A button that waits and says what is missing: grey, and still easy to read. */
export const WAITING = 'opacity-100! text-fg-muted!';
/** The heading of the right column on a computer, at the height of the X. */
export const CAPTION = '-mt-1.5 flex h-11 w-59.5 shrink-0 items-center text-sm text-fg-muted';
/** On a computer the button closes its column, and stays in sight while a long list scrolls. */
export const COLUMN_END = 'sticky bottom-5 mt-auto bg-surface pt-3';
export const FOCUS =
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-inset';
