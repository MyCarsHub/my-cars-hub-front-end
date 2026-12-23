import { Injector, Signal, computed, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { FEATURES_SESSION_KEY, FeatureFlagsService } from './feature-flags.service';
import {
  RENTAL_INVOICES_FEATURE,
  featuresSessionVersion,
  isFeatureListed,
} from './features-session';
import { SessionService } from './session.service';

/**
 * Notas do aluguel valem para esta sessão? Pedem a chave `RENTAL_INVOICES` E o visual novo, e nunca
 * valem na sessão de suporte. Chamar em contexto de injeção.
 *
 * Como em `achievements-gate.ts`: sem a chave na lista da sessão nenhum serviço é montado e a tela
 * fica exatamente como antes.
 */
export function injectRentalInvoicesEnabled(): Signal<boolean> {
  const session = inject(SessionService);
  const injector = inject(Injector);
  return computed(() => {
    featuresSessionVersion();
    if (!isFeatureListed(session.getItem(FEATURES_SESSION_KEY), RENTAL_INVOICES_FEATURE)) {
      return false;
    }
    const flags = injector.get(FeatureFlagsService);
    return flags.rentalInvoices() && flags.newInterface();
  });
}

/** Sem a chave (ou sem o visual novo) a rota não existe para a pessoa: volta ao Dashboard. */
export const rentalInvoicesGuard: CanActivateFn = () =>
  injectRentalInvoicesEnabled()() || inject(Router).createUrlTree(['/dashboard']);
