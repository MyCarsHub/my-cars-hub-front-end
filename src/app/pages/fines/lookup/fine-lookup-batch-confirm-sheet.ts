import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiErrorService } from '../../../services/api-error.service';
import { parseApiError } from '../../../services/api-error';
import { batchRejection } from '../../../services/fine-lookup-batch.service';
import { FineLookupBatchRunner } from '../../../services/fine-lookup-batch-runner.service';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import { LOOKUP_SHEET_CONFIRM, LOOKUP_SHEET_PRIMARY, LOOKUP_SHEET_SECONDARY } from './fine-lookup-row-card';
import { PickedCar, PlatformLimit, batchConfirm, oldestFirst } from './fine-lookup-batch-plan';
import { FineLookupPlate } from './fine-lookup-plate';
import { LookupStepChrome, emitStepChrome } from './fine-lookup-now-step';
import { brlFromCents } from '../../../utils/fine-display';
import { perVehicleTotal } from './fine-lookup-pricing-copy';

const GENERIC_ERROR = 'Não foi possível buscar agora. Tente de novo mais tarde.';

/**
 * Passo 2 do modal "Buscar agora" (`FineLookupNowModal`, canvas "Multas: redesenho (15/12)",
 * `MultRedBuscarAgora` b): o total, a linha do limite, os carros com o preço de cada um e
 * "Voltar e mudar os carros". Antes, folha própria — a confirmação do lote (canvas "Buscar agora em lote (15/12)", prancha 40): um título, um
 * total grande, UMA linha ("Sobra R$ Y do seu limite este mês"), Cancelar e Buscar. Passou do
 * limite: "Buscar só N", com os carros há mais tempo sem conferência. Nenhum cabe: Buscar
 * desligado. Limite acabou: "Aumentar o limite" só para o dono. No "Ver como" do admin a linha
 * diz que a plataforma paga.
 */
@Component({
  selector: 'app-fine-lookup-batch-confirm-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FineLookupPlate],
  template: `
      <div class="flex flex-col gap-3 outline-none" data-lookup-step="confirm" tabindex="-1" data-batch-confirm [attr.data-batch-mode]="view().mode">
        <p
          class="m-0 font-display text-[40px] leading-[1.1] font-semibold tracking-tight text-fg tabular-nums"
          data-batch-total
        >
          {{ view().total }}
        </p>
        @if (breakdown(); as b) {
          <p class="m-0 text-[15px] leading-normal text-fg-body" data-batch-breakdown>{{ b }}</p>
        }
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
        <ul class="-mx-5 lg:-mx-6 m-0 p-0 list-none flex flex-col" aria-label="Carros desta busca" data-batch-cars>
          @for (car of cars(); track car.id) {
            <li class="flex items-center gap-3 min-h-[56px] px-5 lg:px-6 py-1.5" [attr.data-batch-car]="car.id">
              <app-fine-lookup-plate [plate]="car.plate" />
              <b class="flex-1 min-w-0 text-[15px] font-semibold text-fg truncate"
                ><span class="sr-only">Placa {{ car.plate }}. </span>{{ car.model }}</b
              >
              <span class="text-[15px] text-fg-muted tabular-nums whitespace-nowrap">{{ unitPrice() }}</span>
            </li>
          }
        </ul>
      </div>

      <ng-template #footer>
      <div class="grid grid-cols-2 gap-2 pt-2">
        @if (view().showRun) {
          <!-- Canvas 15/12: o verde inteiro em cima, "Voltar e mudar os carros" embaixo. -->
          <button
            type="button"
            [class]="btnConfirm + ' col-span-2'"
            data-batch-run
            [disabled]="view().runDisabled || sending()"
            [attr.aria-describedby]="view().runDisabled ? 'fine-lookup-batch-line' : null"
            (click)="run()"
          >
            {{ view().runLabel }}
          </button>
          <button
            type="button"
            [class]="btnBack"
            data-batch-cancel
            data-batch-back
            [disabled]="sending()"
            (click)="back.emit()"
          >
            Voltar e mudar os carros
          </button>
        } @else if (view().raiseButton) {
          <button
            type="button"
            [class]="btnSecondary"
            data-batch-close
            (click)="closeRequested.emit()"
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
            (click)="closeRequested.emit()"
          >
            Fechar
          </button>
        }
      </div>
      </ng-template>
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

  /** Fechar o modal (Fechar). */
  readonly closeRequested = output<void>();
  /** "Voltar": de volta à escolha, com os mesmos carros marcados. */
  readonly back = output<void>();
  /** Título, rodapé e envio em voo para a moldura do modal. */
  readonly chrome = output<LookupStepChrome>();
  /** O lote saiu: o modal passa ao progresso. */
  readonly started = output<void>();
  /** O servidor recusou carros (id → código): quem usa volta à escolha com eles apagados. */
  readonly blocked = output<ReadonlyMap<string, string>>();
  /** "Aumentar o limite": quem usa abre "Configurar" no limite. */
  readonly raiseLimit = output<void>();

  private readonly footer = viewChild<TemplateRef<unknown>>('footer');

  protected readonly btnPrimary = LOOKUP_SHEET_PRIMARY;
  protected readonly btnSecondary = LOOKUP_SHEET_SECONDARY;
  protected readonly btnConfirm = LOOKUP_SHEET_CONFIRM;
  protected readonly btnBack =
    'col-span-2 inline-flex items-center justify-center min-h-[44px] rounded-xl text-[15px] font-semibold ' +
    'text-fg-soft hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-60';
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

  protected readonly unitPrice = computed(() =>
    this.platformPaid() ? 'Plataforma' : `${brlFromCents(this.usage().manualUnitPriceCents)} por veículo`,
  );

  protected readonly breakdown = computed(() =>
    this.platformPaid() ? null : perVehicleTotal(this.usage().manualUnitPriceCents, this.cars().length),
  );

  constructor() {
    emitStepChrome(
      () => ({ title: this.view().title, subtitle: null, footer: this.footer() ?? null, busy: this.sending() }),
      (c) => this.chrome.emit(c),
    );
  }

  protected raise(): void {
    this.raiseLimit.emit();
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
        return;
      case 'invalid':
        this.error.set(GENERIC_ERROR);
        return;
    }
  }
}
