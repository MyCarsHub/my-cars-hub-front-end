import type { StatusChipTone } from '../components/core/status-chip/status-chip';

/**
 * V211 — "Recorrer" (FEAT-0674/0675). Contrato de `POST/PUT /v1/fines/{fineId}/appeals`: toda
 * escrita devolve o detalhe da multa, então a tela se redesenha de uma resposta só.
 */
export type FineAppealInstance = 'DEFESA_PREVIA' | 'JARI' | 'CETRAN' | 'OTHER';
export type FineAppealResult = 'PENDING' | 'ACCEPTED' | 'REJECTED';

/** Um arquivo do recurso; baixa por `.../documents/{id}/signed-url`. */
export interface FineAppealDocument {
  id: string;
  appealId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** ISO date-time */
  createdDate: string;
}

/** Um recurso da multa, do mais antigo para o mais novo em `Fine.appeals`. */
export interface FineAppeal {
  id: string;
  fineId: string;
  /** Aberto: uma instância nova do servidor não pode quebrar a tela. */
  instance: FineAppealInstance | (string & {});
  agency: string | null;
  protocolNumber: string | null;
  /** ISO date */
  filedDate: string;
  /** ISO date */
  deadline: string | null;
  result: FineAppealResult | (string & {});
  /** ISO date; nulo enquanto aguarda. */
  resultDate: string | null;
  /** ISO date-time */
  createdDate: string;
  documents: FineAppealDocument[];
}

export type FineTimelineEventType =
  | 'INFRACTION'
  | 'REGISTERED'
  | 'RESPONSIBILITY_DECIDED'
  | 'APPEAL_FILED'
  | 'APPEAL_ACCEPTED'
  | 'APPEAL_REJECTED'
  | 'PAID'
  | 'DUE';

/** Um passo datado do histórico, do mais antigo para o mais novo em `Fine.timeline`. */
export interface FineTimelineEvent {
  type: FineTimelineEventType | (string & {});
  /** ISO date (São Paulo) */
  date: string;
  /** Origem (REGISTERED), quem assume (RESPONSIBILITY_DECIDED) ou a instância (APPEAL_*). */
  detail: string | null;
  appealId: string | null;
}

/** `POST` e `PUT /v1/fines/{fineId}/appeals[/{appealId}]`. */
export interface FineAppealRequest {
  instance: FineAppealInstance;
  /** Vazio = o órgão autuador da multa. */
  agency?: string | null;
  protocolNumber?: string | null;
  /** ISO date; nunca no futuro. */
  filedDate: string;
  /** ISO date; nunca antes de `filedDate`. */
  deadline?: string | null;
}

/** `PUT .../{appealId}/result`. */
export interface DecideFineAppealRequest {
  result: Exclude<FineAppealResult, 'PENDING'>;
  /** ISO date, entre a data do recurso e hoje. */
  resultDate: string;
}

export interface FineAppealDocumentUrl {
  url: string;
  expiresInSeconds: number;
}

export const FINE_APPEAL_INSTANCE_LABELS: Readonly<Record<FineAppealInstance, string>> = {
  DEFESA_PREVIA: 'Defesa prévia',
  JARI: 'JARI',
  CETRAN: 'CETRAN',
  OTHER: 'Outra',
};

export const FINE_APPEAL_INSTANCES: readonly FineAppealInstance[] = [
  'DEFESA_PREVIA',
  'JARI',
  'CETRAN',
  'OTHER',
];

export function appealInstanceLabel(instance: string | null | undefined): string {
  if (!instance) return '';
  return FINE_APPEAL_INSTANCE_LABELS[instance as FineAppealInstance] ?? instance;
}

const RESULT_CHIP: Readonly<Record<FineAppealResult, { label: string; tone: StatusChipTone }>> = {
  PENDING: { label: 'Aguardando', tone: 'amber' },
  ACCEPTED: { label: 'Deferido', tone: 'green' },
  REJECTED: { label: 'Indeferido', tone: 'red' },
};

/** O chip do recurso: a única cor do cartão. */
export function appealResultChip(result: string): { label: string; tone: StatusChipTone } {
  return RESULT_CHIP[result as FineAppealResult] ?? { label: result, tone: 'neutral' };
}
