import { MAX_DOCUMENT_BYTES, MAX_DOCUMENT_LABEL } from '../components/documents/document-file-rules';
import {
  Reimbursement,
  ReimbursementKind,
  ReimbursementRequest,
} from '../types/owner-period.types';
import { formatPtBrMoney, parsePtBrMoneyCents } from './ptbr-number';

/** Reembolso ao proprietário: o formulário sem estado (rascunho, validação e payload). */

export const REIMBURSEMENT_KINDS: readonly { value: ReimbursementKind; label: string }[] = [
  { value: 'TOLL', label: 'Pedágio' },
  { value: 'FUEL', label: 'Combustível' },
  { value: 'WASH', label: 'Lavagem' },
  { value: 'PARKING', label: 'Estacionamento' },
  { value: 'OTHER', label: 'Outro' },
];

export function kindLabel(kind: ReimbursementKind | string): string {
  return REIMBURSEMENT_KINDS.find((k) => k.value === kind)?.label ?? 'Despesa';
}

/** Limites do back (`ReimbursementRequestDto`). O do anexo é o de todo documento. */
export const REIMBURSEMENT_LIMITS = {
  description: 300,
  plaza: 120,
  provider: 120,
  maxCents: 10_000_000_000,
} as const;

export const ATTACHMENT_ACCEPT =
  'application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif';

/** A dica dos anexos do repasse e do reembolso, com o teto de verdade. */
export const ATTACHMENT_HINT = `PDF ou foto, até ${MAX_DOCUMENT_LABEL}`;

export interface ReimbursementDraft {
  vehicleId: string;
  kind: ReimbursementKind;
  /** `yyyy-MM-dd`. */
  date: string;
  /** `HH:mm`. */
  time: string;
  description: string;
  plaza: string;
  provider: string;
  /** Texto pt-BR do campo de dinheiro ("12,40"). */
  amount: string;
}

export type ReimbursementField = keyof ReimbursementDraft;
export type ReimbursementErrors = Partial<Record<ReimbursementField, string>>;

export function emptyDraft(vehicleId: string, today: string): ReimbursementDraft {
  return {
    vehicleId,
    kind: 'TOLL',
    date: today,
    time: '',
    description: '',
    plaza: '',
    provider: '',
    amount: '',
  };
}

export function draftFrom(
  r: Pick<
    Reimbursement,
    'vehicleId' | 'kind' | 'occurredAt' | 'description' | 'plaza' | 'provider' | 'amountCents'
  >,
): ReimbursementDraft {
  return {
    vehicleId: r.vehicleId,
    kind: r.kind,
    date: r.occurredAt.slice(0, 10),
    time: r.occurredAt.length > 10 ? r.occurredAt.slice(11, 16) : '',
    description: r.description ?? '',
    plaza: r.plaza ?? '',
    provider: r.provider ?? '',
    amount: formatPtBrMoney(r.amountCents),
  };
}

/** Mensagens em português; vazio = válido. `today` em `yyyy-MM-dd` (São Paulo). */
export function validateReimbursement(d: ReimbursementDraft, today: string): ReimbursementErrors {
  const errors: ReimbursementErrors = {};
  if (!d.vehicleId) errors.vehicleId = 'Escolha o carro.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) errors.date = 'Informe a data.';
  else if (d.date > today) errors.date = 'A data não pode ser no futuro.';
  if (d.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)) errors.time = 'Hora inválida.';
  const amount = parsePtBrMoneyCents(d.amount);
  if (!d.amount.trim()) errors.amount = 'Informe o valor.';
  else if (amount.scaled === null) errors.amount = 'Valor inválido. Use o formato 12,40.';
  else if (amount.scaled <= 0) errors.amount = 'O valor precisa ser maior que zero.';
  else if (amount.scaled > REIMBURSEMENT_LIMITS.maxCents) errors.amount = 'Valor alto demais.';
  if (d.description.trim().length > REIMBURSEMENT_LIMITS.description) {
    errors.description = `Até ${REIMBURSEMENT_LIMITS.description} caracteres.`;
  }
  if (d.plaza.trim().length > REIMBURSEMENT_LIMITS.plaza) {
    errors.plaza = `Até ${REIMBURSEMENT_LIMITS.plaza} caracteres.`;
  }
  if (d.provider.trim().length > REIMBURSEMENT_LIMITS.provider) {
    errors.provider = `Até ${REIMBURSEMENT_LIMITS.provider} caracteres.`;
  }
  return errors;
}

/** `null` quando o arquivo serve; senão a mensagem (mesmas regras do back). */
export function attachmentError(file: Pick<File, 'type' | 'size'>): string | null {
  if (!ATTACHMENT_ACCEPT.split(',').includes(file.type)) {
    return 'Formato inválido. Envie PDF, JPG, PNG, WebP ou HEIC.';
  }
  if (file.size > MAX_DOCUMENT_BYTES) return `Arquivo acima de ${MAX_DOCUMENT_LABEL}.`;
  return null;
}

/**
 * O payload do back. Descrição é obrigatória lá; quando a pessoa não escreve, vai o tipo com
 * a praça ("Pedágio · Itapevi"). Hora vazia = meio-dia, para a data não escorregar de dia.
 */
export function toReimbursementRequest(d: ReimbursementDraft): ReimbursementRequest {
  const plaza = d.plaza.trim();
  const provider = d.provider.trim();
  const description =
    d.description.trim() || [kindLabel(d.kind), plaza].filter(Boolean).join(' · ');
  return {
    vehicleId: d.vehicleId,
    kind: d.kind,
    occurredAt: `${d.date}T${d.time || '12:00'}:00`,
    description,
    plaza: plaza || null,
    provider: provider || null,
    amountCents: parsePtBrMoneyCents(d.amount).scaled ?? 0,
  };
}

/** A praça e a concessionária numa linha ("Itapevi · CCR ViaOeste"). */
export function placeLine(r: { plaza: string | null; provider: string | null }): string {
  return [r.plaza, r.provider].filter(Boolean).join(' · ');
}
