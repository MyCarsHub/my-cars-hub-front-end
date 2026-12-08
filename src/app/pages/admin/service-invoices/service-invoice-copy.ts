import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import { formatBrl } from '../../../pipes/brl.pipe';
import type { ServiceInvoiceItem } from '../../../types/admin-service-invoice.types';
import { formatDayMonth, parseServerTime } from '../../../utils/server-time';

/** Endereço do Emissor Nacional de NFS-e (abre em nova aba). */
export const EMISSOR_NACIONAL_URL = 'https://www.nfse.gov.br/EmissorNacional';

/** Onde o "Ver fatura" leva: a fatura no painel da Stripe (`/invoices/{in_...}`). */
export const STRIPE_INVOICES_URL = 'https://dashboard.stripe.com/invoices';

/** Link da fatura no painel da Stripe; `null` sem o id. */
export function stripeInvoiceUrl(stripeInvoiceId: string | null | undefined): string | null {
  return stripeInvoiceId ? `${STRIPE_INVOICES_URL}/${encodeURIComponent(stripeInvoiceId)}` : null;
}

/** Teto do PDF da nota; o servidor confere de novo (tamanho e assinatura `%PDF`). */
export const MAX_PDF_BYTES = 5 * 1024 * 1024;

interface ChipStyle {
  label: string;
  tone: StatusChipTone;
}

const STATUS: Record<string, ChipStyle> = {
  PENDING: { label: 'Falta nota', tone: 'amber' },
  SAVED: { label: 'Não enviada', tone: 'blue' },
  SENT: { label: 'Enviada', tone: 'green' },
  CANCELLED: { label: 'Cancelada', tone: 'neutral' },
};

function humanize(raw: string): string {
  const spaced = raw.replace(/_/g, ' ').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Chip da situação: texto sobre fundo tingido; valor desconhecido vira rótulo neutro. */
export function statusChip(status: string | null | undefined): ChipStyle {
  if (!status) return { label: '—', tone: 'neutral' };
  return STATUS[status] ?? { label: humanize(status), tone: 'neutral' };
}

/**
 * Chip da LINHA: a fatura sem nota cujo cadastro não tem endereço diz "Falta endereço", porque
 * a nota não pode sair enquanto a locadora não completar o cadastro.
 */
export function itemChip(item: ServiceInvoiceItem): ChipStyle {
  if (item.status === 'PENDING' && item.missingAddress)
    return { label: 'Falta endereço', tone: 'amber' };
  return statusChip(item.status);
}

/** "10/11" (dia de Brasília); "—" sem data. */
export function dayMonth(value: string | null | undefined): string {
  return formatDayMonth(parseServerTime(value));
}

/** "manual" / "pelo Stripe": de onde a nota veio. */
export function sourceLabel(source: string | null | undefined): string {
  if (source === 'STRIPE_APP') return 'pelo Stripe';
  return 'manual';
}

/** Coluna "Plano ou nota": o número da nota quando já existe, senão o plano. */
export function planOrNote(item: ServiceInvoiceItem): string {
  if (item.status !== 'PENDING' && item.noteNumber) return `nº ${item.noteNumber}`;
  return item.planName || '—';
}

/** Linha de apoio sob o nome da empresa: "Fatura de 10/11 · Pro · CNPJ" ou "… · nº 13 · manual". */
export function rowDetail(item: ServiceInvoiceItem): string {
  const parts = [`Fatura de ${dayMonth(item.paidAt)}`];
  if (item.status === 'PENDING') {
    if (item.planName) parts.push(item.planName);
    if (item.documentType) parts.push(item.documentType);
  } else {
    if (item.noteNumber) parts.push(`nº ${item.noteNumber}`);
    parts.push(sourceLabel(item.source));
  }
  return parts.join(' · ');
}

/** Valor como o Emissor pede no campo: "149,90", sem "R$". */
export function emissorAmount(cents: number): string {
  return formatBrl(cents)
    .replace(/^-?R\$\s?/u, '')
    .replace(/\s/gu, '')
    .trim();
}

/** "84 KB" / "1,2 MB". */
export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

/**
 * Primeira barreira do arquivo, só para avisar cedo. A palavra final é do servidor, que lê os
 * primeiros bytes (`%PDF`) e o tamanho.
 */
export function pdfProblem(file: File): string | null {
  const looksPdf = file.type === 'application/pdf' || /\.pdf$/iu.test(file.name);
  if (!looksPdf) return 'Escolha o PDF da nota (arquivo .pdf).';
  if (file.size === 0) return 'O arquivo está vazio.';
  if (file.size > MAX_PDF_BYTES)
    return 'O PDF passa de 5 MB. Baixe de novo no Emissor e tente outra vez.';
  return null;
}
