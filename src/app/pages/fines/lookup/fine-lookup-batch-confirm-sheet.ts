import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import { parseApiError } from '../../../services/api-error';
import { batchRejection } from '../../../services/fine-lookup-batch.service';
import { FineLookupBatchRunner } from '../../../services/fine-lookup-batch-runner.service';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import { LOOKUP_SHEET_CONFIRM, LOOKUP_SHEET_PRIMARY, LOOKUP_SHEET_SECONDARY } from './fine-lookup-row-card';
import { PickedCar, PlatformLimit, batchConfirm, oldestFirst } from './fine-lookup-batch-plan';

const GENERIC_ERROR = 'Não foi possível buscar agora. Tente de novo mais tarde.';

/**
 * A confirmação do lote (canvas "Buscar agora em lote (15/12)", prancha 40): um título, um
 * total grande, UMA linha ("Sobra R$ Y do seu limite este mês"), Cancelar e Buscar. Passou do
 * limite: "Buscar só N", com os carros há mais tempo sem conferência. Nenhum cabe: Buscar
 * desligado. Limite acabou: "Aumentar o limite" só para o dono. No "Ver como" do admin a linha
 * diz que a plataforma paga.
 */
@Component({
  selector: 'app-fine-lookup-batch-confirm-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet],
  template: `
    <app-bottom-sheet #sheetRef [title]="view().title" [busy]="sending()" (closed)="closed.emit()">
      <div class="flex flex-col gap-3" data-batch-confirm [attr.data-batch-mode]="view().mode">
        <p
          class="m-0 font-display text-[40px] leading-[1.1] font-semibold tracking-tight text-fg tabular-nums"
          data-batch-total
        >
          {{ view().total }}
        </p>
        <p
          id="fine-lookup-batch-line"
          class="m-0 text-[15px] leading-normal text-fg-muted"
          data-batch-line
        >
          {{ view().line }}
        </p>
        @if (view().raiseLink) {
          <button
            type="button"
            data-batch-raise
            class="self-start inline-flex items-center min-h-[44px] text-sm font-semibold text-primary-700
                   dark:text-primary-300 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            (click)="raise()"
          >
            Aumentar o limite
          </button>
        }
        @if (error(); as err) {
          <p class="m-0 text-sm text-fg-muted" role="alert" data-batch-error>
            {{ err }}
          </p>
        }
      </div>

      <div sheetFooter class="grid grid-cols-2 gap-2 pt-2">
        @if (view().showRun) {
          <button
            type="button"
            [class]="btnSecondary"
            data-batch-cancel
            (click)="sheetRef.requestClose()"
          >
            Cancelar
          </button>
          <button
            type="button"
            [class]="btnConfirm"
            data-batch-run
            [disabled]="view().runDisabled || sending()"
            [attr.aria-describedby]="view().runDisabled ? 'fine-lookup-batch-line' : null"
            (click)="run()"
          >
            {{ view().runLabel }}
          </button>
        } @else if (view().raiseButton) {
          <button
            type="button"
            [class]="btnSecondary"
            data-batch-close
            (click)="sheetRef.requestClose()"
          >
            Fechar
          </button>
          <button type="button" [class]="btnPrimary" data-batch-raise (click)="raise()">
            Aumentar o limite
          </button>
        } @else {
          <button
            type="button"
            [class]="btnSecondary + ' col-span-2'"
            data-batch-close
            (click)="sheetRef.requestClose()"
          >
            Fechar
          </button>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class FineLookupBatchConfirmSheet {
  private readonly runner = inject(FineLookupBatchRunner);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly cars = input.required<readonly PickedCar[]>();
  readonly usage = input.required<FineLookupUsage>();
  /** Só o dono muda o limite de gasto. */
  readonly isOwner = input(false);
  /** "Ver como" do admin: pago pela plataforma, sem limite da locadora. */
  readonly platformPaid = input(false);

  readonly closed = output<void>();
  /** O lote saiu: quem usa abre a folha de progresso. */
  readonly started = output<void>();
  /** O servidor recusou carros (id → código): quem usa volta à escolha com eles apagados. */
  readonly blocked = output<ReadonlyMap<string, string>>();
  /** "Aumentar o limite": quem usa abre Avançado. */
  readonly raiseLimit = output<void>();

  private readonly sheet = viewChild.required<BottomSheet>('sheetRef');

  protected readonly btnPrimary = LOOKUP_SHEET_PRIMARY;
  protected readonly btnSecondary = LOOKUP_SHEET_SECONDARY;
  protected readonly btnConfirm = LOOKUP_SHEET_CONFIRM;
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  /** O `fits` do 400 de lote acima do limite: a palavra final do servidor. */
  private readonly serverFits = signal<number | null>(null);
  /** "Ver como": o 400 de limite da plataforma (mês ou sessão de suporte). */
  private readonly platformLimit = signal<PlatformLimit | null>(null);

  protected readonly view = computed(() => {
    const u = this.usage();
    return batchConfirm({
      count: this.cars().length,
      priceCents: u.manualUnitPriceCents,
      spentCents: u.manualSpentCents,
      capCents: u.manualCapCents,
      isOwner: this.isOwner(),
      platformPaid: this.platformPaid(),
      serverFits: this.platformPaid() ? null : this.serverFits(),
      platformLimit: this.platformLimit(),
    });
  });

  protected raise(): void {
    this.raiseLimit.emit();
    this.sheet().requestClose();
  }

  protected run(): void {
    const v = this.view();
    if (this.sending() || !v.showRun || v.runDisabled) return;
    const partial = v.runCount < this.cars().length;
    const cars = partial ? oldestFirst(this.cars(), v.runCount) : [...this.cars()];
    if (cars.length === 0) return;
    this.error.set(null);
    this.sending.set(true);
    this.runner
      .start(cars)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.sending.set(false);
          this.started.emit();
          // `force`: o `[busy]` da folha só lê o `sending` novo na próxima detecção.
          this.sheet().requestClose(true);
        },
        error: (err: unknown) => this.onError(err),
      });
  }

  private onError(err: unknown): void {
    this.sending.set(false);
    const rejection = batchRejection(err);
    if (!rejection) {
      const parsed = parseApiError(err);
      if (parsed.status !== 400) return; // o interceptor mostra o toast
      this.apiErrors.claim(err);
      this.error.set(GENERIC_ERROR);
      return;
    }
    this.apiErrors.claim(err);
    switch (rejection.kind) {
      case 'over':
        // O gasto mudou no meio tempo: a folha mostra "Buscar só N" (ou nenhum cabe).
        this.serverFits.set(rejection.fits);
        return;
      case 'platform':
        this.platformLimit.set({ scope: rejection.scope, fits: rejection.fits });
        return;
      case 'blocked':
        this.blocked.emit(new Map(rejection.vehicles.map((v) => [v.vehicleId, v.code])));
        this.sheet().requestClose(true);
        return;
      case 'invalid':
        this.error.set(GENERIC_ERROR);
        return;
    }
  }
}
