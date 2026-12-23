import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { StatusChip, StatusChipTone } from '../../../components/core/status-chip/status-chip';
import { FineLookupBatchRunner } from '../../../services/fine-lookup-batch-runner.service';
import { brlFromCents } from '../../../utils/fine-display';
import { carsLabel, foundText } from './fine-lookup-batch-plan';
import { LOOKUP_SHEET_PRIMARY, LOOKUP_SHEET_SECONDARY } from './fine-lookup-row-card';
import { FineLookupPlate } from './fine-lookup-plate';
import { LookupStepChrome, emitStepChrome } from './fine-lookup-now-step';

interface ProgressRow {
  readonly id: string;
  readonly plate: string;
  readonly model: string;
  readonly queued: boolean;
  readonly tone: StatusChipTone;
  readonly chip: string;
  readonly sub: string;
}

/**
 * Passo 3 do modal "Buscar agora" (`FineLookupNowModal`, `MultRedBuscarAgora` c). O lote carro a carro (canvas "Buscar agora em lote (15/12)", prancha 41): na fila, buscando,
 * pronto ("2 multas novas" / "Nada novo") ou "Não cobrado". Pode fechar: o
 * `FineLookupBatchRunner` continua lendo e reabrir mostra o mesmo lote.
 */
@Component({
  selector: 'app-fine-lookup-batch-progress-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip, FineLookupPlate],
  template: `
      <div class="flex flex-col gap-4 outline-none" data-lookup-step="progress" tabindex="-1" data-batch-progress>
        <p class="m-0 -mt-2 text-[15px] leading-normal text-fg-muted" role="status" data-batch-sub>
          {{ sub() }}
        </p>
        <div class="h-1.5 rounded-full bg-surface-sunken next:bg-placeholder-fill overflow-hidden" aria-hidden="true">
          <i
            class="block h-full rounded-full bg-primary-500 transition-[width] motion-reduce:transition-none"
            [style.width.%]="percent()"
          ></i>
        </div>
        <ul class="-mx-5 lg:-mx-6 m-0 p-0 list-none flex flex-col" aria-label="Carros do lote">
          @for (r of rows(); track r.id) {
            <li
              class="flex items-center gap-3 min-h-[56px] px-5 lg:px-6 py-1.5"
              [attr.data-batch-row]="r.id"
            >
              <app-fine-lookup-plate [plate]="r.plate" [class.opacity-55]="r.queued" />
              <span class="flex-1 min-w-0">
                <b
                  class="block text-[15px] font-semibold text-fg truncate"
                  [class.opacity-55]="r.queued"
                  ><span class="sr-only">Placa {{ r.plate }}. </span>{{ r.model }}</b
                >
                @if (r.sub) {
                  <small class="block text-[13px] text-fg-subtle mt-0.5">{{ r.sub }}</small>
                }
              </span>
              <app-status-chip [tone]="r.tone" data-batch-chip>{{ r.chip }}</app-status-chip>
            </li>
          }
        </ul>
        @if (done()) {
          <p class="m-0 text-[15px] leading-normal text-fg-muted" data-batch-charged>
            {{ charged() }}
          </p>
        }
      </div>

      <ng-template #footer>
      <div class="grid grid-cols-2 gap-2 pt-2">
        @if (error()) {
          <button
            type="button"
            [class]="btnSecondary"
            data-batch-close
            (click)="closeRequested.emit()"
          >
            Fechar
          </button>
          <button type="button" [class]="btnPrimary" data-batch-retry (click)="retry()">
            Tentar de novo
          </button>
        } @else if (done()) {
          <button
            type="button"
            [class]="btnSecondary"
            data-batch-close
            (click)="closeRequested.emit()"
          >
            Fechar
          </button>
          <!-- Canvas 15/12, prancha 41: "Ver multas" leva à lista simples, sem filtro. -->
          <button type="button" [class]="btnPrimary" data-batch-see (click)="seeFines()">
            Ver multas
          </button>
        } @else {
          <button
            type="button"
            [class]="btnSecondary + ' col-span-2'"
            data-batch-continue
            (click)="closeRequested.emit()"
          >
            Fechar e continuar
          </button>
        }
      </div>
      </ng-template>
      @if (!done() && !error()) {
        <p class="m-0 mt-3 text-[13px] text-fg-subtle" data-batch-later>
          Avisamos no sino quando terminar. O andamento fica no cartão Busca de multas.
        </p>
      }
  `,
})
export class FineLookupBatchProgressSheet {
  private readonly runner = inject(FineLookupBatchRunner);
  private readonly router = inject(Router);
  private readonly footer = viewChild<TemplateRef<unknown>>('footer');

  /** Fechar o modal (a busca continua no `FineLookupBatchRunner`). */
  readonly closeRequested = output<void>();
  /** Título e rodapé para a moldura do modal. */
  readonly chrome = output<LookupStepChrome>();

  protected readonly btnPrimary = LOOKUP_SHEET_PRIMARY;
  protected readonly btnSecondary = LOOKUP_SHEET_SECONDARY;

  protected readonly done = this.runner.done;
  protected readonly error = this.runner.error;

  private readonly total = computed(
    () => this.runner.status()?.total ?? this.runner.batch()?.cars.length ?? 0,
  );

  protected readonly rows = computed<ProgressRow[]>(() => {
    const items = this.runner.items();
    return (this.runner.batch()?.cars ?? []).map((c) => {
      const it = items.get(c.id);
      const base = { id: c.id, plate: c.plate, model: c.model, queued: false, sub: '' };
      switch (it?.status) {
        case 'RUNNING':
          return { ...base, tone: 'blue', chip: 'Buscando' };
        case 'DONE':
          return it.newFines > 0
            ? { ...base, tone: 'amber', chip: foundText(it.newFines) }
            : { ...base, tone: 'green', chip: 'Nada novo' };
        case 'FAILED':
          return { ...base, tone: 'neutral', chip: 'Não cobrado', sub: 'O sistema não respondeu' };
        default:
          return { ...base, queued: true, tone: 'neutral', chip: 'Na fila' };
      }
    });
  });

  private readonly found = computed(() => this.runner.status()?.newFines ?? 0);

  protected readonly percent = computed(() => {
    const n = this.total();
    return n ? Math.round((100 * this.runner.settledCount()) / n) : 0;
  });

  protected readonly title = computed(() =>
    this.done() ? 'Busca concluída' : `Buscando ${carsLabel(this.total())}`,
  );

  protected readonly sub = computed(() => {
    const n = this.total();
    if (this.error())
      return `Não foi possível atualizar · ${this.runner.settledCount()} de ${n} prontos.`;
    return this.done()
      ? `${foundText(this.found())} em ${carsLabel(n)}.`
      : `${this.runner.settledCount()} de ${n} prontos. Pode fechar: a busca continua.`;
  });

  protected readonly charged = computed(() => {
    if (this.runner.platformPaid()) return 'Pago pela plataforma: entra nos custos do admin.';
    const cents = this.runner.status()?.chargedCents ?? 0;
    return `Cobrado ${brlFromCents(cents)} na próxima fatura. Sem resposta não cobra.`;
  });

  constructor() {
    emitStepChrome(
      () => ({ title: this.title(), subtitle: null, footer: this.footer() ?? null, busy: false }),
      (c) => this.chrome.emit(c),
    );
  }

  /** "Ver multas": a lista de multas, sem filtro; o modal fecha. */
  protected seeFines(): void {
    void this.router.navigate(['/multas']);
    this.closeRequested.emit();
  }

  protected retry(): void {
    this.runner.retryPolling();
  }
}
