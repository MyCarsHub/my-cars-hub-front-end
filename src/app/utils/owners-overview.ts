import type { ListKpis } from '../components/lists/list-kpis/list-kpis';
import type { PeriodOption } from '../components/owner-payouts/period-stepper';
import type { StatusChipTone } from '../components/core/status-chip/status-chip';
import type { PayoutToOpen } from '../components/owner-payouts/payout-mark-flow';
import { formatBRL } from '../types/dashboard.types';
import type { PayoutPeriodRef, PeriodOwnerRow, PeriodSummary } from '../types/owner-period.types';
import type {
  Owner,
  OwnerMonthStatus,
  OwnerPayoutRow,
  OwnerPayoutSummary,
  PayoutFrequency,
} from '../types/owner.types';
import {
  carCountLabel,
  filterOwners,
  mergeOwners,
  monthCents,
  monthWord,
  openLine,
  payoutChip,
} from './owners-view';
import { type PayoutState, isDue, payoutState, periodWord } from './owner-payout-now';
import {
  dayMonth,
  ownerFrequency,
  periodContaining,
  periodShort,
  shiftPeriod,
} from './payout-periods';
import { carriedLine, laterLine, missingLine } from './period-breakdown';

/**
 * Proprietários no visual novo: uma lista só, do mês de todos ou, pelo filtro "Repasses por", do
 * período de uma frequência. O dinheiro vem sempre pronto do back; aqui só se escolhe o que mostrar.
 */

export type OwnersTab = '' | 'PENDING' | 'PAID' | 'INCOMPLETE';

export const OWNERS_TABS: readonly { readonly value: OwnersTab; readonly label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'PENDING', label: 'A repassar' },
  { value: 'PAID', label: 'Repassados' },
  { value: 'INCOMPLETE', label: 'Cadastro incompleto' },
];

/** `''` = o mês de todos os proprietários, cada um no ritmo dele. */
export type OwnersRhythm = PayoutFrequency | '';

export const RHYTHM_OPTIONS: readonly { readonly value: OwnersRhythm; readonly label: string }[] = [
  { value: '', label: 'Mês, todos os proprietários' },
  { value: 'WEEKLY', label: 'Semana, só os semanais' },
  { value: 'BIWEEKLY', label: 'Quinzena, só os quinzenais' },
  { value: 'MONTHLY', label: 'Mês, só os mensais' },
];

/** O que uma resposta do back diz de um período, venha do mês ou de uma frequência. */
export interface OwnersPage {
  readonly pendingCents: number;
  readonly pendingCount: number;
  readonly paidCents: number;
  readonly paidCount: number;
  readonly rows: readonly PageRow[];
}

/** Um repasse que já dá para marcar. */
export interface ReadyPayout {
  readonly period: PayoutPeriodRef;
  /** O valor para mostrar na linha; `null`: o back não o mandou. */
  readonly totalCents: number | null;
  /** O que falta é a diferença de um período repassado antes de terminar. */
  readonly partial?: boolean;
}

interface PageRow {
  readonly id: string;
  readonly ownerId: string;
  readonly cents: number;
  readonly status: OwnerMonthStatus;
  /** Texto miúdo ao lado do chip. */
  readonly note: string;
  /** "falta R$ 80,00", na linha de um período pago em parte: `cents` é o que já foi pago. */
  readonly missing?: string | null;
  /** A mesma frase na linha do mês, com o valor dela: toma o lugar de `note` se a linha de baixo não a disser. */
  readonly monthMissing?: { readonly text: string | null; readonly cents: number };
  /** O período que o extrato abre. */
  readonly periodKey: string | null;
  readonly ready: readonly ReadyPayout[];
}

export interface OverviewRow {
  readonly id: string;
  readonly owner: Owner;
  readonly cents: number | null;
  readonly status: OwnerMonthStatus | null;
  readonly chip: { readonly tone: StatusChipTone; readonly label: string } | null;
  readonly note: string | null;
  /** O primeiro repasse a marcar e a linha que diz qual é, quando não é o da própria linha. */
  readonly ready: ReadyPayout | null;
  readonly readyText: string | null;
  /** `?periodo=` ou `?mes=` da prestação de contas. */
  readonly statement: { readonly periodo?: string; readonly mes?: string };
}

