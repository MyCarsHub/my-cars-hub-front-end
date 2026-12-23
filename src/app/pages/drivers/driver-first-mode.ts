import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { Button } from '../../components/core/button/button';
import { PageCard } from '../../components/core/page-card/page-card';
import { createProgress } from '../../components/core/step-progress/progress';
import { StepProgress } from '../../components/core/step-progress/step-progress';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { OnboardingPathBar } from '../../components/onboarding-path/onboarding-path-bar';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import {
  ONBOARDING_STEPS,
  onboardingStepLabel,
  onboardingStepText,
} from '../../components/onboarding-path/onboarding-path';
import { OptionGroup } from '../../components/option-group/option-group';
import { UiNext } from '../../services/ui-next.service';
import { DriverStatus } from '../../types/driver.types';
import { DRIVER_STATUS_META } from '../../utils/status-maps';

/** `?ativacao=1`: the onboarding path's "Cadastrar motorista" (prancha OnbMotorista, 15/12). */
export const FIRST_DRIVER_PARAM = 'ativacao';

const STATUSES: ReadonlyArray<{ value: DriverStatus; label: string }> = (
  ['AVAILABLE', 'WORKING', 'SUSPENDED'] as DriverStatus[]
).map((v) => ({ value: v, label: DRIVER_STATUS_META[v].label }));

const STATUS_HINT: Readonly<Record<DriverStatus, string>> = {
  AVAILABLE: 'Pronto para alugar',
  WORKING: 'Já está com um carro',
  SUSPENDED: 'Não pode alugar',
};

/** The "Passo 3 de 4" bar on top of the 1st driver (same bar as the 1st car). */
@Component({
  selector: 'app-driver-first-path',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OnboardingPathBar, StepProgress],
  // `contents`: a barra do visual novo gruda no topo da coluna da página, não deste elemento.
  host: { class: 'next:contents' },
  template: `
    @if (next()) {
      <app-step-progress
        class="[&_.rc-evh]:flex-wrap [&_.rc-evh_span]:whitespace-nowrap"
        data-testid="driver-first-path"
        label="Primeiros passos"
        [progress]="progress"
        [step]="trailing"
      />
    } @else {
      <app-onboarding-path-bar
        data-testid="driver-first-path"
        [step]="3"
        [leading]="leading"
        [trailing]="trailing"
        label="Primeiros passos"
        [valueText]="text"
      />
    }
  `,
})
export class DriverFirstPath {
  protected readonly next = inject(UiNext).on;
  protected readonly progress = createProgress([true, true, false, false]);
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
  imports: [Button, PageCard, StatusChip],
  template: `
    @if (next()) {
      <app-page-card title="Mais dados" data-testid="driver-more-data">
        <app-status-chip cardActions size="sm" tone="neutral">Opcional</app-status-chip>
        <div class="space-y-5 p-4 sm:p-6">
          <p class="text-base text-pretty text-fg-muted">{{ list }}</p>
          <button type="button" appButton="neutral" full aria-expanded="false" data-testid="driver-more-open" (click)="open.emit()">
            Preencher agora
          </button>
        </div>
      </app-page-card>
    } @else {
    <section class="rc-card" aria-labelledby="motorista-mais-dados" data-testid="driver-more-data">
      <div class="flex items-center justify-between gap-3">
        <h2 class="rc-ch" id="motorista-mais-dados">Mais dados</h2>
        <app-status-chip tone="neutral">Opcional</app-status-chip>
      </div>
      <div class="rc-cb">
        <p class="text-sm text-fg-subtle">{{ list }}</p>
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
    }
  `,
})
export class DriverMoreData {
  protected readonly next = inject(UiNext).on;
  protected readonly list =
    'RG, nacionalidade, estado civil, endereço, contato de emergência e documentos.';
  readonly open = output<void>();
}

/** The "Status" card of the driver form (moved out of `driver-form.html`, size gate). */
@Component({
  selector: 'app-driver-status-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormField, FieldControl, OptionGroup, PageCard],
  template: `
    @if (next()) {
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
    } @else {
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
    }
  `,
})
export class DriverStatusCard {
  readonly control = input.required<FormControl<DriverStatus>>();
  protected readonly next = inject(UiNext).on;
  protected readonly statuses = STATUSES;
  protected readonly options = STATUSES.map((s) => ({ ...s, hint: STATUS_HINT[s.value] }));

  protected pick(value: readonly string[]): void {
    const control = this.control();
    control.setValue(value[0] as DriverStatus);
    control.markAsDirty();
  }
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
