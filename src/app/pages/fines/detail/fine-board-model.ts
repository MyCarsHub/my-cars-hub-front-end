import type { IconName } from '../../../components/core/icon/icon-set';
import type { PaintedTone } from '../../../components/core/painted-card/painted-card';
import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import type { Fine } from '../../../types/fine.types';
import { formatPersonName } from '../../../utils/display-format';
import { brlFromCents, fullDate, shortDate } from '../../../utils/fine-display';
import { fineRowStatus } from '../fine-row';
import { driverChargeRow, isChargeIssuing } from '../responsibility/fine-responsibility';
import {
  FineNextAction,
  FineTimelineStep,
  FineWhoPaysTile,
  fineNextStep,
  fineTimeline,
  fineWhoPaysTile,
} from './fine-detail-model';

/** O detalhe da multa no visual novo: as mesmas regras de `fine-detail-model`, com as palavras do desenho. */

/** Paga ou cancelada: não há mais o que decidir nem cobrar. */
function isClosed(fine: Fine): boolean {
  return fine.status === 'PAID' || fine.status === 'CANCELED';
}

/** O chip do título, o mesmo da lista. Multa encerrada diz como terminou, mesmo sem quem paga. */
export function fineBoardStatus(fine: Fine, today: string): { label: string; tone: StatusChipTone } {
  const pending = !!fine.responsibilityPending && !isClosed(fine);
  return fineRowStatus({ ...fine, responsibilityPending: pending }, today);
}

export interface FineHeroView {
  readonly tone: PaintedTone;
  readonly label: string;
  readonly big: string;
  readonly line: string;
  readonly action: FineNextAction | null;
  readonly button: string;
  readonly icon: IconName;
}

const ACTION_ICON: Record<FineNextAction, IconName> = {
  decide: 'user',
  charge: 'money',
  'open-charge': 'receipt',
  pay: 'check',
};

/** "Vence em 28/12" ou "Venceu em 17/12". */
function dueLine(dueDate: string, today: string): string {
  return `${dueDate < today ? 'Venceu' : 'Vence'} em ${shortDate(dueDate)}`;
}

/** Só a multa em aberto vence: com recurso no órgão, o prazo está parado (`fineAmountCaption`). */
function fineDueLine(fine: Fine, today: string): string {
  if (!fine.dueDate) return '';
  return fine.status === 'PENDING' ? dueLine(fine.dueDate, today) : `Vence em ${shortDate(fine.dueDate)}`;
}

/** O que fazer agora. Laranja quando há algo a fazer, azul com o motorista, neutro no resto. */
export function fineHero(fine: Fine, driverName: string | null, today: string): FineHeroView {
  const { action, button } = fineNextStep(fine);
  const base = { action, button, icon: ACTION_ICON[action ?? 'pay'], label: 'Próximo passo', tone: 'orange' as const };
  const first = formatPersonName(driverName ?? '').split(' ')[0];
  if (action === 'decide') {
    return { ...base, big: 'Decida quem paga', line: 'Pode ser a locadora, o proprietário ou o motorista.' };
  }
  if (action === 'charge') {
    const again = driverChargeRow(fine).kind === 'ended';
    return {
      ...base,
      big: `Cobre ${brlFromCents(fine.amountCents)} ${first ? `de ${first}` : 'do motorista'}`,
      line: again
        ? 'A cobrança anterior foi encerrada. A nova sai por Pix, fora da parcela da semana.'
        : 'O motorista assume a multa. A cobrança sai por Pix, fora da parcela da semana.',
    };
  }
  if (action === 'open-charge' && fine.driverCharge) {
    const c = fine.driverCharge;
    return {
      ...base,
      tone: 'blue',
      label: 'Com o motorista',
      big: `${brlFromCents(c.amountCents)} com ${first || 'o motorista'}`,
      line: `A cobrança por Pix ${isChargeIssuing(c) ? 'está sendo confirmada' : 'foi enviada'}. ${dueLine(c.dueDate, today)}.`,
    };
  }
  if (action === 'pay') {
    return {
      ...base,
      big: fine.dueDate ? (fine.dueDate < today ? 'Pague a multa' : `Pague até ${shortDate(fine.dueDate)}`) : 'Pague a multa',
      line: `${fine.dueDate && fine.dueDate < today ? `${dueLine(fine.dueDate, today)}. ` : ''}Depois, marque como paga aqui.`,
    };
  }
  if (fine.status === 'PAID') {
    return {
      ...base,
      tone: 'green',
      label: 'Multa paga',
      big: brlFromCents(fine.amountCents),
      line: fine.paidDate ? `Paga em ${fullDate(fine.paidDate)}.` : 'Nada mais a fazer.',
    };
  }
  if (fine.status === 'CANCELED') {
    return { ...base, tone: 'white', label: 'Multa cancelada', big: 'Nada a fazer', line: 'Ela não precisa mais ser paga.' };
  }
  return {
    ...base,
    tone: 'white',
    label: 'Recurso registrado',
    big: 'Espere a resposta do órgão',
    line: 'Quando ela chegar, registre no menu do recurso, em Recursos.',
  };
}

