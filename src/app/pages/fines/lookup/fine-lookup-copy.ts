import { brlFromCents } from '../../../utils/fine-display';
import {
  FineLookupFrequency,
  FineLookupSettings,
  FineLookupUnavailableReason,
} from '../../../types/fine-lookup-settings.types';

/**
 * FEAT-0597 — textos da consulta automática de multas (canvas "Multas automáticas",
 * pranchas 1, 2 e 4), num lugar só: o cartão e a folha dizem a mesma coisa.
 */

export const FREQUENCY_NAME: Record<FineLookupFrequency, string> = {
  MONTHLY: 'Mensal',
  BIWEEKLY: 'Quinzenal',
  WEEKLY: 'Semanal',
};

/** De onde vêm as multas: a mesma frase do canvas, sob o cartão. */
export const LOOKUP_SOURCE_NOTE =
  'Multas da base nacional (SERPRO). Multa de prefeitura pode levar alguns dias para aparecer lá.';

/** Frase do 400 FINES_LOOKUP_DISABLED, também usada quando `lookupEnabled` é falso. */
export const LOOKUP_DISABLED_NOTE =
  'A consulta automática de multas ainda não está ligada. A frequência paga fica disponível quando ela estiver.';

/** Motivo do billing, só para o dono (o gerente recebe `null` do backend). */
const REASON_TEXT: Record<FineLookupUnavailableReason, string> = {
  NO_SUBSCRIPTION: 'Quinzenal e semanal só com uma assinatura ativa.',
  TRIAL: 'Durante o teste grátis só a consulta mensal está disponível.',
  PARTNER: 'No plano de parceiro só a consulta mensal está disponível.',
  NOT_STRIPE: 'Quinzenal e semanal só com a assinatura paga no cartão.',
  NOT_MONTHLY: 'Quinzenal e semanal só com a assinatura mensal.',
  PAST_DUE: 'A assinatura está em atraso. Regularize em Assinatura para escolher quinzenal ou semanal.',
  CANCELED: 'A assinatura não está ativa. Quinzenal e semanal voltam com ela ativa.',
  CANCELING: 'A assinatura está marcada para cancelar. Quinzenal e semanal voltam se ela continuar.',
  NOT_LINKED: 'A assinatura ainda não está ligada ao cartão. Quinzenal e semanal ficam disponíveis depois.',
};

export function unavailableReasonText(reason: FineLookupUnavailableReason | null): string | null {
  return reason ? (REASON_TEXT[reason] ?? null) : null;
}

/** "+ R$ 2,90 por carro que rodou no mês" ou "Incluso no plano · 1 vez por mês". */
export function frequencyHint(frequency: FineLookupFrequency, settings: FineLookupSettings): string {
  if (frequency === 'MONTHLY') return 'Incluso no plano · 1 vez por mês';
  const cents = settings.priceCents[frequency];
  return cents == null ? 'Extra por carro que rodou no mês' : `+ ${brlFromCents(cents)} por carro que rodou no mês`;
}

/**
 * Subtítulo da linha Frequência no cartão. Quando a escolhida é paga e o extra está
 * indisponível, o job aplica o mensal: a tela diz as duas coisas, sem prometer quando a paga
 * volta (gravar de novo com as pagas apagadas troca a escolha por Mensal).
 */
export function frequencySummary(settings: FineLookupSettings): string {
  const effective = FREQUENCY_NAME[settings.effectiveFrequency];
  const suffix = settings.effectiveFrequency === 'MONTHLY' ? `${effective}, incluso no plano` : effective;
  if (settings.frequency === settings.effectiveFrequency) return suffix;
  return `${suffix} · ${FREQUENCY_NAME[settings.frequency]} escolhida, indisponível agora`;
}

/** "R$ 50,00 por mês" — o teto das consultas avulsas. */
export function capSummary(settings: FineLookupSettings): string {
  return `${brlFromCents(settings.manualCapCents)} por mês`;
}
