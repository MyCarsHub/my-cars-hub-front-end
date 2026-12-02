import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { StatusChip, type StatusChipTone } from '../../../components/core/status-chip/status-chip';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import type {
  AdminChargeActionResult,
  AdminRetryableCharge,
} from '../../../types/admin-charges.types';
import { AdminChargesService } from './admin-charges.service';

/**
 * Where one charge of the batch stands. `info` (a success that generated nothing: already paid,
 * refunded, skipped) and `message` (an error) carry the server's own words.
 */
export type BatchRetryState =
  | 'queued'
  | 'running'
  | 'reissued'
  | 'synced'
  | 'slow'
  | 'info'
  | 'message'
  | 'skipped';

export interface BatchRetryRow {
  readonly charge: AdminRetryableCharge;
  readonly state: BatchRetryState;
  readonly message: string | null;
}

/** Chip text and tone per state (result per charge lives ONLY in the chip). */
const CHIP: Record<Exclude<BatchRetryState, 'message' | 'info'>, { text: string; tone: StatusChipTone }> = {
  queued: { text: 'Na fila', tone: 'neutral' },
  running: { text: 'Tentando agora', tone: 'orange' },
  reissued: { text: 'Gerada', tone: 'green' },
  synced: { text: 'Já existia no Asaas', tone: 'blue' },
  slow: { text: 'Asaas lento, tente depois', tone: 'amber' },
  skipped: { text: 'Não tentada', tone: 'neutral' },
};

const FALLBACK_ERROR = 'Não foi possível tentar de novo.';

/**
 * The outcome of a successful POST: `RETRIED` is "Gerada", or "Já existia no Asaas" when the
 * existing Asaas charge was adopted. Any other outcome (ALREADY_PAID, ALREADY_REFUNDED, SKIPPED)
 * shows the server's hint in a neutral chip.
 */
export function stateForResult(res: AdminChargeActionResult): { state: BatchRetryState; message: string | null } {
  if (res.outcome === 'RETRIED') return { state: res.adoptedExisting ? 'synced' : 'reissued', message: null };
  return { state: 'info', message: res.hint || res.outcome || FALLBACK_ERROR };
}

/** Codes that mean "Asaas is slow, try later": unavailable, or another try still in flight. */
const SLOW_CODES = new Set(['ASAAS_UNAVAILABLE', 'RETRY_IN_FLIGHT']);

/** A failed POST: ASAAS_UNAVAILABLE / RETRY_IN_FLIGHT = "Asaas lento"; anything else shows the server's message. */
export function stateForError(err: unknown): { state: BatchRetryState; message: string | null } {
  const parsed = parseApiError(err);
  if (parsed.code && SLOW_CODES.has(parsed.code)) return { state: 'slow', message: null };
  return { state: 'message', message: parsed.message || FALLBACK_ERROR };
}

/**
 * "Tentar de novo" em lote (canvas LoteProgresso / LoteDeskProgresso): a MESMA folha das ações
 * da cobrança (sobe de baixo no celular, diálogo no computador). Roda UMA de cada vez, com a
 * mesma chamada e a mesma permissão do "Tentar de novo" de hoje; o resultado de cada cobrança
 * fica só no chip. "Parar depois da atual" deixa a que está em voo terminar e não começa a
 * próxima. Ao terminar, avisa a página (`finished`) para recarregar a lista.
 */
