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
import { NgTemplateOutlet } from '@angular/common';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { UiNext } from '../../services/ui-next.service';
import { formatBRL } from '../../types/dashboard.types';
import { EditPayoutRequest } from '../../types/owner-payout-edit.types';
import { PeriodStatement } from '../../types/owner-period.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { markPayoutErrors } from '../../utils/mark-payout-errors';
import { periodRange, dayMonth } from '../../utils/payout-periods';
import { formatPtBrMoney, parsePtBrMoneyCents } from '../../utils/ptbr-number';
import { ATTACHMENT_HINT } from '../../utils/reimbursements';
import { mediaQuerySignal } from '../../utils/viewport';
import { AlertBanner } from '../alert-banner/alert-banner';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { PaintedCard } from '../core/painted-card/painted-card';
import { DayChoice } from '../day-choice/day-choice';
import { AmountBox } from './amount-box';
import { AttachmentPicker } from './attachment-picker';
import { PayoutMarkFields } from './payout-mark-fields';
import { SheetActions } from './sheet-actions';

/**
 * "Editar repasse": corrige o dia do Pix, o valor e o comprovante de um repasse já marcado, sem
 * desfazer. Manda só o que mudou e mostra a mudança antes de salvar.
 */
@Component({
  selector: 'app-edit-payout-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    AmountBox,
    AttachmentPicker,
    BottomSheet,
    DayChoice,
    NgTemplateOutlet,
    PaintedCard,
    PayoutMarkFields,
    SheetActions,
  ],
  template: `
    @if (next()) {
    <app-bottom-sheet
      title="Editar repasse"
      [subtitle]="subtitle()"
      [busy]="busy()"
      [quietScroll]="true"
      [size]="wide() ? 'wide' : 'md'"
      (closed)="onClosed()"
    >
      <form class="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:gap-x-8" novalidate (submit)="submit($event)">
        <div class="flex flex-col gap-5">
          @if (!negative()) {
            <app-amount-box
              [(amount)]="amount"
              [totalCents]="statement().totalCents"
              [error]="errors().amount ?? null"
            />
          }
          <app-day-choice
            label="Dia do Pix"
            [required]="true"
            [(value)]="paidOn"
            [min]="statement().period.start"
            [max]="today"
            [error]="errors().paidOn ?? null"
          />
          <app-attachment-picker
            label="Comprovante do Pix"
            [hint]="attachmentHint"
            [current]="statement().hasReceipt"
            [currentName]="receiptName()"
            (picked)="file.set($event)"
          />
        </div>
        <div class="flex flex-col justify-end gap-4">
          @if (changes().length > 0) {
            <app-painted-card tone="white" data-edit-changes>
              <div>
                <h3 class="text-sm font-normal text-black/70">O que muda</h3>
                <dl class="mt-1 flex flex-col gap-1.5">
                  @for (c of changes(); track c.label) {
                    <div class="flex items-baseline justify-between gap-3 text-base">
                      <dt>{{ c.label }}</dt>
                      <dd class="text-right tabular-nums">
                        @if (c.from) {
                          <span class="sr-only">de </span><s class="mr-1.5 text-black/70">{{ c.from }}</s><span class="sr-only"> para </span>
                        }{{ c.to }}
                      </dd>
                    </div>
                  }
                </dl>
              </div>
            </app-painted-card>
          }
          <p class="px-1 text-sm text-fg-muted text-pretty">
            Fica registrado quem mudou. Para trocar as datas do período, use Desfazer repasse.
          </p>
          @if (wide()) { <ng-container [ngTemplateOutlet]="actions" /> }
        </div>
      </form>
      @if (!wide()) {
        <div sheetFooter><ng-container [ngTemplateOutlet]="actions" /></div>
      }
    </app-bottom-sheet>

    <ng-template #actions>
      <app-sheet-actions
        class="lg:pt-0"
        [label]="saveLabel()"
        [busy]="busy()"
        [disabled]="changes().length === 0"
        (confirmed)="save()"
      >
        @if (serverError(); as message) {
          <app-alert-banner variant="error" [message]="message" data-edit-error />
        }
      </app-sheet-actions>
    </ng-template>
    } @else {
    <app-bottom-sheet title="Editar repasse" [subtitle]="subtitle()" [busy]="busy()" (closed)="onClosed()">
      <form class="flex flex-col gap-5" novalidate (submit)="submit($event)">
        <app-payout-mark-fields
          [(amount)]="amount"
          [(paidOn)]="paidOn"
          [withAmount]="!negative()"
          [min]="statement().period.start"
          [max]="today"
          [errors]="errors()"
        />

        <app-attachment-picker
          label="Comprovante do Pix"
          [hint]="receiptHint()"
          [current]="statement().hasReceipt"
          (picked)="file.set($event)"
        />

        @if (changes().length > 0) {
          <div data-edit-changes>
            <h3 class="text-sm font-medium text-fg-muted">O que muda</h3>
            <dl class="mt-1 flex flex-col gap-1.5">
              @for (c of changes(); track c.label) {
                <div class="flex items-baseline justify-between gap-3 text-base">
                  <dt class="text-fg-soft">{{ c.label }}</dt>
                  <dd class="text-right text-fg tabular-nums">{{ c.from ? 'de ' + c.from + ' para ' + c.to : c.to }}</dd>
                </div>
              }
            </dl>
          </div>
        }

        <p class="text-sm text-fg-subtle text-pretty">
          Fica registrado quem mudou. Para trocar as datas do período, use Desfazer repasse.
        </p>
      </form>

      <app-sheet-actions
        sheetFooter
        [label]="saveLabel()"
        [busy]="busy()"
        [disabled]="changes().length === 0"
        (cancelled)="sheet().requestClose()"
        (confirmed)="save()"
      >
        @if (serverError(); as message) {
          <app-alert-banner variant="error" [message]="message" data-edit-error />
        }
      </app-sheet-actions>
    </app-bottom-sheet>
    }
  `,
})
export class EditPayoutSheet implements OnInit {
  protected readonly next = inject(UiNext).on;
  protected readonly wide = mediaQuerySignal('(min-width: 64rem)');
  private readonly service = inject(OwnerPayoutEditService);
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  readonly ownerId = input.required<string>();
  readonly statement = input.required<PeriodStatement>();
  /** O nome do comprovante de hoje, quando o back sabe. */
  readonly receiptName = input<string | null>(null);
  readonly done = output<PeriodStatement>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly today = todayInBusinessTz();
  protected readonly amount = signal('');
  protected readonly paidOn = signal('');
  protected readonly file = signal<File | null>(null);
  protected readonly busy = signal(false);
  protected readonly serverError = signal<string | null>(null);
  /** Valor e dia já salvos, mas o comprovante não subiu: tentar de novo só envia o arquivo. */
  protected readonly saved = signal<PeriodStatement | null>(null);
  private finished = false;