export function monthPage(summary: OwnerPayoutSummary, owners: readonly Owner[], today: string): OwnersPage {
  const byId = new Map(owners.map((o) => [o.id, o]));
  return pageOf(summary, summary.owners.map((r) => monthRow(r, byId.get(r.ownerId), today)));
}

/** Os totais do back. Num anterior a eles, quantos faltam sai das linhas: ele conta também o mês fechado em R$ 0,00. */
function pageOf(
  summary: Omit<OwnersPage, 'rows'> & Pick<PeriodSummary, 'paidAmountCents' | 'toPayCents' | 'toPayCount'>,
  rows: readonly PageRow[],
): OwnersPage {
  const pending = rows.filter((r) => r.status === 'PENDING' || r.status === 'PARTIAL');
  return {
    pendingCents: summary.toPayCents ?? summary.pendingCents,
    pendingCount: summary.toPayCount ?? new Set(pending.map((r) => r.ownerId)).size,
    paidCents: summary.paidAmountCents ?? summary.paidCents,
    paidCount: summary.paidCount,
    rows,
  };
}

/** Fechado e sem nada a repassar: "Sem repasse", como o período em que nada foi recebido. */
function statusOf<T extends OwnerMonthStatus>(
  status: T,
  periods: readonly Parameters<typeof payoutState>[0][],
  today: string,
): T | 'NOT_RECEIVED' {
  const empty = periods.length > 0 && periods.every((p) => payoutState(p, today) === 'none');
  return status === 'PENDING' && empty ? 'NOT_RECEIVED' : status;
}

function monthRow(r: OwnerPayoutRow, owner: Owner | undefined, today: string): PageRow {
  const frequency = owner ? ownerFrequency(owner) : 'MONTHLY';
  const word = monthWord(r.month);
  const base = (r.periods ?? []).length > 1 ? `Períodos de ${word}` : `Período de ${word}`;
  return {
    id: r.ownerId,
    ownerId: r.ownerId,
    cents: monthCents(r),
    status: statusOf(r.status, r.periods ?? [], today),
    note: base,
    monthMissing: { text: openLine(r), cents: r.toPayCents ?? r.openCents },
    periodKey: [...(r.periods ?? [])].sort((a, b) => b.start.localeCompare(a.start))[0]?.key ?? null,
    ready: (r.periods ?? [])
      .filter((p) => isDue(payoutState(p, today)))
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((p) => ({
        period: { key: p.key, frequency, start: p.start, end: p.end },
        ...duePart(p, payoutState(p, today)),
      })),
  };
}

export function periodPage(summary: PeriodSummary, today: string): OwnersPage {
  // Só para o back sem `toPayCents`, em que a diferença vem à parte do que falta marcar.
  const pendingCents = summary.pendingCents + (summary.complementDueCents ?? 0);
  return pageOf({ ...summary, pendingCents }, summary.owners.map((r) => periodRow(r, today)));
}

/** O valor a pagar agora: o período inteiro, ou só a diferença. */
function duePart(
  p: { readonly totalCents: number | null; readonly differenceCents?: number | null },
  state: PayoutState,
): Pick<ReadyPayout, 'totalCents' | 'partial'> {
  return state === 'partial'
    ? { totalCents: p.differenceCents ?? null, partial: true }
    : { totalCents: p.totalCents };
}

