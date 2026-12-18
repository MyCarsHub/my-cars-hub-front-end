import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { formatBRL } from '../../types/dashboard.types';
import { PayoutPeriodRef, PeriodStatement } from '../../types/owner-period.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { periodTitle } from '../../utils/payout-periods';
import { applyPtBrMoneyMask } from '../../utils/ptbr-money-mask';
import { formatPtBrMoney, parsePtBrMoneyCents } from '../../utils/ptbr-number';
import { AlertBanner } from '../alert-banner/alert-banner';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { AttachmentPicker } from './attachment-picker';

/** Valida o formulário de "Marcar como repassado". Vazio = válido. */
export function markPayoutErrors(
  amount: string,
  paidOn: string,
  today: string,
  periodStart: string | null = null,
): { amount?: string; paidOn?: string } {
  const errors: { amount?: string; paidOn?: string } = {};
  const parsed = parsePtBrMoneyCents(amount);
  if (!amount.trim()) errors.amount = 'Informe o valor repassado.';
  else if (parsed.scaled === null) errors.amount = 'Valor inválido. Use o formato 1.250,00.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) errors.paidOn = 'Informe o dia do Pix.';
  else if (paidOn > today) errors.paidOn = 'O dia do repasse não pode ser no futuro.';
  else if (periodStart && paidOn < periodStart) {
    errors.paidOn = 'O dia do repasse não pode ser antes do início do período.';
  }
  return errors;
}

/**
 * "Marcar como repassado": valor, dia do Pix e o comprovante (opcional). O Pix é feito
 * pelo banco; aqui só fica o registro. Marcar congela o período: os reembolsos dele travam.
 */
@Component({
  selector: 'app-mark-payout-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner, AttachmentPicker],
  template: `
    <app-bottom-sheet
      title="Marcar como repassado"
      [subtitle]="ownerName() + ' · ' + title()"
      [busy]="busy()"
      (closed)="onClosed()"
    >
      <form id="mark-payout-form" class="flex flex-col gap-5" novalidate (submit)="submit($event)">
        @if (serverError(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }

        <div class="rounded-2xl bg-emerald-700 text-white px-4 py-3.5 flex items-baseline justify-between gap-3">
          <span class="text-sm text-white/85">{{ negative() ? 'Total do período' : 'Total a repassar' }}</span>
          <span class="text-xl font-bold tabular-nums" data-mark-total>{{ total() }}</span>
        </div>

        @if (negative()) {
          <p class="text-sm text-fg-soft text-pretty" data-mark-negative>
            O total é negativo, então não há Pix ao proprietário. A marca registra o período com este total.
          </p>
        } @else {
        <div class="flex flex-col gap-1.5">
          <label for="mark-amount" class="text-sm font-medium text-fg-soft">Valor repassado</label>
          <div class="relative">
            <span class="absolute inset-y-0 left-3 flex items-center text-base text-fg-subtle" aria-hidden="true">R$</span>
            <input
              id="mark-amount"
              data-mark-amount
              inputmode="decimal"
              autocomplete="off"
              [value]="amount()"
              (input)="onAmount($event)"
              [attr.aria-invalid]="!!shown().amount"
              aria-describedby="mark-amount-hint"
              class="w-full min-h-12 pl-10 pr-3 text-base tabular-nums border border-edge-field rounded-xl bg-surface text-fg
                     focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
          </div>
          <p id="mark-amount-hint" class="text-xs" [class]="shown().amount ? 'text-red-700 dark:text-red-300' : 'text-fg-subtle'">
            {{ shown().amount ?? (pixKeyMasked() ? 'Pix para a chave ' + pixKeyMasked() + '.' : 'O valor que saiu no Pix.') }}
          </p>
        </div>
        }

        <div class="flex flex-col gap-1.5">
          <label for="mark-date" class="text-sm font-medium text-fg-soft">Dia do Pix</label>
          <input
            id="mark-date"
            type="date"
            data-mark-date
            [value]="paidOn()"
            [min]="period().start"
            [max]="today"
            (input)="onDate($event)"
            [attr.aria-invalid]="!!shown().paidOn"
            class="w-full min-h-12 px-3 text-base border border-edge-field rounded-xl bg-surface text-fg
                   focus:outline-none focus:ring-2 focus:ring-primary-400"
          />
          @if (shown().paidOn; as e) { <p class="text-xs text-red-700 dark:text-red-300" data-mark-error="paidOn">{{ e }}</p> }
        </div>

        <app-attachment-picker
          label="Comprovante do Pix (opcional)"
          hint="Fica no extrato do proprietário. PDF ou foto, até 20 MB."
          (picked)="file.set($event)"
        />

        <p class="text-xs text-fg-subtle text-pretty">
          Depois de marcado, o período fica fechado: reembolsos dele não mudam mais. Dá para desfazer pelo extrato.
        </p>
      </form>

      <div sheetFooter class="flex flex-col-reverse lg:flex-row lg:justify-end gap-2 lg:gap-3">
        <button
          type="button"
          (click)="sheet().requestClose()"
          [disabled]="busy()"
          class="press w-full lg:w-auto min-h-12 px-5 rounded-xl text-sm font-semibold text-fg-soft bg-surface-sunken dark:bg-canvas
                 hover:text-fg disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >Cancelar</button>
        <button
          type="submit"
          form="mark-payout-form"
          data-mark-confirm
          [disabled]="busy()"
          class="press w-full lg:w-auto min-h-12 px-6 rounded-xl text-sm font-semibold text-white bg-primary-500 hover:bg-primary-600
                 shadow-sm disabled:opacity-60 transition-colors duration-150
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
        >{{ busy() ? 'Salvando…' : marked() ? 'Enviar comprovante' : 'Marcar como repassado' }}</button>
      </div>
    </app-bottom-sheet>
  `,
})
export class MarkPayoutSheet implements OnInit {
  private readonly service = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  readonly ownerId = input.required<string>();
  readonly ownerName = input.required<string>();
  readonly period = input.required<PayoutPeriodRef>();
  readonly totalCents = input.required<number>();
  readonly pixKeyMasked = input<string | null>(null);
  readonly done = output<PeriodStatement>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly today = todayInBusinessTz();
  protected readonly amount = signal('');
  protected readonly paidOn = signal(this.today);
  protected readonly file = signal<File | null>(null);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly serverError = signal<string | null>(null);
  /** Marcado, mas o comprovante falhou: tentar de novo só envia o arquivo. */
  protected readonly marked = signal<PeriodStatement | null>(null);

