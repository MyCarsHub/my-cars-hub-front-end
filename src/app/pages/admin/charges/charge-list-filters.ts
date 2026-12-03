import type { AdminChargeSort, AdminChargeTab } from '../../../types/admin-charges.types';

/** Atalhos do select "Vencimento". `''` = qualquer data; `CUSTOM` abre De / Até. */
export type ChargeDuePreset = '' | 'TODAY' | 'NEXT_7_DAYS' | 'THIS_MONTH' | 'CUSTOM';

export interface ChargeOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
}

/** Situação: os mesmos rótulos dos chips da lista. */
export const CHARGE_STATUS_OPTIONS: readonly ChargeOption[] = [
  { value: 'FAILED', label: 'Falhou' },
  { value: 'PAST_DUE', label: 'Atrasada' },
  { value: 'PENDING', label: 'Pendente' },
  { value: 'RENEGOTIATED', label: 'Renegociada' },
];

export const CHARGE_DUE_OPTIONS: readonly ChargeOption<Exclude<ChargeDuePreset, ''>>[] = [
  { value: 'TODAY', label: 'Hoje' },
  { value: 'NEXT_7_DAYS', label: 'Próximos 7 dias' },
  { value: 'THIS_MONTH', label: 'Este mês' },
  { value: 'CUSTOM', label: 'Escolher datas' },
];

/** O select "Ordenar" (como o de Meus aluguéis do motorista): cada campo nos dois sentidos. */
export const CHARGE_SORT_OPTIONS: readonly ChargeOption<AdminChargeSort>[] = [
  { value: 'DUE_ASC', label: 'Vencimento, mais cedo primeiro' },
  { value: 'DUE_DESC', label: 'Vencimento, mais tarde primeiro' },
  { value: 'AMOUNT_DESC', label: 'Valor, maior primeiro' },
  { value: 'AMOUNT_ASC', label: 'Valor, menor primeiro' },
  { value: 'COMPANY_ASC', label: 'Empresa, A a Z' },
  { value: 'COMPANY_DESC', label: 'Empresa, Z a A' },
  { value: 'KIND_ASC', label: 'Tipo, A a Z' },
  { value: 'KIND_DESC', label: 'Tipo, Z a A' },
  { value: 'STATUS_ASC', label: 'Situação, A a Z' },
  { value: 'STATUS_DESC', label: 'Situação, Z a A' },
];

/**
 * Sem `sort` o servidor usa a ordem padrão da aba (AdminChargeSort.defaultFor): Com falha = a mais
 * tarde primeiro (é a que ainda pode estar no prazo); Atrasadas = a mais cedo primeiro.
 */
export function defaultSortLabel(tab: AdminChargeTab): string {
  const value: AdminChargeSort = tab === 'FAILED' ? 'DUE_DESC' : 'DUE_ASC';
  const label = CHARGE_SORT_OPTIONS.find((o) => o.value === value)?.label ?? '';
  return `${label} (padrão)`;
}

/** `yyyy-MM-dd` + n dias (conta no calendário, sem fuso: a data já é a de São Paulo). */
export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Primeiro e último dia do mês de `iso`. */
export function monthBoundsIso(iso: string): { from: string; to: string } {
  const [y, m] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` };
}

/**
 * O intervalo de vencimento (inclusivo) que o atalho pede, a partir de HOJE em São Paulo.
 * "Próximos 7 dias" = de hoje até hoje + 7. `CUSTOM` devolve o que o admin escolheu.
 */
export function dueRange(
  preset: ChargeDuePreset,
  today: string,
  custom: { from: string; to: string },
): { dueFrom: string | null; dueTo: string | null } {
  switch (preset) {
    case 'TODAY':
      return { dueFrom: today, dueTo: today };
    case 'NEXT_7_DAYS':
      return { dueFrom: today, dueTo: addDaysIso(today, 7) };
    case 'THIS_MONTH': {
      const { from, to } = monthBoundsIso(today);
      return { dueFrom: from, dueTo: to };
    }
    case 'CUSTOM':
      return { dueFrom: custom.from || null, dueTo: custom.to || null };
    default:
      return { dueFrom: null, dueTo: null };
  }
}
