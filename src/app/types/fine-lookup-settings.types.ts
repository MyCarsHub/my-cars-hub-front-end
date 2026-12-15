/**
 * Consulta automática de multas da empresa corrente (FEAT-0594):
 * `GET`/`PUT /v1/companies/current/fine-lookup-settings`.
 *
 * Leitura de OWNER e MANAGER; escrita só do OWNER (403 para os outros). Os preços vêm do
 * billing na resposta (`priceCents`): a tela não guarda preço nenhum.
 */

/** Mensal é o incluso; quinzenal e semanal são extras pagos por carro que rodou no mês. */
export type FineLookupFrequency = 'MONTHLY' | 'BIWEEKLY' | 'WEEKLY';

/**
 * Por que a frequência paga não pode ser escolhida agora (motivo do billing). Chega só para o
 * OWNER; para o MANAGER, e quando pode, vem `null`.
 */
export type FineLookupUnavailableReason =
  | 'NO_SUBSCRIPTION'
  | 'TRIAL'
  | 'PARTNER'
  | 'NOT_STRIPE'
  | 'NOT_MONTHLY'
  | 'PAST_DUE'
  | 'CANCELED'
  | 'CANCELING'
  | 'NOT_LINKED';

export interface FineLookupSettings {
  /** A escolhida e gravada. */
  frequency: FineLookupFrequency;
  /** A que o job aplica hoje: a escolhida, ou MONTHLY quando os extras pagos estão indisponíveis. */
  effectiveFrequency: FineLookupFrequency;
  /** Teto mensal da consulta avulsa, em centavos. */
  manualCapCents: number;
  /** Maior teto aceito, em centavos. */
  manualCapMaxCents: number;
  /** Quinzenal e semanal podem ser escolhidas agora. */
  paidFrequenciesAvailable: boolean;
  unavailableReason: FineLookupUnavailableReason | null;
  /** A consulta automática está ligada na plataforma; desligada, nenhuma consulta sai. */
  lookupEnabled: boolean;
  /** Preço por carro conferido (`BIWEEKLY`, `WEEKLY`) e por consulta avulsa (`MANUAL`). */
  priceCents: Partial<Record<'BIWEEKLY' | 'WEEKLY' | 'MANUAL', number>>;
  /** Dia do mês da busca mensal (1 a 28); `null` fora do MONTHLY ou ainda sem escolha. */
  dayOfMonth: number | null;
  /** Dia da semana ISO (1 = segunda … 7 = domingo) do quinzenal e do semanal; `null` no mensal. */
  weekday: number | null;
  /** `yyyy-MM-dd`: a próxima busca automática com a escolha gravada; `null` com a busca desligada. */
  nextRunDate: string | null;
}

/**
 * `PUT`: frequência, quando e teto juntos (não há edição parcial). O campo que a frequência
 * pede vai preenchido e o outro `null`; faltando, o backend devolve 400 com a frase em pt-BR.
 */
export interface FineLookupSettingsUpdate {
  frequency: FineLookupFrequency;
  manualCapCents: number;
  dayOfMonth: number | null;
  weekday: number | null;
}

/** Códigos do 400 do `PUT` (campo `frequency`). */
export const FINES_PAID_FREQUENCY_UNAVAILABLE = 'FINES_PAID_FREQUENCY_UNAVAILABLE';
export const FINES_LOOKUP_DISABLED = 'FINES_LOOKUP_DISABLED';
