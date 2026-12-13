import { StatusChipTone } from '../components/core/status-chip/status-chip';
import { formatBRL } from '../types/dashboard.types';
import {
  CarPayout,
  Owner,
  OwnerFeeType,
  OwnerPayoutRow,
  OwnerPayoutSummary,
  PayoutFine,
  PayoutStatus,
} from '../types/owner.types';

/** Proprietários e repasse (canvas de 11/12): textos e contas da tela, sem estado. */

export type PayoutFilter = 'ALL' | PayoutStatus;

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

export function feeLabel(type: OwnerFeeType | null, value: number | null): string {
  if (!type || value == null) return 'Ainda não informada';
  if (type === 'PERCENT') return `${percentText(value)}% do aluguel`;
  return `${formatBRL(value)} por carro, por mês`;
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

/** Busca por nome ou pelos dígitos visíveis do documento mascarado. */
export function filterOwners(rows: OwnerRow[], query: string, status: PayoutFilter): OwnerRow[] {
  const needle = fold(query.trim());
  const digits = query.replace(/\D/g, '');
  return rows.filter((r) => {
    if (status !== 'ALL' && r.payout?.status !== status) return false;
    if (!needle) return true;
    if (fold(r.owner.fullName).includes(needle)) return true;
    const doc = `${r.owner.cpfMasked ?? ''}${r.owner.cnpjMasked ?? ''}`.replace(/\D/g, '');
    return digits.length >= 3 && doc.includes(digits);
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
  if (car.feeType === 'FIXED_PER_CAR_PER_MONTH') return 'Valor fixo por carro';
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
  const who =
    f.payer === 'DRIVER'
      ? `paga o motorista${f.driverName ? `: ${f.driverName}, que estava com o carro na infração` : ''}`
      : 'paga o proprietário';
  return { title, detail: `${shortDate(f.date)} · ${who}` };
}

/** "Dezembro de 2026" -> o mês em minúsculo para frases ("em dezembro"). */
export function monthWord(key: string): string {
  const names = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ];
  return names[Number(key.split('-')[1]) - 1] ?? key;
}
