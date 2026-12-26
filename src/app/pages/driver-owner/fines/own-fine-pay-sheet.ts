import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { DateField } from '../../../components/core/date-field/date-field';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import type { DriverFine } from '../../../types/driver-fine.types';

/** "Marcar como paga": only the day it was paid. Sending it again is safe, so a retry never doubles. */
@Component({
  selector: 'app-own-fine-pay-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, BottomSheet, Button, DateField],
  template: `
    <app-bottom-sheet title="Marcar como paga" [subtitle]="fine().description" [busy]="saving()" (closed)="closed.emit()">
      <form id="own-fine-pay-form" novalidate class="grid gap-4" (submit)="$event.preventDefault(); save()">
        @if (failed(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        <app-date-field label="Paga em" controlId="own-fine-paid" [max]="today()" [(value)]="day" />
      </form>
      <div sheetFooter class="grid gap-2 pt-3 md:grid-cols-2">
        <button type="button" appButton="neutral" full class="max-md:hidden!" (click)="sheet().requestClose()">Cancelar</button>
        <button type="submit" form="own-fine-pay-form" appButton full data-pay-save [phase]="saving() ? 'busy' : 'idle'">
          Confirmar
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class OwnFinePaySheet {
  readonly fine = input.required<DriverFine>();
  readonly today = input.required<string>();
  readonly paid = output<DriverFine>();
  readonly closed = output<void>();

  private readonly api = inject(DriverFinesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly day = linkedSignal(() => this.today());
  protected readonly saving = signal(false);
  protected readonly failed = signal<string | null>(null);

  protected save(): void {
    if (this.saving()) return;
    if (!this.day()) return this.failed.set('Escolha o dia do pagamento.');
    this.saving.set(true);
    this.failed.set(null);
    this.api
      .pay(this.fine().id, this.day())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fine) => {
          this.saving.set(false);
          this.paid.emit(fine);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.failed.set(this.apiErrors.messageFor(err, 'Não deu para confirmar agora. Tente de novo.'));
        },
      });
  }
}
