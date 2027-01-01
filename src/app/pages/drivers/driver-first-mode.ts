import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl } from '@angular/forms';

import { Button } from '../../components/core/button/button';
import { PageCard } from '../../components/core/page-card/page-card';
import { createProgress } from '../../components/core/step-progress/progress';
import { StepProgress } from '../../components/core/step-progress/step-progress';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { ONBOARDING_STEPS } from '../../components/onboarding-path/onboarding-path';
import { OptionGroup } from '../../components/option-group/option-group';
import { DriverStatus } from '../../types/driver.types';
import { DRIVER_STATUS_META } from '../../utils/status-maps';

/** `?ativacao=1`: the onboarding path's "Cadastrar motorista" (prancha OnbMotorista, 15/12). */
export const FIRST_DRIVER_PARAM = 'ativacao';

const STATUS_HINT: Readonly<Record<DriverStatus, string>> = {
  AVAILABLE: 'Pronto para alugar',
  WORKING: 'Já está com um carro',
  SUSPENDED: 'Não pode alugar',
};

const STATUSES = (['AVAILABLE', 'WORKING', 'SUSPENDED'] as DriverStatus[]).map((v) => ({
  value: v,
  label: DRIVER_STATUS_META[v].label,
  hint: STATUS_HINT[v],
}));

/** The steps bar on top of the 1st driver (same bar as the 1st car). */
@Component({
  selector: 'app-driver-first-path',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepProgress],
  // `contents`: a barra gruda no topo da coluna da página, não deste elemento.
  host: { class: 'next:contents' },
  template: `
    <app-step-progress
      class="[&_.rc-evh]:flex-wrap [&_.rc-evh_span]:whitespace-nowrap"
      data-testid="driver-first-path"
      label="Primeiros passos"
      [progress]="progress"
      [step]="trailing"
    />
  `,
})
export class DriverFirstPath {
  protected readonly progress = createProgress([true, true, false, false]);
  protected readonly trailing = ONBOARDING_STEPS[2];
}

/**
 * The closed "Mais dados" card of the 1st driver: RG, nationality, marital status, address,
 * third-party contacts, documents and status wait here until the person opens it.
 */
@Component({
  selector: 'app-driver-more-data',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, PageCard, StatusChip],
  template: `
    <app-page-card title="Mais dados" data-testid="driver-more-data">
      <app-status-chip cardActions size="sm" tone="neutral">Opcional</app-status-chip>
      <div class="space-y-5 p-4 sm:p-6">
        <p class="text-base text-pretty text-fg-muted">{{ list }}</p>
        <button type="button" appButton="neutral" full aria-expanded="false" data-testid="driver-more-open" (click)="open.emit()">
          Preencher agora
        </button>
      </div>
    </app-page-card>
  `,
})
export class DriverMoreData {
  protected readonly list =
    'RG, nacionalidade, estado civil, endereço, contato de emergência e documentos.';
  readonly open = output<void>();
}

/** The "Situação" card of the driver form (moved out of `driver-form.html`, size gate). */
@Component({
  selector: 'app-driver-status-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OptionGroup, PageCard],
  template: `
    <app-page-card id="motorista-card-status" title="Situação">
      <div class="p-4 sm:p-6">
        <app-option-group
          label="Situação atual"
          [required]="true"
          [columns]="3"
          testId="motorista-status"
          [options]="options"
          [value]="[control().value]"
          (valueChange)="pick($event)"
        />
      </div>
    </app-page-card>
  `,
})
export class DriverStatusCard {
  readonly control = input.required<FormControl<DriverStatus>>();
  protected readonly options = STATUSES;

  protected pick(value: readonly string[]): void {
    const control = this.control();
    control.setValue(value[0] as DriverStatus);
    control.markAsDirty();
  }
}
