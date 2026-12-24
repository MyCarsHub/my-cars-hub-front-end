import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { CarImage } from '../../../components/vehicles/car-image/car-image';
import { OnboardingTrialLine } from './trial-line';
import type { WelcomeDestination } from './step-welcome';

const LATER = [
  { title: 'Cadastrar o 1º motorista', sub: 'Ele recebe o convite por e-mail.' },
  { title: 'Ligar a cobrança automática (Asaas)', sub: 'O motorista paga sozinho e você não precisa cobrar.' },
  { title: 'Completar os dados da empresa', sub: 'Aparecem no contrato e nas cobranças.' },
] as const;

/**
 * "Tudo pronto" no visual novo (canvas "OnbPronto"): o carro chega, o anel fecha e o check
 * aparece, uma vez. As mesmas duas saídas da tela de hoje; "Quando puder" só lembra.
 */
@Component({
  selector: 'app-welcome-ready',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, CarImage, Icon, OnboardingTrialLine],
  host: { class: 'block space-y-stack' },
  styles: `
    .ring {
      stroke-dasharray: 126;
      stroke-dashoffset: 0;
    }
    @media (prefers-reduced-motion: no-preference) {
      .drive {
        animation: welcome-drive 900ms var(--ease-ios) both;
      }
      .ring {
        animation: welcome-ring 700ms var(--ease-ios) 500ms both;
      }
      .tick {
        animation: welcome-tick 320ms var(--ease-ios) 1100ms both;
      }
    }
    @keyframes welcome-drive {
      from {
        opacity: 0;
        transform: translateX(-40%);
      }
    }
    @keyframes welcome-ring {
      from {
        stroke-dashoffset: 126;
      }
    }
    @keyframes welcome-tick {
      from {
        opacity: 0;
        transform: scale(0.4);
      }
    }
  `,
  template: `
    <section class="overflow-hidden rounded-card bg-primary-500 p-card text-white sm:p-6">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <h2 class="text-head font-medium focus:outline-none" tabindex="-1">Sua conta está pronta</h2>
          <p class="mt-2 text-base">Falta o passo 2: cadastrar o primeiro carro.</p>
        </div>
        <span class="relative grid size-14 shrink-0 place-items-center" aria-hidden="true">
          <svg viewBox="0 0 44 44" class="absolute inset-0 size-full -rotate-90" fill="none" stroke="currentColor" stroke-width="3">
            <circle class="ring" cx="22" cy="22" r="20" />
          </svg>
          <app-icon class="tick" name="check" [size]="24" />
        </span>
      </div>
      <div class="drive mx-auto mt-4 max-w-xs" aria-hidden="true">
        <app-car-image body="hatch" color="white" sizes="320px" />
      </div>
    </section>

    <app-onboarding-trial-line [until]="trialUntil()" [vehicles]="trialVehicles()" />

    <button appButton type="button" full (click)="choose.emit('vehicle')">Cadastrar o 1º carro</button>
    <button appButton="neutral" type="button" full (click)="choose.emit('dashboard')">Pular por enquanto</button>

    <section class="rounded-card bg-surface p-card">
      <h3 class="text-sm text-fg-muted">Quando puder</h3>
      <ul class="mt-3 space-y-3">
        @for (item of later; track item.title) {
          <li>
            <span class="block text-base text-fg">{{ item.title }}</span>
            <span class="block text-sm text-fg-muted">{{ item.sub }}</span>
          </li>
        }
      </ul>
    </section>
  `,
})
export class WelcomeReady {
  readonly trialUntil = input.required<string>();
  readonly trialVehicles = input.required<number>();
  readonly choose = output<WelcomeDestination>();

  protected readonly later = LATER;
}
