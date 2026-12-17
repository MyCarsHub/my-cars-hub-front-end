import { StatusChipTone } from '../components/core/status-chip/status-chip';
import { formatBRL } from '../types/dashboard.types';
import {
  CarPayout,
  OwnerPayoutMonth,
  OwnerPayoutRow,
  Owner,
  OwnerFeeType,
  OwnerPayoutSummary,
  PayoutFine,
  PayoutFrequency,
  PayoutStatus,
} from '../types/owner.types';

/** Proprietários e repasse (canvas de 11/12): textos e contas da tela, sem estado. */

/** Situação da lista: o repasse do mês ou o cadastro sem telefone, Pix e taxa. */
export type PayoutFilter = 'ALL' | PayoutStatus | 'INCOMPLETE';

export interface OwnerRow {
  owner: Owner;
  payout: OwnerPayoutRow | null;
}

/** Primeira e última palavra do nome, como o avatar do canvas ("Transportes Lima ME" = TM). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0].charAt(0);
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : '';
  return (first + last).toUpperCase();
}

export function documentLabel(o: Pick<Owner, 'cpfMasked' | 'cnpjMasked'>): string {
  if (o.cpfMasked) return `CPF ${o.cpfMasked}`;
  if (o.cnpjMasked) return `CNPJ ${o.cnpjMasked}`;
  return 'Sem documento';
}

export function carCountLabel(n: number): string {
  if (n <= 0) return 'Nenhum carro';
  return n === 1 ? '1 carro' : `${n} carros`;
}

/** 1500 -> "15"; 1250 -> "12,5". */
export function percentText(basisPoints: number): string {
  const value = basisPoints / 100;
  return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
}