function periodRow(r: PeriodOwnerRow, today: string): PageRow {
  // Sem `amountDueCents` o total em aberto não traz o que veio de antes: não se diz "inclui".
  const knowsAll = r.amountDueCents != null || r.status === 'PAID';
  const carried = knowsAll ? carriedLine(r.carriedFromEarlierCents ?? 0) : null;
  const paid = r.paidOn ? `Pix em ${dayMonth(r.paidOn)}` : null;
  const marked = !paid && r.markedAt ? `Marcado em ${dayMonth(r.markedAt)}` : null;
  const due = { status: r.status, end: r.period.end, totalCents: r.amountDueCents ?? null, differenceCents: r.differenceCents };
  const state = payoutState(due, today);
  const partial = state === 'partial';
  return {
    id: `${r.ownerId}|${r.period.key}`,
    ownerId: r.ownerId,
    cents: r.paidAmountCents ?? r.amountDueCents ?? r.totalCents,
    status: partial ? 'PARTIAL' : statusOf(r.status, [due], today),
    ...(partial && { missing: missingLine(r.differenceCents) }),
    note: [
      [r.status === 'PAID' ? (paid ?? marked) : null, periodShort(r.period), carried].filter(Boolean).join(', '),
      laterLine(r.differenceCents),
    ]
      .filter(Boolean)
      .join('. '),
    periodKey: r.period.key,
    ready: isDue(state) ? [{ period: r.period, ...duePart(due, state) }] : [],
  };
}

/**
 * As linhas da lista: todo proprietário do ritmo, com o que a página do back diz dele. No período
 * de hoje entram também os repasses do período anterior que ficaram para marcar (`before`): o do
 * mês só fecha quando o mês vira, e quem abre a lista precisa encontrá-lo sem voltar uma página.
 */
export function overviewRows(
  owners: readonly Owner[],
  rhythm: OwnersRhythm,
  month: string,
  page: OwnersPage | null,
  before: OwnersPage | null,
): OverviewRow[] {
  const inRhythm = owners.filter((o) => !rhythm || ownerFrequency(o) === rhythm);
  const pageRows = groupByOwner(page);
  const earlier = groupByOwner(before);
  const known = new Set(inRhythm.map((o) => o.id));
  // Quem mudou de frequência continua na página do período em que tem repasse.
  const moved = owners.filter((o) => !known.has(o.id) && pageRows.has(o.id));
  return [...inRhythm, ...moved].flatMap((owner) => {
    const older = (earlier.get(owner.id) ?? []).flatMap((r) => r.ready);
    const rows = pageRows.get(owner.id) ?? [null];
    return rows.map((r, i) => overviewRow(owner, r, i === 0 ? older : [], month));
  });
}

function overviewRow(
  owner: Owner,
  r: PageRow | null,
  older: readonly ReadyPayout[],
  month: string,
): OverviewRow {
  const own = r?.ready ?? [];
  const all = [...older, ...own];
  const ready = all[0] ?? null;
  // A linha já é o próprio repasse: o valor e o período estão nela.
  const only = all.length === 1 && own.length === 1;
  const same = only && r?.status !== 'PARTIAL' && ready.totalCents === r?.cents;
  const missing = r?.missing ?? null;
  const amount = ready && ready.totalCents !== null ? `, ${formatBRL(ready.totalCents)}` : '';
  const more = all.length > 1 ? `, e mais ${all.length - 1} para marcar` : '';
  return {
    id: r?.id ?? owner.id,
    owner,
    cents: r?.cents ?? null,
    status: r?.status ?? null,
    chip: r ? payoutChip(r.status) : null,
    note: r && noteOf(r, only ? ready : null),
    ready,
    readyText: only && missing
      ? missing.charAt(0).toUpperCase() + missing.slice(1)
      : ready && !same
        ? `${ready.partial ? 'Falta a diferença de' : 'Falta marcar'} ${periodWord(ready.period)}${amount}${more}`
        : null,
    statement: r?.periodKey ? { periodo: r.periodKey } : { mes: month },
  };
}

/** O que falta aparece uma vez: aqui, ou na linha de baixo quando ela é deste mesmo repasse (`below`). */
function noteOf(r: PageRow, below: ReadyPayout | null): string {
  if (r.missing) return below ? r.note : `${r.note}, ${r.missing}`;
  const month = r.monthMissing;
  return month?.text && below?.totalCents !== month.cents ? month.text : r.note;
}

function groupByOwner(page: OwnersPage | null): Map<string, PageRow[]> {
  const map = new Map<string, PageRow[]>();
  page?.rows.forEach((r) => map.set(r.ownerId, [...(map.get(r.ownerId) ?? []), r]));
  return map;
}

