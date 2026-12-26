import { inject } from '@angular/core';

import { AccessService } from '../../services/access.service';
import { ROUTE_ACCESS } from '../../services/route-access';
import type { RentalInvoiceItem, RentalInvoiceMissing } from '../../types/rental-invoice.types';
import { type MissingNotice, missingNotice } from '../../utils/rental-invoices-view';

/**
 * O que falta para a nota sair, com o caminho só para quem pode mexer naquele cadastro: o aviso fica
 * e o link sai. Crie em contexto de injeção.
 */
export function invoiceFixes() {
  const access = inject(AccessService);
  return (
    item: RentalInvoiceItem,
    missing: readonly RentalInvoiceMissing[],
  ): MissingNotice | null => {
    const notice = missingNotice(item, missing);
    if (!notice) return null;
    const form = notice.icon === 'car' ? ROUTE_ACCESS.vehicleForm : ROUTE_ACCESS.driverForm;
    return access.admits(form) ? notice : { ...notice, link: null };
  };
}