@Component({
  selector: 'app-charge-retry-batch-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, StatusChip, BrlPipe],
  template: `
    <app-bottom-sheet
      [title]="title()"
      subtitle="Uma de cada vez. Cada uma procura no Asaas antes de criar, sem duplicar."
      [busy]="running()"
      [closable]="!running()"
      [quietScroll]="true"
      (closed)="closed.emit()"
    >
      <div class="flex flex-col gap-3" data-testid="batch-retry-sheet" [attr.data-done]="!running()">
        <div
          class="h-2 rounded-full bg-surface-strong overflow-hidden"
          role="progressbar"
          aria-label="Andamento"
          aria-valuemin="0"
          [attr.aria-valuemax]="rows().length"
          [attr.aria-valuenow]="settled()"
        >
          <i
            class="block h-full rounded-full bg-primary-500 transition-[width] duration-300 ease-[cubic-bezier(.32,.72,0,1)] motion-reduce:transition-none"
            [style.width.%]="percent()"
          ></i>
        </div>
        <p class="text-sm text-fg-subtle" role="status" aria-live="polite" data-testid="batch-summary">{{ summary() }}</p>
        <ul class="flex flex-col gap-1" role="list">
          @for (row of rows(); track row.charge.chargeId) {
            <li class="flex items-center gap-3 min-h-[52px]" data-testid="batch-row" [attr.data-state]="row.state">
              <span class="flex-1 min-w-0 flex flex-col">
                <b class="text-sm font-semibold text-fg break-words">{{ row.charge.companyName }}</b>
                <span class="text-[13px] text-fg-subtle tabular-nums">{{ dueText(row.charge.dueDate) }} · {{ row.charge.amountCents | brl }}</span>
              </span>
              <app-status-chip
                size="sm"
                class="max-w-[55%]"
                [tone]="tone(row)"
                [wrap]="row.state === 'message' || row.state === 'info'"
                data-testid="batch-chip"
              >{{ chipText(row) }}</app-status-chip>
            </li>
          }
        </ul>
      </div>
      <div sheetFooter class="flex flex-col lg:flex-row lg:justify-end gap-2">
        @if (running()) {
          <button
            type="button"
            data-testid="batch-stop"
            class="press min-h-11 px-4 rounded-xl bg-surface-sunken text-sm font-semibold text-fg-body
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400
                   disabled:opacity-40 disabled:cursor-not-allowed"
            [disabled]="stopRequested()"
            (click)="stop()"
          >{{ stopRequested() ? 'Para depois da atual…' : 'Parar depois da atual' }}</button>
        } @else {
          <button
            type="button"
            data-testid="batch-close"
            class="press min-h-11 px-4 rounded-xl bg-surface-sunken text-sm font-semibold text-fg-body
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            (click)="sheet()?.requestClose(true)"
          >Fechar</button>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class ChargeRetryBatchSheet implements OnInit {
  private readonly service = inject(AdminChargesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  /** The charges to retry, in the order they run. */
  readonly charges = input.required<readonly AdminRetryableCharge[]>();
  readonly closed = output<void>();
  /** The run ended (all done or stopped): the list behind should reload. */
  readonly finished = output<void>();

  protected readonly rows = signal<BatchRetryRow[]>([]);
  protected readonly running = signal(false);
  protected readonly stopRequested = signal(false);
  private destroyed = false;

  protected readonly sheet = viewChild(BottomSheet);
  /** The run ended early: what was left stayed "Não tentada". */
  private readonly stopped = signal(false);

  /** Charges with a final answer (not queued, not running, not skipped). */
  protected readonly settled = computed(
    () => this.rows().filter((r) => r.state !== 'queued' && r.state !== 'running' && r.state !== 'skipped').length,
  );
  protected readonly percent = computed(() => {
    const n = this.rows().length;
    return n ? Math.round((this.settled() / n) * 100) : 0;
  });

  protected readonly title = computed(() => {
    const n = this.rows().length;
    if (this.running()) {
      const current = Math.min(this.settled() + 1, n);
      return `Tentando de novo: ${current} de ${n}`;
    }
    return this.stopped() ? `Parou: ${this.settled()} de ${n}` : `Terminou: ${this.settled()} de ${n}`;
  });

  protected readonly summary = computed(() => {
    const rows = this.rows();
    const count = (s: BatchRetryState) => rows.filter((r) => r.state === s).length;
    const g = count('reissued');
    const ja = count('synced');
    const le = count('slow');
    const err = count('message');
    const other = count('info');
    const queued = count('queued');
    const skipped = count('skipped');
    return [
      g ? `${g} ${g === 1 ? 'gerada' : 'geradas'}` : '',
      ja ? `${ja} já existia no Asaas` : '',
      le ? `${le} para tentar depois` : '',
      other ? `${other} sem gerar (veja o motivo)` : '',
      err ? `${err} com erro` : '',
      queued ? `${queued} na fila` : '',
      skipped ? `${skipped} ${skipped === 1 ? 'não tentada' : 'não tentadas'}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });

  constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
  }

  ngOnInit(): void {
    this.rows.set(this.charges().map((charge) => ({ charge, state: 'queued', message: null })));
    if (this.rows().length === 0) return;
    this.running.set(true);
    this.runAt(0);
  }

  protected stop(): void {
    this.stopRequested.set(true);
  }

  protected chipText(row: BatchRetryRow): string {
    if (row.state === 'message' || row.state === 'info') return row.message ?? FALLBACK_ERROR;
    return CHIP[row.state].text;
  }

  protected tone(row: BatchRetryRow): StatusChipTone {
    if (row.state === 'message') return 'red';
    if (row.state === 'info') return 'neutral';
    return CHIP[row.state].tone;
  }

  protected dueText(iso: string | null): string {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  /** One at a time: the next POST starts only after the previous one answered. */
  private runAt(index: number): void {
    if (this.destroyed) return;
    const rows = this.rows();
    if (index >= rows.length) {
      this.finish();
      return;
    }
    if (this.stopRequested()) {
      this.rows.update((all) => all.map((r, i) => (i >= index ? { ...r, state: 'skipped' } : r)));
      this.stopped.set(true);
      this.finish();
      return;
    }
    this.patch(index, { state: 'running', message: null });
    this.service
      .retryInBatch(rows[index].charge.chargeId, { reason: 'GATEWAY_FAILURE', note: null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.patch(index, stateForResult(res));
          this.runAt(index + 1);
        },
        error: (err: HttpErrorResponse) => {
          this.apiErrors.claim(err);
          this.patch(index, stateForError(err));
          this.runAt(index + 1);
        },
      });
  }

  private patch(index: number, next: { state: BatchRetryState; message: string | null }): void {
    this.rows.update((all) => all.map((r, i) => (i === index ? { ...r, ...next } : r)));
  }

  private finish(): void {
    this.running.set(false);
    this.finished.emit();
  }
}
