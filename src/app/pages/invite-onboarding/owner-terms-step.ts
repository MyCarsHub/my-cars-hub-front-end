import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { holdDarkWhileAlive } from '../../services/theme.service';
import { OwnerJourneySteps } from '../invite-landing/owner-journey/owner-journey-steps';

/**
 * `/convite/cadastro` do proprietário de veículo: só o passo dos termos, escuro como o resto da
 * jornada (logo, passo 3 de 3, entrada em cascata). Só apresenta: o aceite (`POST manager`) e
 * os erros continuam no `ManagerOnboarding`.
 */
@Component({
  selector: 'app-owner-terms-step',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage, RouterLink, ReactiveFormsModule, AlertBanner, OwnerJourneySteps],
  templateUrl: './owner-terms-step.html',
  styleUrl: '../invite-landing/owner-journey/owner-journey.css',
  host: {
    class: 'dark block min-h-dvh bg-canvas text-fg antialiased',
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

  constructor() {
    holdDarkWhileAlive();
  }
}
