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
import { HttpErrorResponse } from '@angular/common/http';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { FineLookupNowRunner } from '../../../services/fine-lookup-now-runner.service';
import { limitFromErrorBody } from '../../../types/fine-lookup-pending-fields';
import {
  FINES_MANUAL_CAP_REACHED,
  FINES_MANUAL_VEHICLE_LIMIT,
  FineLookupLimitReason,
  FineLookupUsage,
  FineManualLookupResult,
} from '../../../types/fine-lookup.types';
import { brlFromCents } from '../../../utils/fine-display';
import { dayMonth, newFinesText } from './fine-lookup-usage-copy';
import { nowBudget, nowLimit } from './fine-lookup-now-budget';
import { perVehicleTotal } from './fine-lookup-pricing-copy';

type Step = 'confirm' | 'running' | 'found' | 'none' | 'failed' | 'waiting';

/** O 400 de limite: a folha mostra o estado de limite e o card guarda a frase única com a data. */
export interface FineLookupLimitHit {
  reason: FineLookupLimitReason;
  availableOn: string | null;
}

const BTN =
  'inline-flex items-center justify-center min-h-[48px] px-5 rounded-xl text-sm font-semibold ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-60';
const BTN_PRIMARY = `${BTN} bg-primary-500 hover:bg-primary-600 text-white`;
const BTN_SECONDARY = `${BTN} border border-edge text-fg-soft hover:bg-surface-muted`;
/** Canvas "Multas: redesenho (15/12)": "Buscar por <preço do servidor>" é verde, como o botão que abriu. */
const BTN_CONFIRM = `${BTN} bg-emerald-700 hover:bg-emerald-800 text-white`;

/**
 * FEAT-0617 — "Buscar agora" de um carro (canvas Fase 2, pranchas 11, 12 e 18): confirmação
 * com o preço e o gasto do mês, a espera, e os quatro resultados — achou multa, nada novo,
 * sem resposta (não cobra) e demorando. Cobra só quando o sistema nacional responde.
 *
 * Fora do canvas por falta de dado na resposta: o cartão da multa achada dentro da folha (a
 * resposta traz só a contagem; "Ver na lista" leva à lista que já a mostra).
 */
