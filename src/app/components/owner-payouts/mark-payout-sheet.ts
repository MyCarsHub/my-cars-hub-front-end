import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { formatBRL } from '../../types/dashboard.types';
import { MarkPeriodRequest, PayoutPeriodRef, PeriodStatement } from '../../types/owner-period.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { markPayoutErrors } from '../../utils/mark-payout-errors';
import { cannotMark, isOtherMark, payoutTitle } from '../../utils/payout-edit-view';
import { saveOutcome } from '../../utils/payout-save-outcome';
import { formatPtBrMoney, parsePtBrMoneyCents } from '../../utils/ptbr-number';
import { AlertBanner } from '../alert-banner/alert-banner';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { AttachmentPicker } from './attachment-picker';
import { PayoutMarkFields } from './payout-mark-fields';

/**
 * "Marcar como repassado": valor, dia do Pix e o comprovante (opcional). O Pix é feito
 * pelo banco; aqui só fica o registro. Marcar congela o período: os reembolsos dele travam.
 */
@Component({
  selector: 'app-mark-payout-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner, AttachmentPicker, PayoutMarkFields],
  template: `
    <app-bottom-sheet
      title="Marcar como repassado"
      [subtitle]="ownerName()"
      [busy]="busy()"
      [quietScroll]="true"
      (closed)="onClosed()"
    >
      <form id="mark-payout-form" class="flex flex-col gap-5" novalidate (submit)="submit($event)">
        <div class="rounded-2xl bg-emerald-700 text-white px-4 py-3.5 flex items-baseline justify-between gap-3">
          <span class="text-sm text-white/85">{{ negative() ? 'Total do período' : 'Total a repassar' }}</span>
          <span class="text-xl font-bold tabular-nums" data-mark-total>{{ total() }}</span>
        </div>

        @if (negative()) {
          <p class="text-sm text-fg-soft text-pretty" data-mark-negative>
            O total é negativo, então não há Pix ao proprietário. A marca registra o período com este total.
          </p>
        }

        <app-payout-mark-fields
          [amount]="amount()"
          (amountChange)="onAmount($event)"
          [(paidOn)]="paidOn"
          [withAmount]="!negative()"
          [amountHint]="amountHint()"
          [min]="period().start"
          [max]="today"
          [errors]="shown()"
        />

        <div class="flex items-center justify-between gap-3 min-h-12">
          <p class="min-w-0">
            <span class="block text-base font-medium text-fg tabular-nums" data-mark-period>{{ title() }}</span>
            <span class="block text-sm text-fg-subtle">Período do repasse</span>
          </p>
          @if (!marked()) {
            <button
              type="button"
              data-mark-change-dates
              aria-label="Mudar as datas do repasse"
              [disabled]="busy() || reloading()"
              (click)="changeDates.emit()"
              class="press min-h-11 px-4 rounded-xl text-sm font-semibold text-fg-soft bg-surface-sunken dark:bg-canvas hover:text-fg
                     disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            >Mudar</button>
          }
        </div>

        <app-attachment-picker
          label="Comprovante do Pix (opcional)"
          hint="Fica no extrato do proprietário. PDF ou foto, até 20 MB."
          (picked)="file.set($event)"
        />

        <p class="text-xs text-fg-subtle text-pretty">
          Depois de marcado, o período fica fechado: reembolsos dele não mudam mais. Dá para editar ou desfazer nos 3 pontos do extrato.
        </p>
      </form>

      <div sheetFooter class="flex flex-col gap-3 pt-3">
        @if (serverError(); as message) {
          <app-alert-banner variant="error" [message]="message" data-mark-server-error />
        }
        <div class="flex flex-col-reverse lg:flex-row lg:justify-end gap-2 lg:gap-3">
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
          [disabled]="busy() || reloading()"
          class="press w-full lg:w-auto min-h-12 px-6 rounded-xl text-sm font-semibold text-white bg-primary-500 hover:bg-primary-600
                 shadow-sm disabled:opacity-60 transition-colors duration-150
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
        >{{ confirmLabel() }}</button>
        </div>
      </div>
    </app-bottom-sheet>
  `,
})
export class MarkPayoutSheet {
  private readonly service = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  readonly ownerId = input.required<string>();
  readonly ownerName = input.required<string>();
  readonly period = input.required<PayoutPeriodRef>();
  readonly totalCents = input.required<number>();
  readonly pixKeyMasked = input<string | null>(null);
  readonly done = output<PeriodStatement>();
  /** "Mudar" no período: quem usa troca esta folha pela de "Mudar datas". */
  readonly changeDates = output<void>();
  /** O repasse mudou: quem usa o lê de novo (`reloading`) e a pessoa confirma outra vez aqui. */
  readonly stale = output<void>();
  /** Enquanto o repasse de agora não chega, não dá para confirmar. */
  readonly reloading = input(false);
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly today = todayInBusinessTz();
  /** O total que estava na tela quando a pessoa digitou outro valor; null = não digitou. */
  private readonly typedAt = signal<number | null>(null);
  /** Nasce com o total mostrado e o acompanha; o valor digitado nunca é trocado. */
  protected readonly amount = linkedSignal<number, string>({
    source: this.totalCents,
    computation: (total, previous) => {
      if (previous && untracked(this.typedAt) !== null) return previous.value;
      return total < 0 ? '' : formatPtBrMoney(total);
    },
  });
  protected readonly paidOn = signal(this.today);
  protected readonly file = signal<File | null>(null);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly serverError = signal<string | null>(null);
  /** Marcado, mas o comprovante falhou: tentar de novo só envia o arquivo. */
  protected readonly marked = signal<PeriodStatement | null>(null);

