import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { PaintedCard, type PaintedTone } from '../../../components/core/painted-card/painted-card';
import {
  INCIDENT_INSURANCE_META,
  INCIDENT_RESOLUTION_META,
  type IncidentResolutionStatus,
  type VehicleIncident,
} from '../../../types/vehicle-incident.types';
import type { OfferedTransition } from '../incident-status-card';

const CAR_TONE: Readonly<Record<IncidentResolutionStatus, PaintedTone>> = {
  OPEN: 'blue',
  IN_REPAIR: 'blue',
  RESOLVED: 'green',
  WRITTEN_OFF: 'dark',
};

const CAR_TEXT: Readonly<Record<IncidentResolutionStatus, string>> = {
  OPEN: 'Se ele foi para a oficina, marque em reparo. Quando voltar a rodar, marque como resolvido.',
  IN_REPAIR: 'Está na oficina. Quando voltar a rodar, marque como resolvido e informe o custo real.',
  RESOLVED: 'O carro voltou a rodar. Um novo evento com ele é outro sinistro.',
  WRITTEN_OFF: 'O carro não volta a rodar. Aqui a situação dele não muda mais.',
};

const CAR_READ_ONLY: Readonly<Partial<Record<IncidentResolutionStatus, string>>> = {
  OPEN: 'O sinistro termina quando alguém que pode mexer em gastos informar o custo real.',
  IN_REPAIR: 'Está na oficina. O sinistro termina quando alguém que pode mexer em gastos informar o custo real.',
};

/** O que cada passo do seguro diz no botão: o gesto, não o estado em que ele deixa o processo. */
const INSURANCE_ACTION: Readonly<Partial<Record<string, string>>> = { FILED: 'Acionar o seguro', PAID: 'Marcar indenizado' };

/**
 * As duas situações do sinistro no visual novo, uma por cartão, porque uma não espera a outra: o
 * carro e o seguro. "Resolvido" não aparece aqui: é a ação laranja da página.
 */
@Component({
  selector: 'app-incident-state-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, PaintedCard],
  host: { class: 'grid gap-stack md:grid-cols-2' },
  template: `
    <app-painted-card [tone]="tone()" role="group" aria-labelledby="incident-car" data-state-card="car">
      <div class="space-y-2">
        <h2 id="incident-car" class="text-base">O carro</h2>
        <p class="text-2xl" data-state>{{ car() }}</p>
        <p class="text-base text-pretty" [class]="tone() === 'blue' ? 'text-black/75' : 'text-white/85'">{{ carText() }}</p>
      </div>
      @if (carSteps().length) {
        <div class="mt-auto flex flex-wrap gap-2">
          @for (step of carSteps(); track step.target) {
            <button type="button" appButton="black" class="px-5" aria-haspopup="dialog" [attr.data-step]="step.target"
              (click)="pick.emit(step)">{{ step.targetLabel }}</button>
          }
        </div>
      }
    </app-painted-card>

    <section class="enter-up flex min-w-0 flex-col gap-4 rounded-card bg-surface p-card sm:p-6" aria-labelledby="incident-insurance"
      data-state-card="insurance">
      <div class="space-y-2">
        <h2 id="incident-insurance" class="text-base text-fg-muted">O seguro</h2>
        <p class="text-2xl text-fg" data-state>{{ insurance() }}</p>
        <p class="text-base text-pretty text-fg-muted">{{ insuranceText() }}</p>
      </div>
      @if (insuranceSteps().length) {
        <div class="mt-auto flex flex-wrap gap-2">
          @for (step of insuranceSteps(); track step.target; let first = $first) {
            <button type="button" [appButton]="first ? 'contrast' : 'outline'" class="px-5" aria-haspopup="dialog"
              [attr.data-step]="step.target" (click)="pick.emit(step)">
              <app-icon [name]="step.target === 'DENIED' ? 'close' : 'check'" [size]="20" /> {{ words[step.target] ?? step.targetLabel }}
            </button>
          }
        </div>
      }
    </section>
  `,
})
export class IncidentStateCards {
  readonly incident = input.required<VehicleIncident>();
  readonly resolutionSteps = input.required<readonly OfferedTransition[]>();
  readonly insuranceSteps = input.required<readonly OfferedTransition[]>();
  readonly pick = output<OfferedTransition>();

  protected readonly words = INSURANCE_ACTION;
  protected readonly tone = computed(() => CAR_TONE[this.incident().resolutionStatus]);
  protected readonly car = computed(() => INCIDENT_RESOLUTION_META[this.incident().resolutionStatus].label);
  protected readonly carText = computed(() => {
    const status = this.incident().resolutionStatus;
    // Who has no way to end it here does not read an instruction to end it.
    const ends = this.resolutionSteps().some((step) => step.target === 'RESOLVED');
    return ends || INCIDENT_RESOLUTION_META[status].terminal ? CAR_TEXT[status] : CAR_READ_ONLY[status];
  });
  protected readonly carSteps = computed(() => this.resolutionSteps().filter((step) => step.target !== 'RESOLVED'));

  protected readonly insurance = computed(() => INCIDENT_INSURANCE_META[this.incident().insuranceStatus].label);
  protected readonly insuranceText = computed(() => {
    const { insuranceStatus, insuranceClaimNumber } = this.incident();
    const claim = insuranceClaimNumber ? `Sinistro ${insuranceClaimNumber}. ` : '';
    if (!this.insuranceSteps().length && !INCIDENT_INSURANCE_META[insuranceStatus].terminal) {
      if (insuranceStatus === 'NOT_FILED') return 'Ninguém acionou a seguradora ainda.';
      return `${claim}${insuranceStatus === 'FILED' ? 'A seguradora ainda não respondeu.' : 'A seguradora ainda não pagou.'}`;
    }
    switch (insuranceStatus) {
      case 'NOT_FILED':
        return 'Vai usar a apólice? Acione a seguradora e guarde aqui o número do sinistro.';
      case 'FILED':
        return `${claim}Quando ela responder, marque aqui.`;
      case 'APPROVED':
        return `${claim}Quando a seguradora pagar, marque como indenizado.`;
      case 'DENIED':
        return `${claim}A seguradora negou o pagamento. O processo está encerrado.`;
      case 'PAID':
        return `${claim}A seguradora pagou. O processo está encerrado.`;
    }
  });
}
