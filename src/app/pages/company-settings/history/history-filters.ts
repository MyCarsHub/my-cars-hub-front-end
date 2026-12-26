import { computed, signal } from '@angular/core';

import {
  type DateRange,
  type DateRangePresetKey,
  formatDateRangePtBr,
  rangeForPreset,
} from '../../../components/date-range-picker/date-range-picker';
import type { ListUrl } from '../../../components/lists/list-url';
import type { CompanyHistoryQuery, HistoryType } from '../../../types/company-history.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { monthName } from '../../../utils/expenses-view';

export const HISTORY_PRESETS: readonly DateRangePresetKey[] = [
  'monthCurrent',
  'today',
  '7d',
  '30d',
  'monthPast',
  'year',
  'custom',
];

/** Whoever is not a person of the company, as the address keeps it. */
export const SUPPORT = 'suporte';
export const SYSTEM = 'automatico';
export const PERSON_PARAM = 'pessoa';
export const FROM_PARAM = 'de';
export const TO_PARAM = 'ate';

/** What the server takes. */
const MAX_DAYS = 366;
export const QUERY_MIN = 2;
export const QUERY_MAX = 60;

const TYPES: Readonly<Record<string, HistoryType>> = {
  dinheiro: 'MONEY',
  cadastros: 'RECORD',
  exclusoes: 'DELETION',
};
const typeParam = (type: HistoryType | ''): string =>
  Object.keys(TYPES).find((key) => TYPES[key] === type) ?? '';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/** A period the server accepts: real days, in order, up to today, at most a year. */
export function isGoodRange({ from, to }: DateRange, today: string): boolean {
  if (!DAY.test(from) || !DAY.test(to) || from > to || to > today) return false;
  const days = dayNumber(to) - dayNumber(from) + 1;
  return days <= MAX_DAYS;
}

export const currentMonth = (): DateRange => rangeForPreset('monthCurrent', 'today')!;

export const presetOf = (range: DateRange): DateRangePresetKey | null =>
  HISTORY_PRESETS.find((key) => {
    const same = rangeForPreset(key, 'today');
    return same?.from === range.from && same.to === range.to;
  }) ?? null;

const shortMonth = (iso: string): string => `${monthName(iso.slice(0, 7)).slice(0, 3)}.`;
const dayOf = (iso: string): number => Number(iso.slice(8, 10));

/** "1 a 22 de dez.", "15 de nov. a 22 de dez.", and the whole dates across two years. */
export function rangeWords(range: DateRange): string {
  const { from, to } = range;
  if (from.slice(0, 4) !== to.slice(0, 4)) return formatDateRangePtBr(range) ?? '';
  const end = `${dayOf(to)} de ${shortMonth(to)}`;
  if (from === to) return end;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${dayOf(from)} a ${end}`;
  return `${dayOf(from)} de ${shortMonth(from)} a ${end}`;
}

/** The filters of the history, and how they become a request and an address. */
export class HistoryFilters {
  readonly range = signal<DateRange>(currentMonth());
  /** A person's id, `SUPPORT`, `SYSTEM` or '' for everyone. */
  readonly person = signal('');
  readonly type = signal<HistoryType | ''>('');
  /** Never in the address: it may be the name of a driver. */
  readonly query = signal('');

  /** The period is always on, so it does not count as a filter. */
  readonly any = computed(() => this.person() !== '' || this.type() !== '' || this.query() !== '');
  readonly rangeText = computed(() => rangeWords(this.range()));

  /** "em dezembro", or "no período" when it is not inside one month. */
  readonly when = computed(() => {
    const { from, to } = this.range();
    if (from.slice(0, 7) !== to.slice(0, 7)) return 'no período';
    return `em ${monthName(to.slice(0, 7)).split(' de ')[0]}`;
  });

  /** `false`: the same search as before, or one still too short for the server. */
  search(text: string): boolean {
    const query = text.trim().slice(0, QUERY_MAX);
    const next = query.length < QUERY_MIN ? '' : query;
    if (next === this.query()) return false;
    this.query.set(next);
    return true;
  }

  clear(): void {
    this.person.set('');
    this.type.set('');
    this.query.set('');
  }

  read(url: ListUrl): void {
    const person = url.text(PERSON_PARAM);
    this.person.set([SUPPORT, SYSTEM].includes(person) ? person : url.id(PERSON_PARAM));
    this.type.set(TYPES[url.oneOf('tipo', Object.keys(TYPES), '')] ?? '');
    const range = { from: url.text(FROM_PARAM), to: url.text(TO_PARAM) };
    this.range.set(isGoodRange(range, todayInBusinessTz()) ? range : currentMonth());
  }

  address(): Readonly<Record<string, string>> {
    const range = this.range();
    const usual = presetOf(range) === 'monthCurrent';
    return {
      [FROM_PARAM]: usual ? '' : range.from,
      [TO_PARAM]: usual ? '' : range.to,
      [PERSON_PARAM]: this.person(),
      tipo: typeParam(this.type()),
    };
  }

  request(page: number, size: number): CompanyHistoryQuery {
    const person = this.person();
    const machine = person === SUPPORT || person === SYSTEM;
    return {
      ...this.range(),
      personId: machine ? undefined : person || undefined,
      who: machine ? (person === SUPPORT ? 'SUPPORT' : 'SYSTEM') : undefined,
      type: this.type() || undefined,
      q: this.query() || undefined,
      page,
      size,
    };
  }
}