@Component({
  selector: 'app-fine-lookup-now-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, KvList, StatusChip],
  styles: `
    [appKvList] dt small { display: block; font-size: 14px; color: var(--color-fg-subtle); margin-top: 2px; }
  `,
  template: `
    <app-bottom-sheet
      #sheetRef
      [title]="title()"
      [subtitle]="subtitle()"
      [busy]="running()"
      (closed)="closed.emit()"
    >
      @switch (step()) {
        @case ('confirm') {
          <div class="flex flex-col gap-3" data-now-confirm>
            @if (limit(); as lim) {
              <app-status-chip [tone]="lim.near ? 'amber' : 'red'" class="self-start" data-now-limit-chip>{{
                lim.near ? 'Limite quase no fim' : 'Limite atingido'
              }}</app-status-chip>
              <p id="fine-lookup-now-lead" class="text-[15.5px] leading-normal text-fg" data-now-limit>
                {{ lim.text }}
                @if (lim.backOn; as on) {
                  O limite volta em <b class="font-semibold" data-now-back-on>{{ on }}</b>.
                }
              </p>
            } @else {
              <p id="fine-lookup-now-lead" class="text-[15.5px] leading-normal text-fg" data-now-lead>
                Esta busca custa <b class="font-semibold" data-now-price>{{ breakdown() }}</b> e entra na sua
                próxima fatura.
                @if (budget(); as b) {
                  Você ainda pode gastar <b class="font-semibold" data-now-left>{{ b.left }}</b> de {{ b.cap }}
                  este mês.
                }
              </p>
            }
            @if (budget(); as b) {
              <div class="flex flex-col gap-2" data-now-budget>
                <div class="flex justify-between gap-3 text-sm text-fg-muted">
                  <span>Buscar agora em {{ b.month }}</span>
                  <b class="font-semibold text-fg tabular-nums whitespace-nowrap" data-now-spent>{{ b.spentOf }}</b>
                </div>
                <div class="h-2 rounded-full bg-surface-sunken next:bg-placeholder-fill overflow-hidden" aria-hidden="true">
                  <i class="block h-full rounded-full bg-primary-500" [style.width.%]="b.percent"></i>
                </div>
              </div>
            }
            @if (limit(); as lim) {
              @if (lim.reason === 'SPEND') {
                <p class="text-sm text-fg-muted">A busca automática continua no dia marcado.</p>
                @if (isOwner()) {
                  <button
                    type="button"
                    data-now-raise
                    class="self-start inline-flex items-center min-h-[44px] text-sm font-semibold text-primary-700
                           dark:text-primary-300 underline underline-offset-[3px] rounded
                           focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                    (click)="raise()"
                  >Aumentar o limite</button>
                } @else {
                  <p class="text-sm text-fg-muted" data-now-owner-only>Só o dono da conta pode mudar o limite.</p>
                }
              }
            } @else {
              <p class="text-sm text-fg-muted">Só cobra se a busca responder.</p>
            }
          </div>
          @if (error(); as err) {
            <p class="mt-2 text-sm text-red-700 dark:text-red-300" role="alert" data-now-error>{{ err }}</p>
          }
        }
        @case ('running') {
          <div class="grid place-items-center py-4" role="status" aria-label="Buscando">
            <span class="size-11 rounded-full border-4 border-surface-sunken border-t-primary-500 animate-spin motion-reduce:animate-none" aria-hidden="true"></span>
          </div>
        }
        @case ('failed') {
          <app-status-chip tone="neutral" data-now-not-billed>Não cobrado</app-status-chip>
        }
        @case ('found') {
          @if (billed(); as amount) {
            <dl appKvList flush data-now-billed>
              <div>
                <dt>Cobrado<small>Na próxima fatura da assinatura</small></dt>
                <dd>{{ amount }}</dd>
              </div>
            </dl>
          } @else {
            <app-status-chip tone="neutral" data-now-not-billed>Não cobrado</app-status-chip>
          }
        }
        @case ('none') {
          @if (billed(); as amount) {
            <dl appKvList flush data-now-billed>
              <div>
                <dt>Cobrado<small>Na próxima fatura da assinatura</small></dt>
                <dd>{{ amount }}</dd>
              </div>
            </dl>
          } @else {
            <app-status-chip tone="neutral" data-now-not-billed>Não cobrado</app-status-chip>
          }
        }
      }

      <div sheetFooter class="flex flex-col-reverse gap-2 pt-2 lg:flex-row lg:justify-end lg:gap-3">
        @switch (step()) {
          @case ('confirm') {
            <button type="button" [class]="btnSecondary" (click)="sheetRef.requestClose()">Cancelar</button>
            <button
              type="button"
              [class]="btnConfirm"
              data-now-run
              [disabled]="running() || !!limit()"
              [attr.aria-describedby]="limit() ? 'fine-lookup-now-lead' : null"
              [attr.aria-busy]="running() ? 'true' : null"
              (click)="run()"
            >Buscar · {{ price() }} por veículo</button>
          }
          @case ('running') {
            <button type="button" [class]="btnSecondary" data-now-close-running (click)="sheetRef.requestClose(true)">Fechar</button>
          }
          @case ('found') {
            <button type="button" [class]="btnPrimary" data-now-close (click)="sheetRef.requestClose()">Ver na lista</button>
          }
          @case ('failed') {
            <button type="button" [class]="btnSecondary" (click)="sheetRef.requestClose()">Fechar</button>
            <button type="button" [class]="btnPrimary" data-now-retry (click)="retry()">Tentar de novo</button>
          }
          @default {
            <button type="button" [class]="btnPrimary" data-now-close (click)="sheetRef.requestClose()">Fechar</button>
          }
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class FineLookupNowSheet {
  private readonly runner = inject(FineLookupNowRunner);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly vehicleId = input.required<string>();
  readonly plate = input.required<string>();
  readonly priceCents = input.required<number>();
  readonly usage = input<FineLookupUsage | null>(null);
  /** Só o dono muda o limite de gasto: o gerente lê a frase, sem o link. */
  readonly isOwner = input(false);
  readonly closed = output<void>();
  /** "Aumentar o limite": a folha fecha e quem usa abre "Configurar" no limite. */
  readonly raiseLimit = output<void>();
  /**
   * A busca saiu (com ou sem resposta) com a folha aberta. Quem relê a tela ouve o
   * `FineLookupNowRunner`, que avisa mesmo depois de a folha fechar.
   */
  readonly done = output<FineManualLookupResult>();
  /** Bateu num limite do mês (400): a folha mostra o estado de limite e o card relê. */
  readonly limited = output<FineLookupLimitHit>();

  private readonly sheet = viewChild.required<BottomSheet>('sheetRef');

  protected readonly step = signal<Step>('confirm');
  protected readonly result = signal<FineManualLookupResult | null>(null);
  protected readonly error = signal<string | null>(null);
  /** O 400 de limite do POST: vence a conta feita com o uso. */
  private readonly limitHit = signal<FineLookupLimitHit | null>(null);

  protected readonly btnPrimary = BTN_PRIMARY;
  protected readonly btnSecondary = BTN_SECONDARY;
  protected readonly btnConfirm = BTN_CONFIRM;

  protected readonly price = computed(() => brlFromCents(this.priceCents()));
  /** "R$ 5,36 por veículo × 1 veículo = R$ 5,36": nunca o preço solto. */
  protected readonly breakdown = computed(() => perVehicleTotal(this.priceCents(), 1));
  protected readonly budget = computed(() => nowBudget(this.usage(), this.priceCents()));
  /** Passaria do limite, limite atingido, ou o 400 disse: "Buscar" desligado. */
  protected readonly limit = computed(() => nowLimit(this.budget(), this.limitHit(), this.price()));
  /**
   * O valor cobrado por ESTA busca, ou `null` quando nada foi cobrado: sem resposta, ou pedido
   * repetido (`replayed`, devolve a busca anterior sem nova cobrança).
   */
  protected readonly billed = computed(() => {
    const r = this.result();
    if (!r || !r.billed || r.replayed || r.priceCents <= 0) return null;
    return brlFromCents(r.priceCents);
  });

  protected readonly running = computed(() => this.step() === 'running');

  protected readonly title = computed(() => {
    const plate = this.plate();
    switch (this.step()) {
      case 'running':
        return `Buscando multas do ${plate}…`;
      case 'found': {
        const n = this.result()?.run.finesCreated ?? 0;
        return `${newFinesText(n).replace(/^\w/, (c) => c.toUpperCase())} no ${plate}`;
      }
      case 'none':
        return `Nenhuma multa nova no ${plate}`;
      case 'failed':
        return 'A busca não respondeu';
      case 'waiting':
        return 'A resposta está demorando';
      default: {
        const limit = this.limit();
        if (limit) {
          if (limit.reason === 'VEHICLE') return 'O limite deste carro acabou';
          return limit.near ? 'Esta busca passa do seu limite' : 'O limite do Buscar agora acabou';
        }
        return `Buscar multas do ${plate} agora?`;
      }
    }
  });

  protected readonly subtitle = computed(() => {
    switch (this.step()) {
      case 'running':
        return 'Pode fechar. O resultado aparece na lista e no sino.';
      case 'found':
        return (this.result()?.run.finesCreated ?? 0) === 1
          ? 'Ela já entrou na lista do carro e nas pendências.'
          : 'Elas já entraram na lista do carro e nas pendências.';
      case 'none':
        return `O sistema nacional não tem multa nova deste carro até hoje, ${dayMonth(this.result()?.run.date)}.`;
      case 'failed':
        return 'O sistema nacional não respondeu agora. Nada foi cobrado. Tente de novo mais tarde.';
      case 'waiting':
        return 'Pode fechar. Quando chegar, avisamos no sino e a multa, se houver, entra na lista. Só cobra se a busca responder.';
      default:
        return this.limit() ? null : 'Multas do sistema nacional. Leva até 1 minuto.';
    }
  });

  protected raise(): void {
    this.raiseLimit.emit();
    this.sheet().requestClose();
  }

  protected retry(): void {
    this.error.set(null);
    this.step.set('confirm');
  }

  protected run(): void {
    // Dois toques rápidos: só o primeiro sai (o runner também reaproveita a busca em voo).
    if (this.step() !== 'confirm' || this.limit()) return;
    this.error.set(null);
    this.step.set('running');
    this.runner
      .run(this.vehicleId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.result.set(r);
          this.step.set(stepFor(r));
          this.done.emit(r);
        },
        error: (err: unknown) => this.onError(err),
      });
  }

  private onError(err: unknown): void {
    const parsed = parseApiError(err);
    if (parsed.status !== 400) {
      // 401/403/5xx: o interceptor mostra o toast; a folha volta à confirmação.
      this.step.set('confirm');
      return;
    }
    this.apiErrors.claim(err);
    const body = err instanceof HttpErrorResponse ? err.error : null;
    const limit = limitFromErrorBody(body) ?? limitFromCode(parsed.code);
    if (limit) {
      // Antes a folha fechava; agora mostra o estado de limite com a data (canvas 14/12).
      this.limitHit.set(limit);
      this.step.set('confirm');
      this.limited.emit(limit);
      return;
    }
    this.step.set('confirm');
    this.error.set(parsed.message ?? 'Não foi possível buscar agora. Tente de novo mais tarde.');
  }
}

function stepFor(r: FineManualLookupResult): Step {
  switch (r.run.outcome) {
    case 'COMPLETED':
    case 'NOT_FOUND':
      return r.run.finesCreated > 0 ? 'found' : 'none';
    case 'PENDING':
    case 'CLAIMED':
      return 'waiting';
    default:
      return 'failed';
  }
}

/** Sem o FEAT-0641 no ar, o código diz o motivo; a data fica de fora (a frase não a inventa). */
function limitFromCode(code: string | null): FineLookupLimitHit | null {
  if (code === FINES_MANUAL_VEHICLE_LIMIT) return { reason: 'VEHICLE', availableOn: null };
  if (code === FINES_MANUAL_CAP_REACHED) return { reason: 'SPEND', availableOn: null };
  return null;
}