/** "12,5" -> 1250. Fora de 0..100 ou ilegível = `null`. */
export function parsePercent(raw: string): number | null {
  const clean = (raw ?? '').trim().replace('%', '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const bp = Math.round(Number(clean) * 100);
  return bp >= 0 && bp <= 10000 ? bp : null;
}

export const PAYOUT_FREQUENCY_OPTIONS: readonly { value: PayoutFrequency; label: string }[] = [
  { value: 'WEEKLY', label: 'Semanal' },
  { value: 'BIWEEKLY', label: 'Quinzenal' },
  { value: 'MONTHLY', label: 'Mensal' },
];

/** "por semana" / "por quinzena" / "por mês" (o legado mensal e o sem frequência caem em mês). */
export function periodWord(freq: PayoutFrequency | null | undefined): string {
  if (freq === 'WEEKLY') return 'por semana';
  if (freq === 'BIWEEKLY') return 'por quinzena';
  return 'por mês';
}

export function payoutFrequencyLabel(freq: PayoutFrequency | null | undefined): string {
  return PAYOUT_FREQUENCY_OPTIONS.find((o) => o.value === freq)?.label ?? 'Mensal';
}

export function isFixedFee(type: OwnerFeeType | null | undefined): boolean {
  return type === 'FIXED_PER_CAR_PER_MONTH' || type === 'FIXED_PER_CAR_PER_PERIOD';
}

/** Taxa fixa antiga (por mês) só vale por mês; a nova segue a frequência do repasse. */
function fixedPeriod(type: OwnerFeeType, freq: PayoutFrequency | null | undefined): string {
  return type === 'FIXED_PER_CAR_PER_MONTH' ? 'por mês' : periodWord(freq);
}

export function feeLabel(
  type: OwnerFeeType | null,
  value: number | null,
  freq?: PayoutFrequency | null,
): string {
  if (!type || value == null) return 'Ainda não informada';
  if (type === 'PERCENT') return `${percentText(value)}% do aluguel`;
  return `${formatBRL(value)} por carro, ${fixedPeriod(type, freq)}`;
}

/** Ao salvar, taxa fixa sempre vai como FIXED_PER_CAR_PER_PERIOD. */
export function feeTypeForSave(fixed: boolean): OwnerFeeType {
  return fixed ? 'FIXED_PER_CAR_PER_PERIOD' : 'PERCENT';
}

/** Cor do status só no chip: âmbar falta, verde feito. */
export function payoutChip(status: PayoutStatus): { tone: StatusChipTone; label: string } {
  return status === 'PAID'
    ? { tone: 'green', label: 'Repassado' }
    : { tone: 'amber', label: 'A repassar' };
}

export function mergeOwners(owners: Owner[], summary: OwnerPayoutSummary | null): OwnerRow[] {
  const byOwner = new Map((summary?.owners ?? []).map((r) => [r.ownerId, r]));
  return owners.map((owner) => ({ owner, payout: byOwner.get(owner.id) ?? null }));
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Busca por nome e filtra pela situação do mês (ou pelo cadastro incompleto). */
export function filterOwners(rows: OwnerRow[], query: string, status: PayoutFilter): OwnerRow[] {
  // Só por nome: o documento chega mascarado (PiiMask, 2 dígitos), pouco para buscar.
  const needle = fold(query.trim());
  return rows.filter((r) => {
    if (status === 'INCOMPLETE') {
      if (r.owner.complete) return false;
    } else if (status !== 'ALL' && r.payout?.status !== status) return false;
    return !needle || fold(r.owner.fullName).includes(needle);
  });
}

/** "4 pagamentos de R$ 650,00" quando são iguais; só a contagem quando não. */
export function rentDetail(car: Pick<CarPayout, 'rentCents' | 'rentPayments'>): string {
  if (car.rentPayments <= 0) return 'Nenhum no mês';
  const label = car.rentPayments === 1 ? '1 pagamento' : `${car.rentPayments} pagamentos`;
  return car.rentCents % car.rentPayments === 0 && car.rentCents > 0
    ? `${label} de ${formatBRL(car.rentCents / car.rentPayments)}`
    : label;
}

export function feeLine(car: Pick<CarPayout, 'feeType' | 'feeValue' | 'rentCents'>): string {
  if (car.feeType === 'PERCENT' && car.feeValue != null) {
    return `${percentText(car.feeValue)}% de ${formatBRL(Math.max(car.rentCents, 0))}`;
  }
  if (isFixedFee(car.feeType)) return 'Valor fixo por carro';
  return 'Taxa ainda não informada';
}

/** `2026-12-14` -> `14/12`. */
export function shortDate(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}`;
}

/** `2026-12-14` ou `2026-12-14T10:00:00` -> `14/12/2026`. */
export function fullDate(iso: string | null): string {
  if (!iso) return '—';
  return iso.slice(0, 10).split('-').reverse().join('/');
}

export function fineLine(f: PayoutFine): { title: string; detail: string } {
  const title = f.description ? `Multa: ${f.description}` : 'Multa';
  return { title, detail: `${shortDate(f.date)} · ${fineWho(f)}` };
}

/** Only fines decided as OWNER reduce the payout; the other payers print their own text. */
function fineWho(f: PayoutFine): string {
  switch (f.payer) {
    case 'DRIVER':
      return `paga o motorista${f.driverName ? `: ${f.driverName}, que estava com o carro na infração` : ''}`;
    case 'COMPANY':
      return 'assumida pela locadora';
    case 'PENDING':
      return 'a decidir · sem desconto';
    case 'OWNER':
      return 'paga o proprietário';
  }
}

/** "Dezembro de 2026" -> o mês em minúsculo para frases ("em dezembro"). */
export function monthWord(key: string): string {
  const names = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ];
  return names[Number(key.split('-')[1]) - 1] ?? key;
}

/** "1 mês" / "9 meses". */
function monthsLabel(n: number): string {
  return n === 1 ? '1 mês' : `${n} meses`;
}

/**
 * O que foi repassado nos 12 meses que terminam em `currentMonth` (o mês corrente e os 11
 * anteriores): soma dos meses marcados como repassados no histórico do proprietário.
 */
export function paidLast12(
  history: readonly OwnerPayoutRow[],
  currentMonth: string,
  firstMonth: string,
): { cents: number; months: number; detail: string } {
  const paid = history.filter(
    (r) => r.status === 'PAID' && r.month >= firstMonth && r.month <= currentMonth,
  );
  const cents = paid.reduce((sum, r) => sum + r.totalCents, 0);
  return {
    cents,
    months: paid.length,
    detail: paid.length === 0 ? 'nenhum mês repassado' : `em ${monthsLabel(paid.length)}`,
  };
}

/** O número e a legenda do cartão Taxa de administração. */
export function feeKpi(
  type: OwnerFeeType | null,
  value: number | null,
  freq?: PayoutFrequency | null,
): { value: string; detail: string } {
  if (!type || value == null) return { value: '—', detail: 'ainda não informada' };
  if (type === 'PERCENT') return { value: `${percentText(value)}%`, detail: 'do aluguel recebido' };
  return { value: formatBRL(value), detail: `por carro, ${fixedPeriod(type, freq)}` };
}

/** "2 alugados agora" a partir do status de hoje de cada carro. */
export function rentedNowLabel(statuses: readonly (string | null)[]): string {
  const n = statuses.filter((s) => s === 'RENTED').length;
  if (n === 0) return 'nenhum alugado agora';
  return n === 1 ? '1 alugado agora' : `${n} alugados agora`;
}

export interface PayoutTotals {
  rentCents: number;
  rentPayments: number;
  costsCents: number;
  finesCents: number;
  feeCents: number;
}

/** Os totais do mês somados dos carros (o back não manda um total por linha). */
export function payoutTotals(cars: readonly CarPayout[]): PayoutTotals {
  return cars.reduce<PayoutTotals>(
    (t, c) => ({
      rentCents: t.rentCents + c.rentCents,
      rentPayments: t.rentPayments + c.rentPayments,
      costsCents: t.costsCents + c.expensesCents + c.ownerFinesCents,
      finesCents: t.finesCents + c.ownerFinesCents,
      feeCents: t.feeCents + c.feeCents,
    }),
    { rentCents: 0, rentPayments: 0, costsCents: 0, finesCents: 0, feeCents: 0 },
  );
}

export function paymentsLabel(n: number): string {
  if (n <= 0) return 'nenhum pagamento';
  return n === 1 ? '1 pagamento' : `${n} pagamentos`;
}

/** Legenda do cartão Taxa no repasse do mês: a taxa do proprietário. */
export function payoutFeeDetail(p: Pick<OwnerPayoutMonth, 'feeType' | 'feeValue'>): string {
  if (p.feeType === 'PERCENT' && p.feeValue != null) return `${percentText(p.feeValue)}% do aluguel`;
  if (isFixedFee(p.feeType) && p.feeValue != null) {
    return `${formatBRL(p.feeValue)} por carro`;
  }
  return 'taxa ainda não informada';
}
