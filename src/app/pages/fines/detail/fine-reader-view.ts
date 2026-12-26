import { paidByOrDefault } from '../../../types/expense-paid-by.types';
import type { Fine } from '../../../types/fine.types';
import { formatPersonName } from '../../../utils/display-format';
import { shortDate } from '../../../utils/fine-display';
import type { FineRights } from '../fine-rights';
import type { FineHeroView } from './fine-board-model';
import type { FineNextAction, FineNextStep } from './fine-detail-model';

/**
 * The next step and "who pays" for the person who only reads them. A step that asks for something
 * this person may not do turns into the fact behind it, with no button; and a charge the server hides
 * is never told as "to be created" or as R$ 0,00.
 */

/** Which right each next step asks for. */
export function mayAct(action: FineNextAction, can: FineRights): boolean {
  if (action === 'open-charge') return can.seesCharges();
  return action === 'pay' ? can.pay() : can.decide();
}

/** The step tells the person to do something that is not theirs to do. */
function onlyReads(fine: Fine, action: FineNextAction | null, can: FineRights): boolean {
  if (action) return !mayAct(action, can);
  return waitsForAnswer(fine) && !can.change();
}

const waitsForAnswer = (fine: Fine): boolean =>
  fine.status === 'CONTESTED' && !fine.responsibilityPending;

function facts(fine: Fine, action: FineNextAction | null, can: FineRights): [string, string] {
  if (action === 'decide') return ['Falta decidir quem paga', 'Pode ser a locadora, o proprietário ou o motorista.'];
  if (action === 'pay') {
    return ['Falta pagar a multa', fine.dueDate ? `O vencimento é ${shortDate(fine.dueDate)}.` : 'Ela está sem vencimento.'];
  }
  if (action) return ['O motorista paga esta multa', can.seesCharges() ? 'Falta gerar a cobrança.' : 'Seu acesso não mostra as cobranças.'];
  return ['Recurso registrado', 'Falta a resposta do órgão.'];
}

export function readerStep(fine: Fine, step: FineNextStep, can: FineRights): FineNextStep {
  if (!onlyReads(fine, step.action, can)) return step;
  const [what, more] = facts(fine, step.action, can);
  return { text: `${what}. ${more}`, action: null, button: '' };
}

export function readerHero(fine: Fine, hero: FineHeroView, can: FineRights): FineHeroView {
  if (!onlyReads(fine, hero.action, can)) return hero;
  const [big, line] = facts(fine, hero.action, can);
  return { ...hero, tone: 'white', label: 'Situação', big, line, action: null, button: '' };
}

interface WhoTile {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
}

export function readerWhoTile<T extends WhoTile>(
  fine: Fine,
  driverName: string | null,
  tile: T,
  can: FineRights,
): T {
  if (fine.responsibilityPending) return can.decide() ? tile : { ...tile, detail: 'Falta decidir' };
  if (can.seesCharges() || paidByOrDefault(fine.paidBy) !== 'DRIVER') return tile;
  const calm = { ...tile, label: 'Quem paga', value: 'Motorista', detail: formatPersonName(driverName ?? '') };
  return 'progress' in calm ? { ...calm, progress: null } : calm;
}