export function inTab(r: OverviewRow, tab: OwnersTab): boolean {
  if (tab === 'INCOMPLETE') return !r.owner.complete;
  if (tab === 'PENDING') return r.ready !== null || r.status === 'PENDING' || r.status === 'PARTIAL';
  if (tab === 'PAID') return r.status === 'PAID';
  return true;
}

/** Quem já dá para marcar, quem falta repassar, quem já foi e o resto; em cada grupo, pelo nome. */
function rank(r: OverviewRow): number {
  if (r.ready) return 0;
  if (inTab(r, 'PENDING')) return 1;
  return r.status === 'PAID' ? 2 : 3;
}

export function shownRows(rows: readonly OverviewRow[], query: string, tab: OwnersTab): OverviewRow[] {
  const named = new Set(
    filterOwners(mergeOwners(rows.map((r) => r.owner), null), query, 'ALL').map((r) => r.owner.id),
  );
  return rows
    .filter((r) => named.has(r.owner.id) && inTab(r, tab))
    .sort((a, b) => rank(a) - rank(b) || a.owner.fullName.localeCompare(b.owner.fullName, 'pt-BR'));
}

function paidDetail(period: PayoutPeriodRef, isCurrent: boolean): string {
  if (!isCurrent) return periodShort(period);
  if (period.frequency === 'WEEKLY') return 'Nesta semana';
  return period.frequency === 'BIWEEKLY' ? 'Nesta quinzena' : 'Neste mês';
}

/** Os quatro cartões. Os dois de dinheiro são os totais do back para o período da tela. */
export function overviewKpis(
  owners: readonly Owner[],
  rhythm: OwnersRhythm,
  page: OwnersPage | null,
  period: PayoutPeriodRef,
  isCurrent: boolean,
): ListKpis {
  const list = owners.filter((o) => !rhythm || ownerFrequency(o) === rhythm);
  const cars = list.reduce((sum, o) => sum + o.vehicleCount, 0);
  const incomplete = list.filter((o) => !o.complete).length;
  const pending = page?.pendingCount ?? 0;
  return [
    {
      key: 'pending',
      label: 'Falta repassar',
      icon: 'wallet',
      value: page?.pendingCents ?? null,
      format: 'brl-cents',
      detail: page && (pending === 0 ? 'Ninguém a pagar' : `Para ${ownersLabel(pending)}`),
    },
    {
      key: 'paid',
      label: 'Já repassado',
      icon: 'check',
      value: page?.paidCents ?? null,
      format: 'brl-cents',
      detail: page && paidDetail(period, isCurrent),
    },
    {
      key: 'owners',
      label: 'Proprietários',
      icon: 'users',
      value: list.length,
      detail: carCountLabel(cars),
    },
    {
      key: 'incomplete',
      label: 'Incompletos',
      icon: 'edit',
      value: incomplete,
      detail: incomplete === 0 ? 'Tudo completo' : 'Falta completar',
    },
  ];
}

export function ownersLabel(n: number): string {
  return n === 1 ? '1 proprietário' : `${n} proprietários`;
}

/** Os 12 períodos até o de hoje, do mais novo, com o mostrado quando ele é mais antigo. */
export function periodOptions(shown: PayoutPeriodRef, today: string): PeriodOption[] {
  let p = periodContaining(shown.frequency, today);
  const list: PayoutPeriodRef[] = [];
  for (let i = 0; i < 12; i++) {
    list.push(p);
    p = shiftPeriod(p, -1);
  }
  // O ano do réveillon não cabe num celular, e nas recentes não faz falta.
  const options = list.map((o) => ({ value: o.key, label: o.frequency === 'MONTHLY' ? periodShort(o) : `${dayMonth(o.start)} a ${dayMonth(o.end)}` }));
  // Mais antigo que as 12: vem no fim, com o ano.
  return options.some((o) => o.value === shown.key) ? options : [...options, { value: shown.key, label: periodShort(shown) }];
}

/** O que a folha de marcar recebe de uma linha; o total ela lê do extrato na hora. */
export function payoutOf(owner: Owner, ready: ReadyPayout): PayoutToOpen {
  return {
    ownerId: owner.id,
    ownerName: owner.fullName,
    period: ready.period,
    totalCents: null,
    pixKeyMasked: owner.pixKeyMasked,
  };
}

