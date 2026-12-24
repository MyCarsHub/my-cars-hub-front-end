/**
 * Janelas de vencimento. `expiringInDays` já implica ACTIVE no backend e é
 * mutuamente exclusivo com `status` — a UI zera um ao usar o outro.
 */
export const EXPIRING_OPTIONS = [
  { value: '', label: 'Vencimento: Todos' },
  { value: '30', label: 'Vence em 30 dias' },
  { value: '15', label: 'Vence em 15 dias' },
  { value: '7', label: 'Vence em 7 dias' },
] as const;

export type ExpiringWindow = (typeof EXPIRING_OPTIONS)[number]['value'];

export const INSURANCE_SORT_OPTIONS = [
  { value: 'created_desc', label: 'Cadastro (recente)' },
  { value: 'created_asc', label: 'Cadastro (antigo)' },
  { value: 'end_date_asc', label: 'Vencimento (mais próximo)' },
  { value: 'end_date_desc', label: 'Vencimento (mais distante)' },
] as const;

/** Janela do KPI "Vencem em breve" e do chip âmbar: a mesma da opção mais larga do filtro. */
export const EXPIRING_SOON_DAYS = 30;
/** Abaixo disto o vencimento é urgente: chip vermelho e linha tingida de vermelho. */
export const EXPIRING_URGENT_DAYS = 7;