  private readonly current = computed(() => this.saved() ?? this.statement());
  private readonly currentCents = computed(() => {
    const s = this.current();
    return s.paidAmountCents ?? s.totalCents;
  });
  protected readonly negative = computed(() => this.currentCents() < 0);
  protected readonly subtitle = computed(
    () => `${this.statement().ownerName}, ${periodRange(this.statement().period)}`,
  );
  protected readonly attachmentHint = ATTACHMENT_HINT;
  protected readonly receiptHint = computed(() => {
    const name = this.receiptName();
    return name ? `Hoje: ${name}. ${ATTACHMENT_HINT}.` : `${ATTACHMENT_HINT}.`;
  });
  protected readonly errors = computed(() => {
    const errors = markPayoutErrors(this.amount(), this.paidOn(), this.today, this.statement().period.start);
    if (this.negative()) delete errors.amount;
    return errors;
  });
  /** Só o que mudou vai para o back. */
  private readonly body = computed<EditPayoutRequest>(() => {
    const body: EditPayoutRequest = {};
    const cents = parsePtBrMoneyCents(this.amount()).scaled;
    if (!this.negative() && cents !== null && cents !== this.currentCents()) body.amountCents = cents;
    if (this.paidOn() && this.paidOn() !== this.current().paidOn) body.paidOn = this.paidOn();
    return body;
  });
  protected readonly changes = computed(() => {
    const { amountCents, paidOn } = this.body();
    const before = this.current().paidOn;
    const out: { label: string; from: string | null; to: string }[] = [];
    if (amountCents !== undefined) {
      out.push({ label: 'Valor', from: formatBRL(this.currentCents()), to: formatBRL(amountCents) });
    }
    if (paidOn) {
      out.push({ label: 'Dia do Pix', from: before && dayMonth(before), to: dayMonth(paidOn) });
    }
    if (this.file()) out.push({ label: 'Comprovante', from: null, to: 'Arquivo novo' });
    return out;
  });
  protected readonly saveLabel = computed(() => (this.saved() ? 'Enviar comprovante' : 'Salvar mudanças'));

  ngOnInit(): void {
    if (!this.negative()) this.amount.set(formatPtBrMoney(this.currentCents()));
    this.paidOn.set(this.statement().paidOn ?? '');
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.save();
  }

  protected save(): void {
    if (this.busy() || this.changes().length === 0 || Object.keys(this.errors()).length > 0) return;
    this.busy.set(true);
    this.serverError.set(null);
    const body = this.body();
    if (Object.keys(body).length === 0) {
      this.sendReceipt(this.current());
      return;
    }
    this.service.editPaid(this.ownerId(), this.statement().period.key, body).subscribe({
      next: (statement) => {
        this.saved.set(statement);
        this.sendReceipt(statement);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        const reason = this.apiErrors.messageFor(err, 'O MyCarsHub não respondeu.');
        this.serverError.set(`As mudanças não foram salvas. ${reason}`);
      },
    });
  }

  private sendReceipt(statement: PeriodStatement): void {
    const file = this.file();
    if (!file) {
      this.finish(statement);
      return;
    }
    this.periods.uploadReceipt(this.ownerId(), this.statement().period.key, file).subscribe({
      next: (withReceipt) => this.finish(withReceipt ?? statement),
      error: (err: unknown) => {
        this.busy.set(false);
        const reason = this.apiErrors.messageFor(err, 'Tente enviar de novo.');
        this.serverError.set(
          this.saved()
            ? `O valor e o dia foram salvos, mas o comprovante não subiu. ${reason}`
            : `O comprovante não subiu. ${reason}`,
        );
      },
    });
  }

  /** Fechou com o comprovante pendente: a tela de trás ainda precisa mostrar o que foi salvo. */
  protected onClosed(): void {
    const saved = this.saved();
    if (saved && !this.finished) this.done.emit(saved);
    this.closed.emit();
  }

  /** `busy` segue ligado até a folha sair: um toque atrasado não salva nem envia de novo. */
  private finish(statement: PeriodStatement): void {
    this.finished = true;
    this.notifications.success('Repasse atualizado.');
    this.done.emit(statement);
    this.sheet().requestClose(true);
  }
}
