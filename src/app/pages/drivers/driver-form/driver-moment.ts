import type { Router } from '@angular/router';

import { onboardingNextState } from '../../../components/onboarding-path/onboarding-path';
import type { ResultStep } from '../../../components/core/result-sheet/result-sheet';
import type { MomentWays, SavedMoment } from '../../../components/core/result-sheet/saved-moment';
import type { DriverInviteOutcome } from '../../../services/driver-invite-outcome';
import type { DriverResponse } from '../../../types/driver.types';
import { formatPersonName } from '../../../utils/display-format';
import { fullDate } from '../../../utils/fine-display';

export interface DriverSavedFacts {
  readonly invite: DriverInviteOutcome['kind'];
  readonly email: string;
  /** Os documentos escolhidos no cadastro subiram. */
  readonly sentDocuments: boolean;
  /** O link do convite está na tela, atrás da folha. */
  readonly hasLink: boolean;
}

export function driverSaved(driver: DriverResponse, facts: DriverSavedFacts): SavedMoment {
  const steps: ResultStep[] = [];
  if (facts.invite === 'sent') steps.push({ icon: 'mail', title: 'Convite enviado', detail: facts.email });
  if (facts.invite === 'not-sent') {
    steps.push({ icon: 'check', title: 'Já tem acesso a esta empresa', detail: 'Nenhum convite foi enviado' });
  }
  if (driver.registrationStatus === 'PENDING_ONBOARDING') {
    steps.push({ icon: 'edit', title: 'Falta completar o cadastro', detail: 'CNH e endereço, antes do aluguel' });
  } else if (driver.licenseExpiry) {
    steps.push({ icon: 'card', title: `CNH até ${fullDate(driver.licenseExpiry)}` });
  }
  if (facts.sentDocuments) steps.push({ icon: 'file', title: 'Documentos enviados' });
  return {
    lead: 'Motorista cadastrado',
    title: formatPersonName(driver.name),
    person: driver.name,
    steps,
    actionLabel: 'Ver o motorista',
    secondaryLabel: facts.hasLink ? 'Mandar o link do convite' : 'Voltar para Motoristas',
  };
}

/** Com link, a folha abre por cima do painel que o mostra: fechar ou "Mandar o link" deixa ele à vista. */
export function driverWays(router: Router, id: string, hasLink: boolean, stayed: () => void): MomentWays {
  const panel = { then: () => undefined };
  return {
    action: { go: () => router.navigate(['/motoristas', id], { state: onboardingNextState() }) },
    secondary: hasLink ? panel : { go: () => router.navigate(['/motoristas']) },
    ...(hasLink ? { closed: panel } : {}),
    stayed,
  };
}
