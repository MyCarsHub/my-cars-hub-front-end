import { brlFromCents } from '../../../utils/fine-display';
import {
  FineLookupFrequency,
  FineLookupSettings,
  FineLookupUnavailableReason,
} from '../../../types/fine-lookup-settings.types';

/**
 * Textos da busca de multas (FEAT-0597, FEAT-0626 e FEAT-0617, canvas "Multas automáticas",
 * linha "Fase 2"), num lugar só: o cartão e as folhas dizem a mesma coisa, no vocabulário do
 * dono ("Busca de multas", "Buscar agora", "Limite de gasto"), sem sigla.
 */

export const FREQUENCY_NAME: Record<FineLookupFrequency, string> = {
  MONTHLY: 'Mensal',
  BIWEEKLY: 'Quinzenal',
  WEEKLY: 'Semanal',
};

/** De onde vêm as multas, no vocabulário do dono (FEAT-0626): sem sigla na tela. */
export const LOOKUP_SOURCE_NOTE =
  'Multas do sistema nacional. Multa de prefeitura pode demorar alguns dias.';

/** Frase do 400 FINES_LOOKUP_DISABLED, também usada quando `lookupEnabled` é falso. */
export const LOOKUP_DISABLED_NOTE =
  'A busca de multas ainda não está ligada. Quinzenal e semanal ficam disponíveis quando ela estiver.';

/** As 9 razões do billing viram 2 (FEAT-0617, critério 7). */
export const PAID_NEEDS_CARD_NOTE =
  'Quinzenal e semanal ficam disponíveis com a assinatura mensal no cartão em dia.';
export const PAID_TRIAL_NOTE = 'No teste grátis, só o mensal.';

export const AFTER_RETURN_NOTE = 'E mais uma busca uns 30 dias depois de cada devolução, sem custo.';

/** Frase de bloqueio das pagas e se ela leva à Assinatura. Gerente recebe `null` do backend. */
export function paidBlockedNote(
  reason: FineLookupUnavailableReason | null,
): { text: string; toBilling: boolean } | null {
  if (!reason) return null;
  if (reason === 'TRIAL') return { text: PAID_TRIAL_NOTE, toBilling: false };
  return { text: PAID_NEEDS_CARD_NOTE, toBilling: true };
}

/** Dica de cada opção: o total estimado do mês em reais quando há a contagem (FEAT-0616). */
export function frequencyHint(
  frequency: FineLookupFrequency,
  settings: FineLookupSettings,
  rentedLastMonth: number | null,
): string {
  if (frequency === 'MONTHLY') return 'Incluída no plano · 1 vez por mês';
  const cents = settings.priceCents[frequency];
  if (cents == null) return 'Extra por carro alugado no mês';
  if (rentedLastMonth === null) return `${brlFromCents(cents)} por carro alugado no mês`;
  return `Cerca de ${brlFromCents(cents * rentedLastMonth)} a mais por mês`;
}

/** "Conta feita com os 12 carros alugados em novembro." + a busca pós-devolução. */
export function estimateNote(rentedLastMonth: number | null, lastMonthName: string): string {
  if (rentedLastMonth === null) return AFTER_RETURN_NOTE;
  const cars = rentedLastMonth === 1 ? '1 carro alugado' : `${rentedLastMonth} carros alugados`;
  return `Conta feita com ${rentedLastMonth === 1 ? 'o' : 'os'} ${cars} em ${lastMonthName}. ${AFTER_RETURN_NOTE}`;
}

/** Linha 1 do cartão: "Mensal, em todos os carros com RENAVAM". Vale a que o job aplica. */
export function planTitle(settings: FineLookupSettings): string {
  return `${FREQUENCY_NAME[settings.effectiveFrequency]}, em todos os carros com RENAVAM`;
}

export function planHint(settings: FineLookupSettings): string {
  return settings.effectiveFrequency === 'MONTHLY' ? 'Incluída no seu plano' : 'Extra por carro alugado no mês';
}

/** "R$ 50,00 por mês" — o limite de gasto do "Buscar agora", em Avançado. */
export function capSummary(cents: number): string {
  return `Limite de gasto do Buscar agora: ${brlFromCents(cents)} por mês`;
}

/** `?limite=avancado`: "Mudar o limite" do carro abre a folha da página Multas com Avançado aberto. */
export const ADVANCED_QUERY = { limite: 'avancado' } as const;
