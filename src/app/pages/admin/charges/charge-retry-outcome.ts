import { parseApiError } from '../../../services/api-error';
import type { AdminChargeActionResult } from '../../../types/admin-charges.types';

/**
 * What a "Tentar de novo" answered, in ONE place for the single-charge sheet and the batch:
 * - `generated`: `RETRIED`, a new charge at Asaas;
 * - `adopted`: `RETRIED` with `adoptedExisting`, the charge already existed at Asaas and was linked;
 * - `other`: any other success outcome (ALREADY_PAID, ALREADY_REFUNDED, SKIPPED), nothing generated;
 *   `message` is the server's hint or, as the server sends none, the pt-BR text of the outcome;
 * - `slow`: Asaas unavailable, or another try still in flight: try later;
 * - `error`: any other refusal; `message` is the server's own words.
 */
export type RetryOutcome = 'generated' | 'adopted' | 'other' | 'slow' | 'error';

export interface RetryOutcomeResult {
  readonly outcome: RetryOutcome;
  /** The server's hint/message for `other` and `error`; null otherwise. */
  readonly message: string | null;
}

/** The short texts the screens show for the outcomes that have one. */
export const RETRY_OUTCOME_TEXT = {
  generated: 'Gerada',
  adopted: 'Já existia no Asaas',
  slow: 'Asaas lento, tente depois',
} as const;

export const RETRY_FALLBACK_ERROR = 'Não foi possível tentar de novo.';

/**
 * Sucesso sem gerar nada, em português. O servidor manda `hint = null` no RETRY, então é ESTE
 * texto que aparece; o código cru (ALREADY_PAID…) nunca chega à tela.
 */
export const RETRY_OTHER_OUTCOME_TEXT: Readonly<Record<string, string>> = {
  ALREADY_PAID: 'Já estava paga',
  ALREADY_REFUNDED: 'Já estava estornada',
  SKIPPED: 'Não precisou',
};

/** Um desfecho de sucesso que esta tela ainda não conhece. */
export const RETRY_UNKNOWN_OUTCOME_TEXT = 'Nada foi gerado';

/** Error codes that mean "Asaas is slow, try later": unavailable, or another try in flight (120 s). */
const SLOW_CODES = new Set(['ASAAS_UNAVAILABLE', 'RETRY_IN_FLIGHT']);

export function retryResultOutcome(res: AdminChargeActionResult): RetryOutcomeResult {
  if (res.outcome === 'RETRIED') {
    return { outcome: res.adoptedExisting ? 'adopted' : 'generated', message: null };
  }
  return {
    outcome: 'other',
    message: res.hint || RETRY_OTHER_OUTCOME_TEXT[res.outcome] || RETRY_UNKNOWN_OUTCOME_TEXT,
  };
}

export function retryErrorOutcome(err: unknown): RetryOutcomeResult {
  const parsed = parseApiError(err);
  if (parsed.code && SLOW_CODES.has(parsed.code)) return { outcome: 'slow', message: null };
  return { outcome: 'error', message: parsed.message || null };
}
