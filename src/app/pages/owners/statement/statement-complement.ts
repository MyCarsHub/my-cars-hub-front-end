import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';

import { ComplementSheet } from '../../../components/owner-payouts/complement-sheet';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListGroup } from '../../../components/core/list-group/list-group';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { isAnswerLost } from '../../../services/record-write';
import { formatBRL } from '../../../types/dashboard.types';
import type { PeriodStatement, StatementCar } from '../../../types/owner-period.types';
import { formatPlate } from '../../../utils/display-format';
import { fullDate } from '../../../utils/owners-view';

const UNDO_LOST =
  'Não recebemos a confirmação. A diferença pode ter sido desfeita: confira o repasse antes de tentar de novo.';

/** "Aluguel R$ 100,00, taxa − R$ 20,00": as parcelas do carro, como vieram. */
function carParts(c: StatementCar): string {
  const parts: [string, number][] = [
    ['aluguel', c.rentCents],
    ['taxa −', c.feeCents],
    ['reembolsos', c.reimbursementsCents],
    ['descontos −', c.deductionsCents],
    ['ajustes', c.adjustmentsCents],
  ];
  const text = parts
    .filter(([, cents]) => cents !== 0)
    .map(([name, cents]) => `${name} ${formatBRL(cents)}`)
    .join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const signed = (cents: number): string =>
  cents < 0 ? `menos ${formatBRL(-cents)}` : formatBRL(cents);

/**
 * O que chegou num período repassado antes de terminar: "Pago R$ 450,00" e, à parte, o que entrou
 * depois. A favor do proprietário, repassa-se aqui; contra, só se mostra, e nada vai para o período
 * seguinte. Também guarda os repasses da diferença já feitos e desfaz o último.
 */
@Component({
  selector: 'app-statement-complement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ComplementSheet, ConfirmDialog, KvList, ListGroup],
  host: { class: 'block empty:hidden' },
  template: `
    @if (statement().complement; as later) {
      @if (later.differenceCents !== 0 || later.payments.length > 0) {
        <app-list-group heading="Depois do repasse" flushTop data-statement-later>
          <dl appKvList dense>
            <div data-later-paid><dt>Pago</dt><dd class="shrink-0">{{ paid() }}</dd></div>
            @for (p of later.payments; track p.id) {
              <div data-later-payment>
                <dt>Diferença repassada em {{ date(p.paidOn) }}
                  <small class="block text-sm">já dentro do que foi pago</small></dt>
                <dd class="shrink-0">{{ money(p.paidAmountCents) }}</dd>
              </div>
            }
            @if (later.differenceCents !== 0) {
              <div data-later-difference>
                <dt class="text-fg!">Entrou depois</dt>
                <dd class="shrink-0 font-semibold!">{{ difference() }}</dd>
              </div>
              @for (c of cars(); track c.id) {
                <div data-later-car><dt>{{ c.name }}<small class="block text-sm text-pretty">{{ c.parts }}</small></dt><dd class="shrink-0">{{ c.total }}</dd></div>
              }
            }
          </dl>
          @if (later.differenceCents < 0) {
            <p class="px-card pb-3 text-sm text-fg-muted text-pretty" data-later-negative>
              Não é descontado do que você já pagou nem do próximo repasse. Fica aqui para você e o proprietário verem.
            </p>
          }
        </app-list-group>
      }
    }
    @if (settling() && statement().complement?.canSettle) {
      <app-complement-sheet [statement]="statement()" (done)="onSettled($event)" (stale)="stale.emit()" (closed)="closeSheet()" />
    }
    <app-confirm-dialog
      [open]="undoing()"
      title="Desfazer a diferença?"
      message="O último repasse da diferença sai do registro e volta a faltar. O repasse do período continua marcado, e o Pix já feito não é desfeito."
      confirmLabel="Desfazer" cancelLabel="Voltar" variant="danger" [busy]="busy()"
      (confirmed)="undo()" (cancelled)="undoing.set(false)"
    />
  `,
})
export class StatementComplement {
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  readonly statement = input.required<PeriodStatement>();
  readonly saved = output<PeriodStatement>();
  readonly stale = output<void>();
  /** O desfazer não tem folha onde dizer a recusa: quem diz é a página. */
  readonly failed = output<string>();

  /** A página abre os dois, pelo menu e pela barra de baixo. */
  readonly settling = signal(false);
  readonly undoing = signal(false);
  protected readonly busy = signal(false);

  protected readonly paid = computed(() => formatBRL(this.statement().paidAmountCents ?? this.statement().totalCents));
  protected readonly difference = computed(() => {
    return signed(this.statement().complement?.differenceCents ?? 0);
  });
  protected readonly cars = computed(() =>
    (this.statement().complement?.cars ?? []).map((c) => ({
      id: c.vehicleId,
      name: formatPlate(c.plate),
      parts: carParts(c),
      total: signed(c.totalCents),
    })),
  );

  /** Repassada por aqui: a folha que sai com a releitura não precisa dizer por quê. */
  private settled = false;

  constructor() {
    // A releitura tirou a diferença: a folha some sem emitir `closed`, e `settling` a reabriria depois.
    effect(() => {
      if (!this.settling() || this.statement().complement?.canSettle) return;
      untracked(() => {
        if (!this.settled) this.notifications.warning('Não há mais diferença a repassar neste período.');
        this.closeSheet();
      });
    });
  }

  protected onSettled(statement: PeriodStatement): void {
    this.settled = true;
    this.saved.emit(statement);
  }

  protected closeSheet(): void {
    this.settling.set(false);
    this.settled = false;
  }

  protected undo(): void {
    if (this.busy()) return;
    const { ownerId, period } = this.statement();
    this.busy.set(true);
    this.periods.undoComplement(ownerId, period.key).subscribe({
      next: (statement) => {
        this.leave();
        this.notifications.success('Repasse da diferença desfeito.');
        this.saved.emit(statement);
      },
      error: (err: unknown) => {
        this.leave();
        const message = this.apiErrors.messageFor(err, 'Não foi possível desfazer a diferença.');
        this.stale.emit();
        this.failed.emit(isAnswerLost(err) ? UNDO_LOST : message);
      },
    });
  }

  private leave(): void {
    this.busy.set(false);
    this.undoing.set(false);
  }

  protected money(cents: number): string {
    return formatBRL(cents);
  }

  protected date(iso: string): string {
    return fullDate(iso);
  }
}
