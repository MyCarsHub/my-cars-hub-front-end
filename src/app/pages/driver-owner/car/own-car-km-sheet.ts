import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, viewChild } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { FieldBox } from '../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { ApiErrorService } from '../../../services/api-error.service';
import { OwnCarService } from '../../../services/own-car.service';
import type { OwnCar } from '../../../types/own-car.types';
import { integer } from '../../driver-finance/driver-finance.calc';
import { maskKm } from '../../rentals/rental-create/cards/terms-rules';
import { kmText, ownCarBody, ownCarValue } from './own-car.model';

/** "Atualizar km": the one thing of the car that changes every week, without opening the whole form. */
@Component({
  selector: 'app-own-car-km-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, BottomSheet, Button, FieldBox, FieldControl, FormField],
  template: `
    <app-bottom-sheet title="Atualizar km" [busy]="saving()" (closed)="closed.emit()">
      <form id="own-car-km-form" novalidate class="grid gap-4" (submit)="$event.preventDefault(); save()">
        @if (failed(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        <app-form-field
          label="Quilometragem de hoje"
          controlId="own-car-km"
          [required]="true"
          [hint]="hint()"
          [error]="error()"
        >
          <app-field-box suffix="km">
            <input
              #box
              appFieldControl
              autocomplete="off"
              inputmode="numeric"
              placeholder="48.180"
              class="w-full min-h-12 rounded-field border bg-[var(--field-fill,var(--color-surface))] px-4 text-base text-fg
                     placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-primary-400"
              [value]="km()"
              (input)="typed(box)"
            />
          </app-field-box>
        </app-form-field>
      </form>
      <div sheetFooter class="grid gap-2 pt-3 md:grid-cols-2">
        <button type="button" appButton="neutral" full class="max-md:hidden!" (click)="sheet().requestClose()">
          Cancelar
        </button>
        <button type="submit" form="own-car-km-form" appButton full data-km-save [phase]="saving() ? 'busy' : 'idle'">
          Salvar
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class OwnCarKmSheet {
  readonly car = input.required<OwnCar>();
  readonly saved = output<OwnCar>();
  readonly closed = output<void>();

  private readonly cars = inject(OwnCarService);
  private readonly apiErrors = inject(ApiErrorService);

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly km = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly failed = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly hint = computed(() => {
    const last = kmText(this.car().hodometer);
    return last ? `O último foi ${last}.` : '';
  });

  protected typed(box: HTMLInputElement): void {
    const { value, caret } = maskKm(box.value, box.selectionStart ?? box.value.length);
    this.km.set(value);
    this.error.set(null);
    box.value = value;
    box.setSelectionRange(caret, caret);
  }

  protected save(): void {
    if (this.saving()) return;
    const km = Number(this.km().replace(/\D/g, ''));
    const last = this.car().hodometer ?? 0;
    if (!this.km()) return this.error.set('Informe a quilometragem.');
    if (km < last) return this.error.set(`O carro já tinha ${integer(last)} km. Para corrigir, edite o carro.`);
    this.saving.set(true);
    this.failed.set(null);
    const car = this.car();
    const body = ownCarBody({ ...ownCarValue(car), hodometer: String(km) }, true);
    this.cars.update(car.id, body).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.saved.emit(updated);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.failed.set(this.apiErrors.messageFor(err, 'Não deu para salvar agora. Tente de novo.'));
      },
    });
  }
}
