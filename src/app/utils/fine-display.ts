import { FineLinkedFields, FineRentalSummary } from '../types/fine.types';

/**
 * FEAT-0596 — textos da multa ligada (origem e aluguel), num lugar só: a lista, o detalhe,
 * o formulário e as seções do aluguel e do motorista dizem a mesma coisa.
 */

/** A multa veio de um provedor (consulta automática), não do cadastro à mão. */
export function isAutoFine(fine: Pick<FineLinkedFields, 'source'>): boolean {
  const source = fine.source;
  return !!source && source !== 'MANUAL';
}

/**
 * O órgão autuador como a busca gravou em `issuingAgency`: às vezes o nome ("DETRAN-SP"), às
 * vezes só o código numérico ("126200"). Só dígitos = código; a tela nunca inventa o nome.
 */
export type FineAgency = { readonly kind: 'name' | 'code'; readonly text: string };

export function fineAgency(raw: string | null | undefined): FineAgency | null {
  const text = raw?.trim() ?? '';
  if (!text) return null;
  return { kind: /^\d+$/.test(text) ? 'code' : 'name', text };
}

/** "DETRAN-SP" ou "Órgão (código) 126200"; vazio sem órgão. */
export function fineAgencyText(raw: string | null | undefined): string {
  const agency = fineAgency(raw);
  if (!agency) return '';
  return agency.kind === 'code' ? `Órgão (código) ${agency.text}` : agency.text;
}

/** "Busca de multas" ou "Cadastro manual" (vocabulário do dono, FEAT-0617). */
export function fineSourceLabel(fine: Pick<FineLinkedFields, 'source'>): string {
  return isAutoFine(fine) ? 'Busca de multas' : 'Cadastro manual';
}

/**
 * De onde o provedor tirou a multa. Direct Data consulta o sistema nacional; um
 * provedor ainda sem rótulo aparece pelo id, para a tela não mentir a fonte.
 */
export function fineProviderBase(source: string | null | undefined): string {
  if (source === 'DIRECTD') return 'sistema nacional';
  return source ?? '';
}

/** "28/11 a 12/12": o período do aluguel, sem o ano (é o mesmo da multa quase sempre). */
export function rentalPeriodLabel(rental: Pick<FineRentalSummary, 'startDate' | 'endDate'>): string {
  return `${shortDate(rental.startDate)} a ${shortDate(rental.endDate)}`;
}

/** "02/12" a partir de uma data ISO (yyyy-MM-dd ou date-time), sem fuso no meio. */
export function shortDate(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return '—';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** "02/12/2026" a partir de uma data ISO, sem fuso no meio. */
export function fullDate(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return '—';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** "02/12/2026 · 14:37" a partir de um date-time ISO local (LocalDateTime do servidor). */
export function dateTimeLabel(iso: string | null | undefined): string {
  if (!iso || iso.length < 16) return fullDate(iso);
  return `${fullDate(iso)} · ${iso.slice(11, 16)}`;
}

/** R$ a partir de centavos. */
export function brlFromCents(cents: number | null | undefined): string {
  if (cents == null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}
