import { SignatureStatus } from '../../../types/rental.types';

/** Teto de upload do cliente. O texto da tela sai daqui: um número só, nunca escrito à mão. */
export const MAX_CONTRACT_BYTES = 20 * 1024 * 1024;
export const MAX_CONTRACT_LABEL = `${MAX_CONTRACT_BYTES / (1024 * 1024)} MB`;

const PDF_MIME = 'application/pdf';
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** O que o seletor de arquivo aceita. */
export const CONTRACT_ACCEPT = `.pdf,.docx,${PDF_MIME},${DOCX_MIME}`;

/**
 * Content-Type que o backend espera, decidido pelo arquivo escolhido. Alguns
 * browsers/SOs entregam `File.type` vazio pra .docx, então a extensão é o
 * fallback. `null` = formato não suportado.
 */
export function contractMimeOf(file: File): string | null {
  if (file.type === PDF_MIME || file.type === DOCX_MIME) return file.type;
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) return PDF_MIME;
  if (name.endsWith('.docx')) return DOCX_MIME;
  return null;
}

/**
 * Assinatura de um PDF (`%PDF-`), a ÚNICA autoridade sobre o formato do arquivo.
 *
 * O `mimeType` da linha só pode mentir nas linhas LEGADAS. Desde o FIX-0771 o
 * webhook do Autentique (`AutentiqueWebhookService`) grava o PDF assinado num objeto
 * `.pdf` e atualiza `mime_type`. Antes dele, o backend sobrescrevia o MESMO objeto
 * `.docx` do storage com o PDF assinado e nunca atualizava `mime_type`: um contrato
 * AUTO assinado nessa época se declara DOCX pra sempre, e essas linhas continuam no
 * banco. Decidir pelo MIME jogaria bytes de PDF num parser de DOCX e quebraria
 * justamente o contrato ASSINADO, que é o mais importante de conseguir abrir. Por
 * isso os bytes continuam sendo a autoridade, mesmo para as linhas novas.
 */
export const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];

/** `true` quando os primeiros bytes do arquivo são `%PDF-`. */
export function isPdfBytes(head: Uint8Array): boolean {
  return PDF_MAGIC.every((byte, index) => head[index] === byte);
}

export function contractSizeLabel(bytes: number | null): string {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface SignatureBadge {
  readonly label: string;
  readonly chip: string;
}

const SIGNATURE_BADGE: Record<Exclude<SignatureStatus, 'NOT_REQUIRED'>, SignatureBadge> = {
  PENDING: {
    label: 'Aguardando assinatura',
    chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200',
  },
  SIGNED: {
    label: 'Assinado',
    chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
  },
  REFUSED: {
    label: 'Recusado',
    chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200',
  },
  EXPIRED: { label: 'Expirado', chip: 'bg-surface-strong text-fg-soft' },
};

export function signatureBadgeOf(status: SignatureStatus | null): SignatureBadge | null {
  return !status || status === 'NOT_REQUIRED' ? null : SIGNATURE_BADGE[status];
}
