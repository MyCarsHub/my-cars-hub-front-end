import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import type { ProviderBalance } from '../../../types/admin-fines-pricing.types';
import { applyPtBrMoneyMask } from '../../../utils/ptbr-money-mask';
import { parsePtBrMoneyCents } from '../../../utils/ptbr-number';
import { DirectDataTopupPreview } from './direct-data-topup-preview';
import { FinesPricingService } from './fines-pricing.service';

const NOTE_MAX = 200;

/**
 * "Registrar recarga" da Direct Data: valor (texto pt-BR, máscara do app), a simulação do saldo
 * antes e depois (servidor) e observação opcional.
 */
@Component({
  selector: 'app-direct-data-topup-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner, DirectDataTopupPreview],
  template: `
    <app-bottom-sheet
      title="Registrar recarga"
      subtitle="Some ao saldo estimado da Direct Data."
      [busy]="busy()"
      (closed)="closed.emit()"
    >
      <form id="dd-topup-form" class="flex flex-col gap-5" novalidate (submit)="save($event)">
        @if (serverError(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        <div class="flex flex-col gap-1.5">
          <label for="dd-topup-amount" class="text-sm font-medium text-fg-soft">Valor</label>
          <div class="relative">
            <span
              class="absolute inset-y-0 left-4 flex items-center text-base text-fg-subtle"
              aria-hidden="true"
              >R$</span
            >
            <input
              id="dd-topup-amount"
              data-dd-topup-amount
              inputmode="decimal"
              autocomplete="off"
              placeholder="0,00"
              [value]="amount()"
              (input)="onAmount($event)"
              [attr.aria-invalid]="showError()"
              [attr.aria-describedby]="showError() ? 'dd-topup-amount-error' : null"
              class="w-full min-h-12 pl-11 pr-4 text-base font-semibold tabular-nums rounded-xl bg-canvas text-fg
                     border-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            />
          </div>
          @if (showError()) {
            <p id="dd-topup-amount-error" class="text-xs text-rose-700 dark:text-rose-300">
              Informe um valor maior que zero, como 500,00.
            </p>
          }
        </div>
        <app-direct-data-topup-preview [amountCents]="cents()" />
        <div class="flex flex-col gap-1.5">
          <label for="dd-topup-note" class="text-sm font-medium text-fg-soft"
            >Observação <span class="font-normal text-fg-subtle">opcional</span></label
          >
          <input
            id="dd-topup-note"
            data-dd-topup-note
            autocomplete="off"
            [attr.maxlength]="noteMax"
            placeholder="Ex.: Pix, nota 4821"
            [value]="note()"
            (input)="onNote($event)"
            class="w-full min-h-12 px-4 text-base rounded-xl bg-canvas text-fg border-0
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          />
        </div>
      </form>
      <div sheetFooter class="grid grid-cols-2 gap-3 lg:flex lg:justify-end">
        <button
          type="button"
          (click)="sheet().requestClose()"
          [disabled]="busy()"
          class="press min-h-12 lg:w-40 px-5 rounded-full text-base font-medium text-fg bg-canvas disabled:opacity-60
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          Cancelar
        </button>
        <button
          type="submit"
          form="dd-topup-form"
          data-dd-topup-save
          [disabled]="busy()"
          class="press min-h-12 lg:w-40 px-5 rounded-full text-base font-semibold text-white bg-primary-500 hover:bg-primary-600
                 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
        >
          {{ busy() ? 'Registrando…' : 'Registrar' }}
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class DirectDataTopupSheet {
  private readonly service = inject(FinesPricingService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly closed = output<void>();
  readonly saved = output<ProviderBalance>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly noteMax = NOTE_MAX;
  protected readonly amount = signal('');
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly touched = signal(false);
  protected readonly serverError = signal<string | null>(null);

  protected readonly cents = computed(() => parsePtBrMoneyCents(this.amount()).scaled);
  protected readonly showError = computed(() => {
    const c = this.cents();
    return this.touched() && (c === null || c <= 0);
  });

  protected onAmount(event: Event): void {
    this.amount.set(applyPtBrMoneyMask(event, this.amount()).value);
  }

  protected onNote(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) this.note.set(target.value);
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    this.touched.set(true);
    const cents = this.cents();
    if (cents === null || cents <= 0) return;
    this.busy.set(true);
    this.serverError.set(null);
    const note = this.note().trim();
    this.service
      .topUp({ amountCents: cents, note: note === '' ? null : note })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (balance) => {
          this.busy.set(false);
          this.saved.emit(balance);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.serverError.set(
            this.apiErrors.messageFor(err, 'Não deu para registrar a recarga. Tente de novo.'),
          );
        },
      });
  }
}
