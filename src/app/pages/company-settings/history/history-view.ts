import type { IconName } from '../../../components/core/icon/icon-set';
import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import type { ListKpis } from '../../../components/lists/list-kpis/list-kpis';
import { partsOf } from '../../../components/lists/list-kpis/list-kpis';
import type {
  HistoryChange,
  HistoryEntry,
  HistoryRecord,
  HistoryRecordType,
  HistorySummary,
  HistoryType,
  HistoryWho,
} from '../../../types/company-history.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPersonName } from '../../../utils/display-format';
import { monthName } from '../../../utils/expenses-view';
import { MEMBERS_ROUTE } from '../../../utils/owner-access-view';
import { formatFullDate, formatTime, parseServerTime } from '../../../utils/server-time';

/** The history of the company, a tab of Membros. */
export const HISTORY_ROUTE = `${MEMBERS_ROUTE}/atividade`;

/** One act, ready for the list, the table and the sheet. */
export interface HistoryRowView {
  readonly key: string;
  readonly entry: HistoryEntry;
  /** "Hoje, 22 de dezembro". */
  readonly day: string;
  /** "10h14". */
  readonly time: string;
  readonly name: string;
  /** "Ana Paula deu baixa". What the system did by itself is only the act. */
  readonly title: string;
  readonly access: string | null;
  /** "Financeiro, às 10h14". */
  readonly line: string;
  readonly label: string | null;
  readonly change: ChangeView | null;
  readonly chip: { readonly label: string; readonly tone: StatusChipTone };
  readonly icon: IconName;
  /** Money is told apart from far: a white disc. */
  readonly money: boolean;
}

/** One change in words. With both values it is "De X para Y"; without, `words` says it all. */
export interface ChangeView {
  readonly label: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly words: string;
  /** The other changes of the same act: "e mais 2". */
  readonly more: string;
}

const CHIP: Record<HistoryType, HistoryRowView['chip']> = {
  MONEY: { label: 'Dinheiro', tone: 'green' },
  RECORD: { label: 'Cadastro', tone: 'neutral' },
  DELETION: { label: 'Exclusão', tone: 'red' },
};

const RECORD_ICON: Record<HistoryRecordType, IconName> = {
  RENTAL: 'key',
  CHARGE: 'money',
  DRIVER: 'user',
  VEHICLE: 'car',
  FINE: 'fine',
  MAINTENANCE: 'wrench',
  INCIDENT: 'collision',
  INSPECTION: 'camera',
  INSURANCE: 'shield',
  FINANCING: 'bank',
  EXPENSE: 'receipt',
  NOTE: 'note',
  OWNER: 'owner',
  MEMBER: 'users',
  INVITE: 'mail',
};

const RECORD_PAGE: Record<HistoryRecordType, { readonly path: string; readonly words: string }> = {
  RENTAL: { path: '/alugueis', words: 'Abrir o aluguel' },
  CHARGE: { path: '/alugueis', words: 'Abrir a cobrança' },
  DRIVER: { path: '/motoristas', words: 'Abrir o motorista' },
  VEHICLE: { path: '/veiculos', words: 'Abrir o carro' },
  FINE: { path: '/multas', words: 'Abrir a multa' },
  MAINTENANCE: { path: '/manutencoes', words: 'Abrir a manutenção' },
  INCIDENT: { path: '/sinistros', words: 'Abrir o sinistro' },
  INSPECTION: { path: '/vistorias', words: 'Abrir a vistoria' },
  INSURANCE: { path: '/seguros', words: 'Abrir o seguro' },
  FINANCING: { path: '/financiamentos', words: 'Abrir o financiamento' },
  EXPENSE: { path: '/gastos', words: 'Abrir o gasto' },
  OWNER: { path: '/proprietarios', words: 'Abrir o proprietário' },
  NOTE: { path: '/anotacoes', words: 'Abrir as anotações' },
  MEMBER: { path: MEMBERS_ROUTE, words: 'Abrir Membros' },
  INVITE: { path: MEMBERS_ROUTE, words: 'Abrir Membros' },
};
/** These have no page of their own: the act opens the list they are in. */
const LISTED: readonly HistoryRecordType[] = ['NOTE', 'MEMBER', 'INVITE'];

/** Where the record opens. `null` when there is none, or it no longer exists. */
export function recordLink(
  record: HistoryRecord | null,
): { readonly link: readonly string[]; readonly words: string } | null {
  const page = record && RECORD_PAGE[record.type];
  if (!record || !page || !record.id) return null;
  if (LISTED.includes(record.type)) return { link: [page.path], words: page.words };
  const id = record.type === 'CHARGE' ? record.rentalId : record.id;
  return id ? { link: [page.path, id], words: page.words } : null;
}

/** The act first (a discount, an undo, a paper), then what it was done to. */
export function entryIcon({ type, action, record }: HistoryEntry): IconName {
  if (type === 'DELETION') return 'trash';
  if (/^desfez/i.test(action)) return 'undo';
  if (/desconto/i.test(action)) return 'tag';
  if (type === 'MONEY') return 'money';
  if (/^(enviou|anexou)/i.test(action) && record?.type !== 'INVITE') return 'file';
  return record ? (RECORD_ICON[record.type] ?? 'edit') : 'building';
}

/** Support and the system come with their name ready: only a person's name is written our way. */
export const whoName = (who: HistoryWho): string =>
  who.kind === 'PERSON' ? formatPersonName(who.name) : who.name;

const LINK_WORDS = /^(da|de|do|das|dos|e)$/i;