export interface FineTileView {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
}

/** Quem paga, com o número sozinho: a palavra "cobrado" vai para a linha de baixo. */
export function fineWhoTile(
  fine: Fine,
  driverName: string | null,
  today: FineWhoPaysTile = fineWhoPaysTile(fine, driverName),
): FineTileView {
  if (today.progress === null) {
    return fine.paidBy === 'COMPANY' && !fine.responsibilityPending ? { ...today, detail: 'Despesa do carro' } : today;
  }
  const row = driverChargeRow(fine);
  const detail = today.detail.split(' · ').at(-1) ?? '';
  return {
    label: today.label,
    value: brlFromCents(row.kind === 'charged' ? row.charge.amountCents : 0),
    detail: detail.charAt(0).toUpperCase() + detail.slice(1),
  };
}

/** "Venceu em 17/12", "Vence em 22/12", "Paga em 10/12" ou "Sem vencimento". */
export function fineAmountDetail(fine: Fine, today: string): string {
  if (fine.status === 'PAID') return fine.paidDate ? `Paga em ${shortDate(fine.paidDate)}` : 'Paga';
  if (!fine.dueDate) return 'Sem vencimento';
  // Multa cancelada não vence mais: só a data, sem dizer que passou.
  return fine.status === 'CANCELED' ? `Vencimento ${shortDate(fine.dueDate)}` : fineDueLine(fine, today);
}

export interface FineStepView extends FineTimelineStep {
  readonly icon: IconName;
}

function stepIcon(step: FineTimelineStep): IconName {
  if (step.state === 'done') return 'check';
  if (step.key === 'charge') return 'money';
  return step.key === 'who' ? 'user' : 'clock';
}

function stepWords(step: FineTimelineStep, fine: Fine, today: string): Pick<FineStepView, 'label' | 'detail'> {
  const detail = step.detail.replaceAll(' · ', ', ');
  if (step.key === 'who') {
    return fine.responsibilityPending
      ? { label: 'Quem paga', detail: 'Falta decidir: locadora, proprietário ou motorista' }
      : { label: step.label.replace(/: (.)/, (_, c: string) => `: ${c.toLowerCase()}`), detail };
  }
  if (step.key === 'charge') {
    const label = 'Cobrança ao motorista';
    const row = driverChargeRow(fine);
    if (row.kind === 'offer') return { label, detail: `${brlFromCents(fine.amountCents)} por Pix, falta gerar` };
    if (row.kind === 'charged' || row.kind === 'ended') {
      return { label, detail: `${brlFromCents(row.charge.amountCents)} por Pix, vencimento ${shortDate(row.charge.dueDate)}` };
    }
    return { label, detail };
  }
  if (step.key === 'payment' && step.state !== 'done') {
    return { label: 'Pagamento', detail: fine.dueDate ? `Aguardando. ${fineDueLine(fine, today)}` : 'Aguardando' };
  }
  return { label: step.label, detail };
}

/** O histórico, na ordem de hoje; "Agora" vira chip e a data fica à direita. */
export function fineSteps(
  fine: Fine,
  driverName: string | null,
  today: string,
  seesCharges = true,
): FineStepView[] {
  return fineTimeline(fine, driverName, seesCharges).map((step) => ({
    ...step,
    ...stepWords(step, fine, today),
    when: step.when === 'Agora' ? '' : step.when,
    icon: stepIcon(step),
  }));
}
