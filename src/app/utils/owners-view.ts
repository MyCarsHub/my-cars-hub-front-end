import { StatusChipTone } from '../components/core/status-chip/status-chip';
import { formatBRL } from '../types/dashboard.types';
import {
  Owner,
  OwnerPayoutRow,
  OwnerFeeType,
  OwnerMonthStatus,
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

/** O extrato manda um documento só, já mascarado pelo back: a barra só existe no CNPJ. */
export function documentKind(masked: string): 'CPF' | 'CNPJ' {
  return masked.includes('/') ? 'CNPJ' : 'CPF';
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

/** Cor do status só no chip: âmbar falta, azul parte já foi, verde feito (como na área do proprietário). */
export function payoutChip(status: OwnerMonthStatus): { tone: StatusChipTone; label: string } {
  if (status === 'PAID') return { tone: 'green', label: 'Repassado' };
  if (status === 'PARTIAL') return { tone: 'blue', label: 'Pago em parte' };
  if (status === 'NOT_RECEIVED') return { tone: 'neutral', label: 'Sem repasse' };
  return { tone: 'amber', label: 'A repassar' };
}

/** O valor do mês: o que foi pago nele, com `openLine` ao lado; sem marca, ou num back anterior, o total. */
export function monthCents(p: Pick<OwnerPayoutRow, 'totalCents' | 'paidAmountCents' | 'periods'>): number {
  // O zero do back também quer dizer "sem marca": quem diz que houve uma é o período.
  const marked = (p.periods ?? []).some((period) => period.paidAmountCents != null);
  return marked ? (p.paidAmountCents ?? p.totalCents) : p.totalCents;
}

/** "falta R$ 1.200,00": o que falta, como o back diz, só quando parte do mês já foi repassada. */
export function openLine(p: Pick<OwnerPayoutRow, 'status' | 'openCents' | 'toPayCents'> | null): string | null {
  const cents = p?.toPayCents ?? p?.openCents ?? 0;
  return p?.status === 'PARTIAL' && cents > 0 ? `falta ${formatBRL(cents)}` : null;
}

/** "Falta repassar" inclui o mês parcial: ainda há período a pagar. */
function matchesPayout(status: OwnerMonthStatus | undefined, filter: PayoutStatus): boolean {
  return filter === 'PENDING' ? status === 'PENDING' || status === 'PARTIAL' : status === filter;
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
    } else if (status !== 'ALL' && !matchesPayout(r.payout?.status, status)) return false;
    return !needle || fold(r.owner.fullName).includes(needle);
  });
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
