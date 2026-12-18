import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { FieldControl, FormField } from '../../components/form-field/form-field';
import { OnboardingPathBar } from '../../components/onboarding-path/onboarding-path-bar';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import {
  ONBOARDING_STEPS,
  onboardingStepLabel,
  onboardingStepText,
} from '../../components/onboarding-path/onboarding-path';
import { DriverStatus } from '../../types/driver.types';
import { DRIVER_STATUS_META } from '../../utils/status-maps';

/** `?ativacao=1`: the onboarding path's "Cadastrar motorista" (prancha OnbMotorista, 15/12). */
export const FIRST_DRIVER_PARAM = 'ativacao';

const STATUSES: ReadonlyArray<{ value: DriverStatus; label: string }> = (
  ['AVAILABLE', 'WORKING', 'SUSPENDED'] as DriverStatus[]
).map((v) => ({ value: v, label: DRIVER_STATUS_META[v].label }));

/** The "Passo 3 de 4" bar on top of the 1st driver (same bar as the 1st car). */
@Component({
  selector: 'app-driver-first-path',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OnboardingPathBar],
  template: `
    <app-onboarding-path-bar
      data-testid="driver-first-path"
      [step]="3"
      [leading]="leading"
      [trailing]="trailing"
      label="Primeiros passos"
      [valueText]="text"
    />
  `,
})
export class DriverFirstPath {
  protected readonly leading = onboardingStepLabel(3);
  protected readonly trailing = ONBOARDING_STEPS[2];
  protected readonly text = onboardingStepText(3);
}

/**
 * The closed "Mais dados" card of the 1st driver: RG, nationality, marital status, address,
 * third-party contacts, documents and status wait here until the person opens it.
 */
@Component({
  selector: 'app-driver-more-data',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip],
  template: `
    <section class="rc-card" aria-labelledby="motorista-mais-dados" data-testid="driver-more-data">
      <div class="flex items-center justify-between gap-3">
        <h2 class="rc-ch" id="motorista-mais-dados">Mais dados</h2>
        <app-status-chip tone="neutral">Opcional</app-status-chip>
      </div>
      <div class="rc-cb">
        <p class="text-sm text-fg-subtle">
          RG, nacionalidade, estado civil, endereço, contato de emergência e documentos.
        </p>
        <button
          type="button"
          aria-expanded="false"
          data-testid="driver-more-open"
          (click)="open.emit()"
          class="flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-canvas px-5 py-3
                 text-base font-semibold text-fg hover:bg-surface-muted transition-colors
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          Preencher agora
        </button>
      </div>
    </section>
  `,
})
export class DriverMoreData {
  readonly open = output<void>();
}

/** The "Status" card of the driver form (moved out of `driver-form.html`, size gate). */
@Component({
  selector: 'app-driver-status-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormField, FieldControl],
  template: `
    <section class="rc-card" aria-labelledby="motorista-card-status">
      <h2 class="rc-ch" id="motorista-card-status">Status</h2>
      <div class="rc-cb">
        <app-form-field label="Situação atual" controlId="motorista-status" [required]="true" [control]="control()">
          <select
            appFieldControl
            [formControl]="control()"
            class="w-full md:w-72 bg-surface-muted border rounded-xl px-4 py-3 text-fg-body
                   focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors">
            @for (s of statuses; track s.value) {
              <option [value]="s.value">{{ s.label }}</option>
            }
          </select>
        </app-form-field>
      </div>
    </section>
  `,
})
export class DriverStatusCard {
  readonly control = input.required<FormControl<DriverStatus>>();
  protected readonly statuses = STATUSES;
}

/**
 * The form's buttons. On the 1st driver "Pular por enquanto" takes the place of "Cancelar" and
 * goes to the dashboard, as on the 1st car. The submit button stays a real `type="submit"`.
 */
@Component({
  selector: 'app-driver-form-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3' },
  template: `
    <button
      type="button"
      [attr.data-testid]="first() ? 'driver-first-skip' : null"
      (click)="first() ? skip.emit() : cancel.emit()"
      class="w-full sm:w-auto min-h-11 px-5 py-3 rounded-xl text-sm font-medium text-fg-soft
             bg-surface border border-edge hover:bg-surface-muted">
      {{ first() ? 'Pular por enquanto' : 'Cancelar' }}
    </button>
    <button
      type="submit"
      [disabled]="saving()"
      class="w-full sm:w-auto min-h-11 px-5 py-3 rounded-xl text-sm font-semibold bg-primary-500 text-white
             hover:bg-primary-600 shadow-sm disabled:opacity-60 disabled:cursor-not-allowed">
      {{ saving() ? 'Salvando…' : (isEdit() ? 'Salvar alterações' : 'Cadastrar motorista') }}
    </button>
  `,
})
export class DriverFormActions {
  readonly saving = input(false);
  readonly isEdit = input(false);
  /** The 1st driver of the onboarding path. */
  readonly first = input(false);

  readonly cancel = output<void>();
  readonly skip = output<void>();
}
