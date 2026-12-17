import { StatusChipTone } from '../components/core/status-chip/status-chip';
import { Owner, PayoutFrequency } from '../types/owner.types';
import {
  PayoutPeriodRef,
  PeriodStatement,
  PeriodStatus,
  StatementRentLine,
  StatementRental,
} from '../types/owner-period.types';
import { monthTitle } from './expenses-view';
import { percentText } from './owners-view';
import { formatBRL } from '../types/dashboard.types';

/**
 * Repasse por período: a conta das datas (igual a `PayoutPeriod` do back) e os textos da tela.
 * Semana de segunda a domingo; quinzena em blocos de 14 dias desde a segunda 01/01/2024; mês civil.
 * Tudo em dias `yyyy-MM-dd` de São Paulo, contados em UTC para não sofrer com horário de verão.
 */

const DAY_MS = 86_400_000;
/** Uma segunda-feira: toda quinzena começa a um múltiplo de 14 dias daqui (`BIWEEKLY_EPOCH`). */
const BIWEEKLY_EPOCH = '2024-01-01';

function toUtc(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return fromUtc(toUtc(iso) + days * DAY_MS);
}

/** 0 = domingo … 6 = sábado. */
export function weekday(iso: string): number {
  return new Date(toUtc(iso)).getUTCDay();
}

function lastDayOfMonth(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return fromUtc(Date.UTC(y, m, 0));
}

/** O período da frequência que contém o dia. */
export function periodContaining(frequency: PayoutFrequency, day: string): PayoutPeriodRef {
  if (frequency === 'WEEKLY') {
    const start = addDays(day, -((weekday(day) + 6) % 7));
    return { key: start, frequency, start, end: addDays(start, 6) };
  }
  if (frequency === 'BIWEEKLY') {
    const days = Math.round((toUtc(day) - toUtc(BIWEEKLY_EPOCH)) / DAY_MS);
    const start = addDays(BIWEEKLY_EPOCH, Math.floor(days / 14) * 14);
    return { key: start, frequency, start, end: addDays(start, 13) };
  }
  const start = `${day.slice(0, 7)}-01`;
  return { key: day.slice(0, 7), frequency, start, end: lastDayOfMonth(start) };
}

/** Lê a chave (`yyyy-MM` ou `yyyy-MM-dd`) e devolve o período alinhado que a contém. */
export function periodFromKey(frequency: PayoutFrequency, key: string): PayoutPeriodRef {
  const day = key.length === 7 ? `${key}-01` : key;
  return periodContaining(frequency, day);
}

/** Período anterior (`-1`) ou seguinte (`+1`), quantos passos forem. */
export function shiftPeriod(p: PayoutPeriodRef, delta: number): PayoutPeriodRef {
  let current = periodContaining(p.frequency, p.start);
  for (let i = 0; i < Math.abs(delta); i++) {
    current =
      delta > 0
        ? periodContaining(p.frequency, addDays(current.end, 1))
        : periodContaining(p.frequency, addDays(current.start, -1));
  }
  return current;
}

/** O seguinte já começou? (O back recusa período que ainda não começou.) */
export function hasNextPeriod(p: PayoutPeriodRef, today: string): boolean {
  return shiftPeriod(p, 1).start <= today;
}

/** Só se marca o repasse depois que o período termina (regra do back). */
export function canMarkPeriod(p: Pick<PayoutPeriodRef, 'end'>, today: string): boolean {
  return today > p.end;
}

/** Chave válida para a frequência (o mesmo período nunca tem duas chaves). */
export function isPeriodKey(frequency: PayoutFrequency, key: string | null): key is string {
  if (!key) return false;
  if (frequency === 'MONTHLY') return /^\d{4}-(0[1-9]|1[0-2])$/.test(key);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(toUtc(key))) return false;
  return periodContaining(frequency, key).key === key;
}

