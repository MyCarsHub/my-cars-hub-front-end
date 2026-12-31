import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../../components/core/icon/icon';
import { DataListMenuItem } from '../../../../components/lists/data-list/data-list-menu-item';
import { injectRentalInvoicesEnabled } from '../../../../services/rental-invoices-gate';
import { SessionService } from '../../../../services/session.service';
import type { RentalChargeDto } from '../../../../types/rental.types';
import { todayInBusinessTz } from '../../../../utils/business-clock';
import { FIRST_INVOICE_MONTH } from '../../../../utils/rental-invoices-view';

/** A mesma regra do servidor: paga e depois devolvida entra; dispensada, ou que nunca saiu, não. */
function isOnThePage({ status, paidAt, externalId }: RentalChargeDto): boolean {
  switch (status) {
    case 'CANCELED':
    case 'RENEGOTIATED':
      return false;
    case 'REFUNDED':
    case 'RELEASED':
    case 'LOSS':
      return !!paidAt;
    case 'FAILED':
      return !!externalId;
    default:
      return true;
  }
}

/**
 * O item de menu da cobrança do aluguel que abre a nota dela, ou `null` quando ela não está em
 * Notas do aluguel: só o aluguel, vencido ou pago, de 2027 em diante.
 */
export function chargeInvoiceLabel(charge: RentalChargeDto, today: string): string | null {
  const { invoice, dueDate, paidAt } = charge;
  if (invoice) {
    return invoice.status === 'ISSUED' ? `Ver nota ${invoice.noteNumber}` : 'Ver dados da nota';
  }
  if (charge.kind !== 'RENTAL_PERIOD' && charge.kind !== 'RENTAL_TOTAL') return null;
  if (!isOnThePage(charge)) return null;
  const paidOn = paidAt ? todayInBusinessTz(new Date(paidAt)) : null;
  if (!paidOn && !(dueDate && dueDate <= today)) return null;
  const competence = [dueDate, paidOn].filter((d) => d !== null).sort()[0];
  return competence.slice(0, 7) >= FIRST_INVOICE_MONTH ? 'Preparar nota' : null;
}

/** A regra acima com a chave e o papel: o motorista nunca vê. Chamar em contexto de injeção. */
export function injectChargeInvoiceLabel(): (charge: RentalChargeDto) => string | null {
  const enabled = injectRentalInvoicesEnabled();
  const session = inject(SessionService);
  return (charge) =>
    enabled() && session.getCompanyRoleFromToken() !== 'DRIVER'
      ? chargeInvoiceLabel(charge, todayInBusinessTz())
      : null;
}

/** "Ver nota 14" ou "Preparar nota", o último item dos 3 pontos da cobrança. */
@Component({
  selector: 'app-charge-invoice-item',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataListMenuItem, Icon, RouterLink],
  host: { class: 'contents' },
  template: `
    @if (labelOf(charge()); as label) {
      <a
        dataListMenuItem
        data-testid="charge-menu-invoice"
        routerLink="/notas-do-aluguel"
        [queryParams]="{ nota: charge().id }"
        ><app-icon name="receipt" [size]="24" /> {{ label }}</a
      >
    }
  `,
})
export class ChargeInvoiceItem {
  readonly charge = input.required<RentalChargeDto>();
  protected readonly labelOf = injectChargeInvoiceLabel();
}