  protected readonly confirmLabel = computed(() => {
    if (this.busy()) return 'Salvando…';
    if (this.reloading()) return 'Atualizando…';
    return this.marked() ? 'Enviar comprovante' : 'Marcar como repassado';
  });
  protected readonly title = computed(() => payoutTitle(this.period()));
  protected readonly total = computed(() => formatBRL(this.totalCents()));
  /** Total negativo: sem campo de valor; o back grava o total que a tela mostrou. */
  protected readonly negative = computed(() => this.totalCents() < 0);
  protected readonly amountHint = computed(() => {
    const typedAt = this.typedAt();
    if (typedAt !== null && typedAt !== this.totalCents()) {
      return `O total agora é ${this.total()}. O valor que você digitou não mudou: confira antes de marcar.`;
    }
    const pix = this.pixKeyMasked();
    return pix ? `Pix para a chave ${pix}.` : 'O valor que saiu no Pix.';
  });
  protected readonly errors = computed(() => {
    const errors = markPayoutErrors(this.amount(), this.paidOn(), this.today, this.period().start);
    if (this.negative()) delete errors.amount;
    return errors;
  });
  protected readonly shown = computed(() => (this.submitted() ? this.errors() : {}));

  protected onAmount(value: string): void {
    this.typedAt.set(this.totalCents());
    this.amount.set(value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.busy() || this.reloading()) return;
    this.submitted.set(true);
    if (Object.keys(this.errors()).length > 0) return;
    this.busy.set(true);
    this.serverError.set(null);
    const already = this.marked();
    if (already) {
      this.sendReceipt(already);
      return;
    }
    const sent: MarkPeriodRequest = {
      paidOn: this.paidOn(),
      amountCents: this.negative() ? null : parsePtBrMoneyCents(this.amount()).scaled,
      end: this.period().end,
      expectedTotalCents: this.totalCents(),
    };
    this.service
      .mark(this.ownerId(), this.period().key, sent)
      .subscribe({
        next: (statement) => {
          // Antes do comprovante: o arquivo daqui não pode trocar o de quem marcou primeiro.
          const notice = isOtherMark(statement, sent) ? cannotMark(statement, this.today) : null;
          if (notice) {
            this.notifications.warning(notice);
            this.leave(statement);
            return;
          }
          // Marca igual à enviada, mas já com comprovante: é de uma marcação anterior.
          if (this.file() && statement.hasReceipt) {
            this.notifications.warning(
              'Este repasse já estava marcado e com comprovante. O arquivo que você escolheu não foi enviado: para trocar, use os 3 pontos do extrato.',
            );
            this.leave(statement);
            return;
          }
          this.marked.set(statement);
          this.sendReceipt(statement);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.serverError.set(this.apiErrors.messageFor(err, 'Não foi possível marcar o repasse.'));
          // O repasse mudou no meio: a folha fica, com o motivo, e recebe o repasse de agora.
          const conflict = err instanceof HttpErrorResponse && err.status === 409;
          if (conflict || saveOutcome(err) === 'stale') this.stale.emit();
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
    this.notifications.success('Repasse marcado como realizado.');
    this.leave(statement);
  }

  /** `busy` segue ligado até a folha sair: um toque atrasado não marca nem envia de novo. */
  private leave(statement: PeriodStatement): void {
    this.finished = true;
    this.done.emit(statement);
    this.sheet().requestClose(true);
  }
}