/** "Ana Paula Exemplo" is "Ana Paula" in the list; the whole name is in the sheet. */
function shortName(who: HistoryWho): string {
  const name = whoName(who);
  if (who.kind !== 'PERSON') return name;
  const words = name.split(' ');
  return words.slice(0, LINK_WORDS.test(words[1] ?? '') ? 3 : 2).join(' ');
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

export function changeView(change: HistoryChange, others = 0): ChangeView {
  const { label, from, to, hidden } = change;
  const more = others > 0 ? ` e mais ${others}` : '';
  let words = `${label}: alterado`;
  if (!hidden && from !== null && to !== null) words = `De ${from} para ${to}`;
  else if (!hidden && to !== null) words = `${label}: ${to}`;
  else if (!hidden && from !== null) words = `${label}: era ${from}`;
  const both = !hidden && from !== null && to !== null;
  return { label, from: both ? from : null, to: both ? to : null, words, more };
}

/** "22 de dezembro", with the year only when it is another one. */
function dayWords(iso: string, today: string): string {
  const month = monthName(iso.slice(0, 7));
  const words = iso.slice(0, 4) === today.slice(0, 4) ? month.split(' de ')[0] : month;
  return `${Number(iso.slice(8, 10))} de ${words}`;
}

/** The day before, as `yyyy-MM-dd`. */
function yesterdayOf(today: string): string {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** "Hoje", "Ontem" or null, for a day in Sao Paulo. */
function nearDay(iso: string, today: string): string | null {
  if (iso === today) return 'Hoje';
  return iso === yesterdayOf(today) ? 'Ontem' : null;
}

export function dayHeading(iso: string, today: string): string {
  const near = nearDay(iso, today);
  return near ? `${near}, ${dayWords(iso, today)}` : dayWords(iso, today);
}

const clock = (date: Date): string => formatTime(date).replace(':', 'h');

export interface MomentView {
  /** "10h14". */
  readonly time: string;
  /** "Hoje, às 10h14", "21/12/2026, às 16h22". */
  readonly words: string;
  /** "22/12/2026, às 10h09". */
  readonly full: string;
  /** `yyyy-MM-dd` in Sao Paulo. */
  readonly day: string;
  /** "hoje", "ontem" or "21/12/2026". */
  readonly near: string;
}

export function momentOf(value: string | null, today = todayInBusinessTz()): MomentView | null {
  const date = parseServerTime(value);
  if (!date) return null;
  const day = todayInBusinessTz(date);
  const near = nearDay(day, today);
  const full = formatFullDate(date);
  return {
    time: clock(date),
    words: `${near ?? full}, às ${clock(date)}`,
    full: `${full}, às ${clock(date)}`,
    day,
    near: near ? near.toLowerCase() : full,
  };
}

export function historyRow(
  entry: HistoryEntry,
  index: number,
  today = todayInBusinessTz(),
): HistoryRowView {
  const { who, action, changes } = entry;
  const moment = momentOf(entry.occurredAt, today);
  const time = moment?.time ?? '';
  const name = shortName(who);
  const system = who.kind === 'SYSTEM';
  const access = who.accessName ?? (system ? who.name : null);
  return {
    key: `${entry.occurredAt}|${index}`,
    entry,
    day: moment ? dayHeading(moment.day, today) : '',
    time,
    name,
    title: system ? action : `${name} ${lowerFirst(action)}`,
    access: who.accessName,
    line: access ? `${access}, às ${time}` : `Às ${time}`,
    label: entry.record?.label ?? null,
    change: changes.length > 0 ? changeView(changes[0], changes.length - 1) : null,
    chip: CHIP[entry.type] ?? CHIP.RECORD,
    icon: entryIcon(entry),
    money: entry.type === 'MONEY' || entry.amountCents !== null,
  };
}

/** The four cards. Before the answer they load; after a failure the page does not show them. */
export function historyKpis(summary: HistorySummary | null): ListKpis {
  const of = summary?.total ?? null;
  const count = (value: number | undefined, some: string, none: string) => ({
    value: value ?? null,
    detail: summary && !value ? none : some,
    parts: partsOf(value || null, of),
    drawing: 'ring' as const,
  });
  return [
    {
      key: 'total',
      label: 'Ações',
      icon: 'trend',
      value: of,
      detail: peopleWords(summary),
    },
    {
      key: 'money',
      label: 'Dinheiro',
      icon: 'money',
      ...count(summary?.money, 'Tudo que mexe em valor', 'Tudo que mexe em valor'),
    },
    {
      key: 'records',
      label: 'Cadastros',
      icon: 'edit',
      ...count(summary?.records, 'Carros e pessoas', 'Nada mudou'),
    },
    {
      key: 'deletions',
      label: 'Exclusões',
      icon: 'trash',
      value: summary?.deletions ?? null,
      detail: summary && !summary.deletions ? 'Nada excluído' : 'Vale conferir',
    },
  ];
}

function peopleWords(summary: HistorySummary | null): string | null {
  if (!summary) return null;
  if (summary.total === 0) return 'Nenhuma ainda';
  if (summary.people === 0) return 'Suporte ou automático';
  return `De ${summary.people} ${summary.people === 1 ? 'pessoa' : 'pessoas'}`;
}

export const HISTORY_TABS: readonly {
  readonly value: HistoryType | '';
  readonly label: string;
  readonly count: keyof HistorySummary;
}[] = [
  { value: '', label: 'Todas', count: 'total' },
  { value: 'MONEY', label: 'Dinheiro', count: 'money' },
  { value: 'RECORD', label: 'Cadastros', count: 'records' },
  { value: 'DELETION', label: 'Exclusões', count: 'deletions' },
];
