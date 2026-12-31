import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { PayoutToMark, PeriodStatement } from '../../types/owner-period.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { cannotMark } from '../../utils/payout-edit-view';
import { ComplementSheet } from './complement-sheet';
import { ChangePayoutDatesSheet } from './change-payout-dates-sheet';
import { MarkPayoutSheet } from './mark-payout-sheet';

/** Até um ano de semanas para trás, para achar o repasse cujas datas mudaram (o máximo do back). */
const HISTORY_LIMIT = 52;

/**
 * O repasse a marcar. `totalCents` só com o total de um extrato já lido; quem tem uma linha de lista
 * manda `null`, porque ela pode ter ficado velha, e a folha espera o extrato.
 */
export type PayoutToOpen = Omit<PayoutToMark, 'totalCents'> & { totalCents: number | null };

/**
 * "Marcar como repassado" a partir de uma lista: a folha de marcar, a de "Mudar datas" que ela
 * abre e a releitura quando o back recusa porque o repasse mudou. A página chama `open(...)` e se
 * recarrega em `changed`.
 */
@Component({
  selector: 'app-payout-mark-flow',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChangePayoutDatesSheet, ComplementSheet, MarkPayoutSheet],
  host: { class: 'contents' },
  template: `
    @if (marking(); as row) {
      <app-mark-payout-sheet
        [ownerId]="row.ownerId"
        [ownerName]="row.ownerName"
        [period]="row.period"
        [totalCents]="row.totalCents"
        [pixKeyMasked]="row.pixKeyMasked"
        [reloading]="reloading()"
        (done)="changed.emit()"
        (changeDates)="changeDates(row)"
        (stale)="rereadMark(row)"
        (closed)="closeMark()"
      />
    }

    @if (settling(); as s) {
      <app-complement-sheet [statement]="s" (done)="changed.emit()" (stale)="rereadSettle(s)" (closed)="settling.set(null)" />
    }

    @if (changing(); as row) {
      <app-change-payout-dates-sheet
        [ownerId]="row.ownerId"
        [ownerName]="row.ownerName"
        [period]="row.period"
        (done)="changed.emit()"
        (stale)="changed.emit()"
        (closed)="changing.set(null)"
      />
    }
  `,
})
export class PayoutMarkFlow {
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  /** Quem saiu da página não recebe aviso nem recarga do que ainda estava sendo lido. */
  private readonly destroyRef = inject(DestroyRef);
  private readonly today = todayInBusinessTz();

  /** Marcado, datas mudadas ou recusado: os valores da página podem ser outros. */
  readonly changed = output<void>();

  /** O repasse cujo extrato está sendo lido para abrir a folha. */
  readonly opening = signal<PayoutToOpen | null>(null);
  protected readonly marking = signal<PayoutToMark | null>(null);
  /** O repassado antes de terminar, com diferença a repassar. */
  protected readonly settling = signal<PeriodStatement | null>(null);
  /** Marcar foi recusado e o repasse está sendo lido de novo. */
  protected readonly reloading = signal(false);
  protected readonly changing = signal<PayoutToOpen | null>(null);

  /** O total que a folha mostra e manda é sempre o de um extrato: o já lido ou o lido agora. */
  open(row: PayoutToOpen): void {
    if (row.totalCents !== null) {
      this.opening.set(null);
      this.marking.set({ ...row, totalCents: row.totalCents });
      return;
    }
    this.opening.set(row);
    this.periods
      .statement(row.ownerId, row.period.key)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          if (this.opening() !== row) return;
          this.opening.set(null);
          if (!this.present(s)) this.changed.emit();
        },
        error: (err: unknown) => {
          if (this.opening() !== row) return;
          this.opening.set(null);
          this.notifications.error(this.apiErrors.messageFor(err, 'Não foi possível abrir este repasse.'));
        },
      });
  }

  /** A página mudou de período: a leitura em curso não abre mais nada. */
  cancelOpening(): void {
    this.opening.set(null);
  }

  /**
   * Marcar foi recusado porque o repasse mudou: ele pode estar em outra página da lista, então
   * a folha espera o extrato do proprietário no dia em que o período começava.
   */
  protected rereadMark(open: PayoutToMark): void {
    const day = open.period.start;
    this.reloading.set(true);
    this.changed.emit();
    this.periods
      .periods(open.ownerId, HISTORY_LIMIT)
      .pipe(
        switchMap((rows) => {
          const now = rows.find((r) => r.period.start <= day && day <= r.period.end) ?? open;
          return this.periods.statement(open.ownerId, now.period.key);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (s) => {
          if (this.marking() !== open) return;
          this.reloading.set(false);
          this.present(s);
        },
        error: (err: unknown) => {
          if (this.marking() !== open) return;
          this.closeMark();
          this.notifications.error(
            this.apiErrors.messageFor(err, 'O repasse mudou e não deu para ler como ele ficou. Nada foi marcado.'),
          );
        },
      });
  }

  /** A folha da diferença vale para o repassado antes do fim; o resto é o marcar. Se não dá mais para marcar, fecha e diz o motivo. */
  private present(s: PeriodStatement): boolean {
    const settle = s.complement?.canSettle ? s : null;
    this.settling.set(settle);
    const blocked = settle ? null : cannotMark(s, this.today);
    this.marking.set(blocked || settle ? null : s);
    if (blocked) this.notifications.warning(blocked);
    return !blocked;
  }

  /** A diferença mudou: a folha recebe a de agora, ou sai e diz por quê. */
  protected rereadSettle(s: PeriodStatement): void {
    this.changed.emit();
    this.periods
      .statement(s.ownerId, s.period.key)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (now) => {
          if (this.settling() !== s) return;
          this.settling.set(now.complement?.canSettle ? now : null);
          if (!now.complement?.canSettle) this.notifications.warning('Não há mais diferença a repassar neste período.');
        },
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }

  protected closeMark(): void {
    this.marking.set(null);
    this.reloading.set(false);
  }

  /** "Mudar" na folha de marcar (ela sai e entra a de "Mudar datas") ou direto da página. */
  changeDates(row: PayoutToOpen): void {
    this.cancelOpening();
    this.closeMark();
    this.changing.set(row);
  }
}
