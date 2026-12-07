import { inject } from '@angular/core';

import { FEATURES_SESSION_KEY, FeatureFlagsService } from './feature-flags.service';
import { COMPANY_ACHIEVEMENTS_FEATURE, isFeatureListed } from './features-session';
import { SessionService } from './session.service';

/**
 * A chave `COMPANY_ACHIEVEMENTS` está ligada para esta sessão? Chamar em contexto de injeção.
 *
 * Olha primeiro a lista crua da sessão, sem injetar nada: com a chave fora da lista a tela não
 * monta serviço nem chamada nenhuma e fica exatamente como antes. Só quem está na lista pergunta
 * ao `FeatureFlagsService`, que também desliga na sessão de suporte.
 */
export function injectAchievementsEnabled(): boolean {
  const session = inject(SessionService);
  if (!isFeatureListed(session.getItem(FEATURES_SESSION_KEY), COMPANY_ACHIEVEMENTS_FEATURE)) {
    return false;
  }
  return inject(FeatureFlagsService).companyAchievements();
}
