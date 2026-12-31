import { Owner, PayoutFrequency } from '../types/owner.types';
import {
  PayoutPeriodRef,
  PeriodOwnerRow,
  PeriodStatement,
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

/**
 * A lista do seletor com o período do extrato aberto: atualiza a linha dele ou a põe no lugar
 * (do mais novo ao mais antigo) quando a lista do back não a trouxe.
 */
export function withPeriod(rows: readonly PeriodOwnerRow[], s: PeriodStatement): PeriodOwnerRow[] {
  const current = { status: s.status, totalCents: s.totalCents, amountDueCents: s.totalCents, paidOn: s.paidOn };
  if (rows.some((r) => r.period.key === s.period.key)) {
    return rows.map((r) => (r.period.key === s.period.key ? { ...r, ...current } : r));
  }
  const row: PeriodOwnerRow = {
    ...current,
    ownerId: s.ownerId,
    ownerName: s.ownerName,
    period: s.period,
    carCount: s.cars.length,
    markedAt: s.markedAt,
    carriedFromEarlierCents: 0,
  };
  return [...rows, row].sort((a, b) => b.period.start.localeCompare(a.period.start));
}

/** O período já terminou. Antes disso o repasse também se marca, num back que conhece a diferença. */
export function canMarkPeriod(p: Pick<PayoutPeriodRef, 'end'>, today: string): boolean {
  return today > p.end;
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
export function dayTime(iso: string, between = ' · '): string {
  const time = iso.length > 10 ? iso.slice(11, 16) : '';
  return time ? `${dayMonth(iso)}${between}${time}` : dayMonth(iso);
}

/** "10%" ou "R$ 50,00 por carro". */
export function feeShort(feeType: string | null, feeValue: number | null): string {
  if (!feeType || feeValue == null) return 'sem taxa';
  if (feeType === 'PERCENT') return `${percentText(feeValue)}%`;
  return `${formatBRL(feeValue)} por carro`;
}

export interface SummaryLine {
  key: 'rent' | 'fee' | 'reimbursements' | 'deductions' | 'adjustments';
  label: string;
  hint: string | null;
  cents: number;
  sign: '' | '+' | '−';
}

/**
 * O resumo do extrato, na ordem da prestação de contas: aluguel, menos a taxa, mais os
 * reembolsos (sem taxa), menos os descontos (despesas e multas do proprietário), mais ou menos
 * os ajustes de itens já repassados.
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
    {
      key: 'adjustments',
      label: 'Ajustes de itens já repassados',
      hint: null,
      cents: Math.abs(s.adjustmentsCents),
      sign: s.adjustmentsCents < 0 ? '−' : '+',
    },
  ];
  return lines.filter((l) => l.key === 'rent' || l.key === 'fee' || l.cents !== 0);
}

/** A conta curta do visual novo: as mesmas parcelas, todas à vista, "Taxa de 10%" no rótulo. */
export function statementAccount(
  s: PeriodStatement,
): readonly { readonly key: string; readonly label: string; readonly value: string }[] {
  const amount = (cents: number, sign: string) => (cents === 0 ? '' : `${sign} `) + formatBRL(cents);
  const lines = [
    { key: 'rent', label: 'Aluguel recebido', value: formatBRL(s.rentCents) },
    {
      key: 'fee',
      label: s.feeType === 'PERCENT' ? `Taxa de ${feeShort(s.feeType, s.feeValue)}` : 'Taxa',
      value: amount(s.feeCents, '−'),
    },
    { key: 'reimbursements', label: 'Reembolsos', value: amount(s.reimbursementsCents, '+') },
    { key: 'deductions', label: 'Descontos', value: amount(s.deductionsCents, '−') },
  ];
  if (s.adjustmentsCents === 0) return lines;
  const sign = s.adjustmentsCents < 0 ? '−' : '+';
  return [
    ...lines,
    {
      key: 'adjustments',
      label: 'Ajustes de itens já repassados',
      value: amount(Math.abs(s.adjustmentsCents), sign),
    },
  ];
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
