import type { Fine } from '../../../types/fine.types';
import {
  FineAppeal,
  FineAppealDocument,
  appealInstanceLabel,
} from '../../../types/fine-appeal.types';
import { shortDate } from '../../../utils/fine-display';

/** O teto do servidor para um arquivo do recurso (`FineAppealFileValidator.MAX_BYTES`). */
export const APPEAL_MAX_BYTES = 20 * 1024 * 1024;
export const APPEAL_MAX_LABEL = '20MB';

/** 409 ao registrar: já existe um recurso aguardando a resposta do órgão. */
export const FINE_APPEAL_IN_PROGRESS = 'Já existe um recurso em andamento.';

/** O campo das folhas do recurso: 16px, alvo de 48px, sem cor fora dos tokens. */
export const APPEAL_FIELD_CLASS =
  'block w-full min-h-12 bg-surface-muted border border-edge-field rounded-xl px-4 py-3 text-base text-fg-body ' +
  'focus:outline-none focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors ' +
  'next:rounded-field next:bg-[var(--field-fill,var(--color-surface-muted))]';

/** A multa com um arquivo novo no recurso: o upload devolve só o arquivo. */
export function withAppealDocument(fine: Fine, appealId: string, doc: FineAppealDocument): Fine {
  return {
    ...fine,
    appeals: (fine.appeals ?? []).map((a) =>
      a.id === appealId ? { ...a, documents: [...a.documents, doc] } : a,
    ),
  };
}

/** O recurso que ainda espera a resposta do órgão; o servidor permite um por vez. */
export function pendingAppeal(fine: Fine): FineAppeal | null {
  return (fine.appeals ?? []).find((a) => a.result === 'PENDING') ?? null;
}

/** Recorrer: multa não cancelada e sem outro recurso aguardando (as mesmas regras do servidor). */
export function canFileAppeal(fine: Fine): boolean {
  return fine.status !== 'CANCELED' && pendingAppeal(fine) === null;
}

/** "JARI · DETRAN-SP": a instância e, se houver, o órgão. */
export function appealTitle(appeal: FineAppeal): string {
  return [appealInstanceLabel(appeal.instance), appeal.agency].filter(Boolean).join(' · ');
}

/** "Registrado em 15/12 · protocolo 2026/118734 · prazo 30/12". */
export function appealFacts(appeal: FineAppeal): string {
  const parts = [`Registrado em ${shortDate(appeal.filedDate)}`];
  if (appeal.protocolNumber) parts.push(`protocolo ${appeal.protocolNumber}`);
  if (appeal.result === 'PENDING' && appeal.deadline) parts.push(`prazo ${shortDate(appeal.deadline)}`);
  if (appeal.resultDate) parts.push(`resposta em ${shortDate(appeal.resultDate)}`);
  return parts.join(' · ');
}

/** Status de ajuste em que o motorista já pagou. */
const CHARGE_PAID = 'PAID';

export interface AppealChargeNotice {
  readonly chargeId: string;
  readonly text: string;
}

/**
 * Recurso deferido com cobrança ao motorista viva ou paga (`driverChargeAttention`). O servidor
 * não cancela nem estorna (fluxo do Asaas): a tela avisa e leva à cobrança.
 */
export function appealChargeNotice(fine: Fine): AppealChargeNotice | null {
  const a = fine.driverChargeAttention;
  if (!a) return null;
  return {
    chargeId: a.chargeId,
    text:
      a.status === CHARGE_PAID
        ? 'O motorista já pagou esta multa; avalie o estorno em Ajustes.'
        : 'A cobrança ao motorista continua aberta; cancele em Ajustes.',
  };
}
