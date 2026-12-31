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
import { isAnswerLost } from '../../services/record-write';
import { formatBRL } from '../../types/dashboard.types';
import type { PeriodStatement } from '../../types/owner-period.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { markPayoutErrors } from '../../utils/mark-payout-errors';
import { fullDate } from '../../utils/owners-view';
import { payoutTitle } from '../../utils/payout-edit-view';
import { formatPtBrMoney, parsePtBrMoneyCents } from '../../utils/ptbr-number';
import { AlertBanner } from '../alert-banner/alert-banner';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { IconRow } from '../core/icon-row/icon-row';
import { DayChoice } from '../day-choice/day-choice';
import { AmountBox } from './amount-box';
import { SheetActions } from './sheet-actions';

const COMPLEMENT_LOST =
  'Não recebemos a confirmação. A diferença pode ter sido registrada: confira o repasse antes de tentar de novo.';

/**
 * "Repassar a diferença": o que chegou num período repassado antes de terminar. O mesmo registro do
 * marcar (valor e dia do Pix), sem comprovante, que é um só por período. O back confere a diferença
 * que estava na tela e não registra a mesma duas vezes.
 */
@Component({
  selector: 'app-complement-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, AmountBox, BottomSheet, DayChoice, IconRow, SheetActions],
  template: `
    <app-bottom-sheet title="Repassar a diferença" [subtitle]="statement().ownerName" [busy]="busy()"
      [quietScroll]="true" (closed)="onClosed()">
      <div class="flex flex-col gap-5" data-complement-sheet>
        <div class="flex flex-col gap-3">
          <app-amount-box [(amount)]="amount" [error]="shown().amount ?? null" />
          <p class="px-1 text-sm text-fg-muted text-pretty" data-complement-hint>{{ hint() }}</p>
        </div>
        <app-day-choice label="Dia do Pix" [required]="true" [(value)]="paidOn" [min]="statement().period.start"
          [max]="today" [alwaysOpen]="true" [error]="shown().paidOn ?? null" />
        <app-icon-row icon="calendar" [title]="title()" [detail]="already()" />
      </div>
      <app-sheet-actions sheetFooter label="Marcar diferença como repassada" [busy]="busy()"
        (confirmed)="save()" (cancelled)="sheet().requestClose()">
        @if (error(); as message) {
          <app-alert-banner variant="error" [message]="message" data-complement-error />
        }
      </app-sheet-actions>
    </app-bottom-sheet>
  `,
})
export class ComplementSheet {
  private readonly service = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  /** Com `complement.canSettle`. Lido de novo depois de uma recusa, o valor acompanha a diferença. */
  readonly statement = input.required<PeriodStatement>();
  readonly done = output<PeriodStatement>();
  /** A diferença mudou, ou pode ter mudado: quem usa lê o repasse de novo, e a pessoa confere aqui. */
  readonly stale = output<void>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly today = todayInBusinessTz();
  private readonly difference = computed(() => this.statement().complement?.differenceCents ?? 0);
  protected readonly amount = linkedSignal(() => formatPtBrMoney(this.difference()));
  protected readonly paidOn = signal(this.today);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly submitted = signal(false);
  /** Uma resposta se perdeu: a tela de trás pode estar velha e é lida de novo quando a folha sai. */
  private readAgain = false;

  protected readonly title = computed(() => payoutTitle(this.statement().period));
  protected readonly already = computed(() => {
    const { paidAmountCents, paidOn } = this.statement();
    return `Já repassado: ${formatBRL(paidAmountCents ?? 0)}, em ${fullDate(paidOn)}`;
  });
  protected readonly hint = computed(() => {
    const pix = this.statement().pixKeyMasked;
    const came = `Chegaram ${formatBRL(this.difference())} depois do último repasse.`;
    return pix ? `${came} Pix para a chave ${pix}.` : came;
  });
  private readonly errors = computed(() =>
    markPayoutErrors(this.amount(), this.paidOn(), this.today, this.statement().period.start),
  );
  protected readonly shown = computed(() => (this.submitted() ? this.errors() : {}));

  protected save(): void {
    if (this.busy()) return;
    this.submitted.set(true);
    if (Object.keys(this.errors()).length > 0) return;
    const { ownerId, period } = this.statement();
    this.busy.set(true);
    this.error.set(null);
    this.service
      .settle(ownerId, period.key, {
        paidOn: this.paidOn(),
        amountCents: parsePtBrMoneyCents(this.amount()).scaled,
        end: period.end,
        expectedTotalCents: untracked(this.difference),
      })
      .subscribe({
        // `busy` segue ligado até a folha sair: um toque atrasado não registra de novo.
        next: (statement) => {
          this.readAgain = false;
          this.notifications.success('Diferença marcada como repassada.');
          this.done.emit(statement);
          this.sheet().requestClose(true);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          const message = this.apiErrors.messageFor(err, 'Não foi possível registrar a diferença.');
          const lost = isAnswerLost(err);
          this.error.set(lost ? COMPLEMENT_LOST : message);
          if (lost) this.readAgain = true;
          if (err instanceof HttpErrorResponse && [404, 409].includes(err.status)) this.reread();
        },
      });
  }

  protected onClosed(): void {
    if (this.readAgain) this.reread();
    this.closed.emit();
  }

  private reread(): void {
    this.readAgain = false;
    this.stale.emit();
  }
}