  protected readonly title = computed(() => periodTitle(this.period()));
  protected readonly total = computed(() => formatBRL(this.totalCents()));
  /** Total negativo: sem campo de valor; o back grava o total que a tela mostrou. */
  protected readonly negative = computed(() => this.totalCents() < 0);
  protected readonly errors = computed(() => {
    const errors = markPayoutErrors(this.amount(), this.paidOn(), this.today, this.period().start);
    if (this.negative()) delete errors.amount;
    return errors;
  });
  protected readonly shown = computed(() => (this.submitted() ? this.errors() : {}));

  /** O valor nasce com o total mostrado na tela (o mesmo que o back congela ao marcar). */
  ngOnInit(): void {
    if (!this.negative()) this.amount.set(formatPtBrMoney(this.totalCents()));
  }

  protected onAmount(event: Event): void {
    this.amount.set(applyPtBrMoneyMask(event, this.amount()).value);
  }

  protected onDate(event: Event): void {
    this.paidOn.set((event.target as HTMLInputElement).value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    this.submitted.set(true);
    if (Object.keys(this.errors()).length > 0) return;
    this.busy.set(true);
    this.serverError.set(null);
    const already = this.marked();
    if (already) {
      this.sendReceipt(already);
      return;
    }
    const key = this.period().key;
    this.service
      .mark(this.ownerId(), key, {
        paidOn: this.paidOn(),
        amountCents: this.negative() ? null : parsePtBrMoneyCents(this.amount()).scaled,
      })
      .subscribe({
        next: (statement) => {
          this.marked.set(statement);
          this.sendReceipt(statement);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.serverError.set(this.apiErrors.messageFor(err, 'Não foi possível marcar o repasse.'));
        },
      });
  }

  private sendReceipt(statement: PeriodStatement): void {
    const file = this.file();
    if (!file) {
      this.finish(statement);
      return;
    }
    this.service.uploadReceipt(this.ownerId(), this.period().key, file).subscribe({
      next: (withReceipt) => this.finish(withReceipt ?? statement),
      error: (err: unknown) => {
        this.busy.set(false);
        const reason = this.apiErrors.messageFor(err, 'tente enviar de novo.');
        this.serverError.set(`O repasse foi marcado, mas o comprovante não subiu: ${reason}`);
      },
    });
  }

  /** Fechou depois de marcar, com o comprovante pendente: a tela de trás ainda precisa saber. */
  protected onClosed(): void {
    const marked = this.marked();
    if (marked && !this.finished) this.done.emit(marked);
    this.closed.emit();
  }

  private finished = false;

  private finish(statement: PeriodStatement): void {
    this.finished = true;
    this.busy.set(false);
    this.notifications.success('Repasse marcado como realizado.');
    this.done.emit(statement);
    this.sheet().requestClose(true);
  }
}