/** `2026-12-07` -> `07/12`. */
export function dayMonth(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}`;
}

/** `07/12 a 13/12`; com o ano quando o período cruza o réveillon. */
export function periodRange(p: Pick<PayoutPeriodRef, 'start' | 'end'>): string {
  if (p.start.slice(0, 4) !== p.end.slice(0, 4)) {
    return `${dayMonth(p.start)}/${p.start.slice(0, 4)} a ${dayMonth(p.end)}/${p.end.slice(0, 4)}`;
  }
  return `${dayMonth(p.start)} a ${dayMonth(p.end)}`;
}

function isFullMonth(p: PayoutPeriodRef): boolean {
  return p.start.endsWith('-01') && p.end === lastDayOfMonth(p.start);
}

/** "Semana de 07/12 a 13/12", "Quinzena de 30/11 a 13/12" ou "Dezembro de 2026". */
export function periodTitle(p: PayoutPeriodRef): string {
  if (p.frequency === 'WEEKLY') return `Semana de ${periodRange(p)}`;
  if (p.frequency === 'BIWEEKLY') return `Quinzena de ${periodRange(p)}`;
  return isFullMonth(p) ? monthTitle(p.start.slice(0, 7)) : periodRange(p);
}

/** Rótulo curto para o seletor: "07/12 a 13/12" ou "Dezembro de 2026". */
export function periodShort(p: PayoutPeriodRef): string {
  return p.frequency === 'MONTHLY' && isFullMonth(p) ? monthTitle(p.start.slice(0, 7)) : periodRange(p);
}

export function frequencyNoun(f: PayoutFrequency): string {
  if (f === 'WEEKLY') return 'semana';
  if (f === 'BIWEEKLY') return 'quinzena';
  return 'mês';
}

/** Cor do status só no chip: âmbar falta, verde feito, neutro sem recebimento. */
export function periodChip(status: PeriodStatus): { tone: StatusChipTone; label: string } {
  if (status === 'PAID') return { tone: 'green', label: 'Repassado' };
  if (status === 'NOT_RECEIVED') return { tone: 'neutral', label: 'Sem recebimento' };
  return { tone: 'amber', label: 'A repassar' };
}

/** Proprietário sem frequência gravada segue o mensal (como o back). */
export function ownerFrequency(o: Pick<Owner, 'payoutFrequency'>): PayoutFrequency {
  return o.payoutFrequency ?? 'MONTHLY';
}

const FREQUENCY_ORDER: readonly PayoutFrequency[] = ['WEEKLY', 'BIWEEKLY', 'MONTHLY'];
const FREQUENCY_TAB: Record<PayoutFrequency, string> = {
  WEEKLY: 'Semanal',
  BIWEEKLY: 'Quinzenal',
  MONTHLY: 'Mensal',
};

export interface FrequencyTab {
  value: PayoutFrequency;
  label: string;
  count: number;
  countLabel: string;
}

/** Só as frequências que algum proprietário usa, na ordem semanal, quinzenal, mensal. */
export function frequencyTabs(owners: readonly Pick<Owner, 'payoutFrequency'>[]): FrequencyTab[] {
  const counts = new Map<PayoutFrequency, number>();
  owners.forEach((o) => counts.set(ownerFrequency(o), (counts.get(ownerFrequency(o)) ?? 0) + 1));
  return FREQUENCY_ORDER.filter((f) => counts.has(f)).map((f) => {
    const count = counts.get(f) ?? 0;
    return {
      value: f,
      label: FREQUENCY_TAB[f],
      count,
      countLabel: count === 1 ? '1 proprietário' : `${count} proprietários`,
    };
  });
}

/** A frequência com mais proprietários (empate: a mais curta, que vence antes). */
export function defaultFrequency(tabs: readonly FrequencyTab[]): PayoutFrequency {
  return tabs.reduce<FrequencyTab | null>((best, t) => (!best || t.count > best.count ? t : best), null)
    ?.value ?? 'MONTHLY';
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** "segunda" … dia da semana do vencimento. */
export function weekdayName(iso: string): string {
  return WEEKDAYS[weekday(iso)];
}

/** Quando o aluguel vence: "toda segunda", "todo sábado", "toda segunda, a cada 14 dias" ou "todo dia 8". */
export function dueEvery(frequency: PayoutFrequency, dueDate: string): string {
  if (frequency === 'MONTHLY') return `todo dia ${Number(dueDate.slice(8, 10))}`;
  const day = weekday(dueDate);
  const phrase = `${day === 0 || day === 6 ? 'todo' : 'toda'} ${WEEKDAYS[day]}`;
  return frequency === 'BIWEEKLY' ? `${phrase}, a cada 14 dias` : phrase;
}

/** "5ª semana" do aluguel. */
export function rentWeekLabel(line: Pick<StatementRentLine, 'weekNumber'>): string {
  return line.weekNumber > 0 ? `${line.weekNumber}ª semana` : 'Aluguel';
}

/** `2026-12-08T14:32:00` -> `08/12 · 14:32`. */
export function dayTime(iso: string): string {
  const time = iso.length > 10 ? iso.slice(11, 16) : '';
  return time ? `${dayMonth(iso)} · ${time}` : dayMonth(iso);
}

/** "10%" ou "R$ 50,00 por carro". */
export function feeShort(feeType: string | null, feeValue: number | null): string {
  if (!feeType || feeValue == null) return 'sem taxa';
  if (feeType === 'PERCENT') return `${percentText(feeValue)}%`;
  return `${formatBRL(feeValue)} por carro`;
}

export interface SummaryLine {
  key: 'rent' | 'fee' | 'reimbursements' | 'deductions';
  label: string;
  hint: string | null;
  cents: number;
  sign: '' | '+' | '−';
}

/**
 * O resumo do extrato, na ordem da prestação de contas: aluguel, menos a taxa, mais os
 * reembolsos (sem taxa), menos os descontos (despesas e multas do proprietário).
 */
export function statementSummary(s: PeriodStatement): SummaryLine[] {
  const lines: SummaryLine[] = [
    { key: 'rent', label: 'Aluguel recebido', hint: null, cents: s.rentCents, sign: '' },
    {
      key: 'fee',
      label: 'Taxa de administração',
      hint: feeShort(s.feeType, s.feeValue),
      cents: s.feeCents,
      sign: '−',
    },
    {
      key: 'reimbursements',
      label: 'Despesas reembolsadas',
      hint: 'sem taxa',
      cents: s.reimbursementsCents,
      sign: '+',
    },
    {
      key: 'deductions',
      label: 'Descontos',
      hint: 'despesas e multas do proprietário',
      cents: s.deductionsCents,
      sign: '−',
    },
  ];
  return lines.filter((l) => l.key === 'rent' || l.key === 'fee' || l.cents !== 0);
}

/** A conta que o back fez, refeita: serve para avisar se o congelado diverge do calculado. */
export function statementMath(s: PeriodStatement): number {
  return s.rentCents - s.feeCents + s.reimbursementsCents - s.deductionsCents;
}

/** A próxima data de vencimento entre os carros (a mais cedo). */
export function nextDueDate(s: PeriodStatement): string | null {
  const dates = s.cars.map((c) => c.nextDueDate).filter((d): d is string => !!d);
  return dates.length ? dates.sort()[0] : null;
}

/** Nome do PDF salvo pelo "Compartilhar": `Prestacao_Contas_Antonio_07-12_a_13-12`. */
export function statementFileName(s: PeriodStatement): string {
  const name = s.ownerName
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const range = periodRange(s.period).replace(/\//g, '-').replace(/ /g, '_');
  return `Prestacao_Contas_${name}_${range}`;
}

const BILLING_NOUN: Record<StatementRental['billingFrequency'], string> = {
  DAILY: 'dia',
  WEEKLY: 'semana',
  MONTHLY: 'mês',
};

const DUE_WEEKDAY: Record<string, string> = {
  MONDAY: 'às segundas',
  TUESDAY: 'às terças',
  WEDNESDAY: 'às quartas',
  THURSDAY: 'às quintas',
  FRIDAY: 'às sextas',
  SATURDAY: 'aos sábados',
  SUNDAY: 'aos domingos',
};

/** Como na prestação de contas: "R$ 650,00 por semana (vencimento às segundas)". */
export function rentalTerms(r: Pick<StatementRental, 'billingFrequency' | 'periodRateCents' | 'dueWeekday'>): string {
  const base = `${formatBRL(r.periodRateCents)} por ${BILLING_NOUN[r.billingFrequency] ?? 'período'}`;
  const due = r.dueWeekday ? DUE_WEEKDAY[r.dueWeekday] : null;
  return due ? `${base} (vencimento ${due})` : base;
}

/**
 * Período que já terminou, não foi marcado e chegou vazio: os itens dele entraram num
 * repasse posterior (o back os liquida na marca seguinte). Mostra isso no lugar do vazio.
 */
export function settledLater(s: PeriodStatement, today: string): boolean {
  if (s.status === 'PAID' || s.period.end >= today) return false;
  return s.cars.every(
    (c) =>
      c.rentLines.length === 0 &&
      c.reimbursements.length === 0 &&
      c.carriedReimbursements.length === 0 &&
      c.expenses.length === 0 &&
      c.carriedExpenses.length === 0 &&
      c.fines.length === 0 &&
      c.carriedFines.length === 0,
  );
}
