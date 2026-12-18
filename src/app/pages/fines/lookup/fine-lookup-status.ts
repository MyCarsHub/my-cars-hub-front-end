import { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { dayMonth } from './fine-lookup-usage-copy';

/** Sem frequência automática valendo: o mesmo texto no cartão de Multas e no Buscador. */
export const LOOKUP_OFF_LABEL = 'Sem busca automática';
export const LOOKUP_ON_LABEL = 'Ativa';

/**
 * Estado da busca automática numa fonte só, para o cartão "Busca de multas" (página Multas),
 * a página do Buscador e o cartão das Integrações não se contradizerem.
 *
 * Ligada = a frequência que o job aplica (`effectiveFrequency`) não é `NONE`. A próxima data só
 * existe ligada: `nextRunDate` da configuração e, na falta, a passada do job no uso. Desligada,
 * nenhuma data aparece, mesmo que o uso ainda traga `nextPassAt` (ele é a passada do job,
 * marcada sempre que a consulta está ligada na plataforma, com ou sem frequência escolhida).
 */
export interface FineLookupStatus {
  readonly on: boolean;
  readonly label: string;
  /** "19/12"; `null` desligada ou sem data. */
  readonly next: string | null;
}

export function fineLookupStatus(
  settings: Pick<FineLookupSettings, 'effectiveFrequency' | 'nextRunDate'>,
  usage: Pick<FineLookupUsage, 'nextPassAt'> | null,
): FineLookupStatus {
  const on = settings.effectiveFrequency !== 'NONE';
  if (!on) return { on, label: LOOKUP_OFF_LABEL, next: null };
  const at = settings.nextRunDate ?? usage?.nextPassAt ?? null;
  return { on, label: LOOKUP_ON_LABEL, next: at ? dayMonth(at) : null };
}
