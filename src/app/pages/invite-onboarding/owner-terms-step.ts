import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormControl } from '@angular/forms';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { InviteConsent } from '../invite-landing/invite-look/invite-consent';
import { InvitePoint, InvitePoints } from '../invite-landing/invite-look/invite-points';
import { InviteShell } from '../invite-landing/invite-look/invite-shell';
import { OwnerJourneySteps } from '../invite-landing/owner-journey/owner-journey-steps';

/**
 * `/convite/cadastro` do proprietário de veículo: só o passo dos termos, na cena preta do resto da
 * jornada (passo 3 de 3). Só apresenta: o aceite (`POST manager`) e
 * os erros continuam no `ManagerOnboarding`.
 */
@Component({
  selector: 'app-owner-terms-step',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, InviteConsent, InvitePoints, InviteShell, OwnerJourneySteps],
  templateUrl: './owner-terms-step.html',
  host: {
    class: 'dark block',
    'data-owner-terms-step': '',
  },
})
export class OwnerTermsStep {
  readonly companyName = input.required<string>();
  readonly terms = input.required<FormControl<boolean>>();
  readonly termsError = input(false);
  readonly submitting = input(false);
  readonly errorMessage = input<string | null>(null);
  /** Só depois que o backend mandou corrigir "Seus dados": dá para voltar a eles. */
  readonly canGoBack = input(false);

  readonly accept = output<void>();
  readonly back = output<void>();
  /** A caixa mudou: o pai apaga o aviso de "marque a caixa". */
  readonly termsChanged = output<void>();

  protected readonly points = computed<readonly InvitePoint[]>(() => [
    {
      icon: 'eye',
      title: 'Só consulta',
      text: `Você vai ver, só para consulta, os seus carros, as multas deles e os repasses de ${this.companyName()}.`,
    },
    {
      icon: 'shield-check',
      title: 'Seu CPF',
      text: 'Serve para confirmar quem você é. Ele não aparece para outras pessoas.',
    },
    {
      icon: 'key',
      title: 'Seu acesso',
      text: `${this.companyName()} pode encerrar este acesso quando quiser.`,
    },
  ]);
}
