import { estimateVehicles, frequencyPriceHint, vehiclesLabel } from './fine-lookup-pricing-copy';
import { scheduleName } from './fine-lookup-schedule';
import {
  FineLookupEffectiveFrequency,
  FineLookupFrequency,
  FineLookupSettings,
  FineLookupUnavailableReason,
} from '../../../types/fine-lookup-settings.types';

/**
 * Textos da busca de multas (FEAT-0597, FEAT-0626 e FEAT-0617, canvas "Multas automáticas",
 * linha "Fase 2"), num lugar só: o cartão e as folhas dizem a mesma coisa, no vocabulário do
 * dono ("Busca de multas", "Buscar agora", "Limite de gasto"), sem sigla.
 */

export const FREQUENCY_NAME: Record<FineLookupEffectiveFrequency, string> = {
  NONE: 'Sem busca automática',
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
  'A busca de multas fica disponível com a assinatura mensal no cartão em dia.';
export const PAID_TRIAL_NOTE = 'No teste grátis ainda não há busca de multas.';

/** Nota da opção que desliga a busca automática. */
export const NONE_NOTE = 'Nenhuma cobrança automática a partir de agora';

export const AFTER_RETURN_NOTE = 'Tem também a conferência uns 30 dias depois de cada devolução.';

/** Frase de bloqueio das pagas e se ela leva à Assinatura. Gerente recebe `null` do backend. */
export function paidBlockedNote(
  reason: FineLookupUnavailableReason | null,
): { text: string; toBilling: boolean } | null {
  if (!reason) return null;
  if (reason === 'TRIAL') return { text: PAID_TRIAL_NOTE, toBilling: false };
  return { text: PAID_NEEDS_CARD_NOTE, toBilling: true };
}

/** Dica de cada opção: preço por veículo e total da frota por mês (nunca o preço solto). */
export function frequencyHint(
  frequency: FineLookupEffectiveFrequency,
  settings: FineLookupSettings,
): string {
  if (frequency === 'NONE') return NONE_NOTE;
  return frequencyPriceHint(settings, frequency);
}

/** Nota sob as opções: quantos veículos entram na conta. */
export function estimateNote(settings: FineLookupSettings): string {
  const n = estimateVehicles(settings);
  if (n === null) return AFTER_RETURN_NOTE;
  return `Conta feita com ${vehiclesLabel(n)}. ${AFTER_RETURN_NOTE}`;
}

/**
 * Linha 1 do cartão: "Mensal, todo dia 2, nos carros alugados no mês". Vale a que o job
 * aplica; o "quando" entra quando o servidor já o tem (`fine-lookup-schedule.ts`). A busca
 * agendada só confere o carro que rodou no mês (a regra `RAN_VEHICLES` do backend).
 */
export function planTitle(settings: FineLookupSettings): string {
  if (settings.effectiveFrequency === 'NONE') return 'Sem busca automática';
  return `${scheduleName(settings)}, nos carros alugados no mês`;
}

/**
 * `?limite=avancado`: "Mudar o limite" do carro abre a folha da página Multas com o foco no
 * limite (o valor do parâmetro ficou do tempo do "Avançado"; links antigos seguem valendo).
 */
export const ADVANCED_QUERY = { limite: 'avancado' } as const;

/** `/multas?buscar=ligar`: os convites das outras telas abrem a folha de ligar. */
export const TURN_ON_QUERY = { buscar: 'ligar' } as const;
