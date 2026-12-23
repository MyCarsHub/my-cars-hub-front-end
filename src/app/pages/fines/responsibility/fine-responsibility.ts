import {
  EXPENSE_PAID_BY_LABELS,
  ExpensePaidBy,
  paidByOrDefault,
} from '../../../types/expense-paid-by.types';
import {
  DecideFineResponsibilityRequest,
  Fine,
  FineDriverCharge,
  FineListItem,
} from '../../../types/fine.types';

/**
 * FEAT-0658 — "Quem assume a multa" (canvas "Quem assume a multa (14/12)", telas 25 a 29): os
 * textos e os estados num lugar só, para a lista, o detalhe e as folhas dizerem a mesma coisa.
 */

/** O que a pergunta e as folhas leem da multa; a lista e o detalhe servem igual. */
export type FineResponsibilitySubject = Pick<
  FineListItem,
  | 'id'
  | 'vehicleId'
  | 'driverId'
  | 'description'
  | 'infractionDate'
  | 'amountCents'
  | 'status'
  | 'rental'
  | 'paidBy'
  | 'responsibilityPending'
> & { driverCharge?: FineDriverCharge | null };

/** Vencimento sugerido da cobrança: uma semana depois de hoje (o canvas: 14/12 → 21/12). */
export const FINE_CHARGE_DEFAULT_DUE_DAYS = 7;

/** O motorista da multa: o do aluguel na data, senão o escolhido no cadastro. */
export function fineDriverId(fine: Pick<FineListItem, 'driverId' | 'rental'>): string | null {
  return fine.rental?.driverId ?? fine.driverId ?? null;
}

/** "Quem assume" do Resumo: "A decidir" enquanto pendente; senão Locadora/Proprietário/Motorista. */
export function responsibilityLabel(
  fine: Pick<FineListItem, 'paidBy' | 'responsibilityPending'>,
): string {
  return fine.responsibilityPending ? 'A decidir' : EXPENSE_PAID_BY_LABELS[paidByOrDefault(fine.paidBy)];
}

/** O Asaas ainda não confirmou a cobrança: ela existe, mas não foi enviada ao motorista. */
export function isChargeIssuing(charge: Pick<FineDriverCharge, 'status'> | null | undefined): boolean {
  return charge?.status === 'ISSUING';
}

/** O pedido que ficou sem resposta foi salvo? Comparado com a multa relida do servidor. */
export function responsibilityWasSaved(fine: Fine, sent: DecideFineResponsibilityRequest): boolean {
  if (fine.responsibilityPending || paidByOrDefault(fine.paidBy) !== sent.paidBy) return false;
  return !sent.charge || (!!fine.driverCharge && isDriverChargeLive(fine.driverCharge));
}

/** Confirmação depois de salvar a escolha. */
export function responsibilitySavedMessage(paidBy: ExpensePaidBy, charged: boolean, issuing = false): string {
  if (charged && issuing) return 'Cobrança criada. Ela está sendo confirmada.';
  if (charged) return 'Cobrança gerada para o motorista.';
  switch (paidBy) {
    case 'OWNER':
      return 'Pronto: o proprietário assume a multa.';
    case 'DRIVER':
      return 'Pronto: o motorista assume a multa.';
    default:
      return 'Pronto: a locadora assume a multa.';
  }
}

/**
 * Status de ajuste em que a cobrança acabou sem valer (o mesmo conjunto `CHARGE_ENDED` de
 * FEAT-0657): ela não trava mais a troca de quem assume e aparece como encerrada.
 */
export const DRIVER_CHARGE_ENDED: ReadonlySet<string> = new Set([
  'CANCELED',
  'ISSUE_FAILED',
  'FAILED',
  'REFUNDED',
]);

/** A cobrança ainda vale (emitindo, pendente, atrasada, paga, em contestação). */
export function isDriverChargeLive(charge: Pick<FineDriverCharge, 'status'>): boolean {
  return !DRIVER_CHARGE_ENDED.has(charge.status);
}

/** A linha "Cobrar do motorista" do card "Ligada a" (telas 26 e 29). */
export type DriverChargeRow =
  | { readonly kind: 'locked'; readonly text: string }
  | { readonly kind: 'offer' }
  | { readonly kind: 'charged'; readonly charge: FineDriverCharge }
  /**
   * A cobrança ligada acabou (cancelada, estornada, não emitida): continua à vista como
   * encerrada e "Cobrar do motorista" volta a valer. FEAT-0657 emite uma cobrança NOVA (chave
   * nova) e troca o vínculo quando a anterior acabou.
   */
  | { readonly kind: 'ended'; readonly charge: FineDriverCharge };

/** Sem aluguel na data não há cobrança; o texto diz quem assume, segundo a decisão. */
const NO_RENTAL_TEXT: Readonly<Record<ExpensePaidBy, string>> = {
  COMPANY: 'Sem aluguel na data: a locadora assume',
  OWNER: 'Sem aluguel na data: o proprietário assume',
  DRIVER: 'Sem aluguel na data: não dá para gerar a cobrança',
};

export function driverChargeRow(
  fine: Pick<Fine, 'paidBy' | 'responsibilityPending' | 'rental' | 'driverCharge'>,
): DriverChargeRow {
  if (fine.driverCharge) {
    if (isDriverChargeLive(fine.driverCharge)) return { kind: 'charged', charge: fine.driverCharge };
    return { kind: 'ended', charge: fine.driverCharge };
  }
  if (fine.responsibilityPending) {
    return { kind: 'locked', text: 'Escolha antes quem assume a multa' };
  }
  const paidBy = paidByOrDefault(fine.paidBy);
  if (!fine.rental) {
    return { kind: 'locked', text: NO_RENTAL_TEXT[paidBy] };
  }
  if (paidBy === 'DRIVER') return { kind: 'offer' };
  return {
    kind: 'locked',
    text: paidBy === 'OWNER' ? 'O proprietário assume' : 'A locadora assume',
  };
}
