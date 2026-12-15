import { Injectable, computed, inject, signal } from '@angular/core';
import {
  Observable,
  Subject,
  Subscription,
  map,
  retry,
  exhaustMap,
  takeWhile,
  throwError,
  timer,
} from 'rxjs';
import {
  FineLookupBatchItem,
  FineLookupBatchService,
  FineLookupBatchStatus,
  isBatchNotFound,
} from './fine-lookup-batch.service';
import { SessionResetRegistry } from './session-reset.registry';
import { SessionService } from './session.service';
import { TenantResetRegistry } from './tenant-reset.registry';

/** O carro do lote como a tela o mostra (placa e modelo não vêm do estado do lote). */
export interface FineLookupBatchCar {
  readonly id: string;
  readonly plate: string;
  readonly model: string;
}

export interface FineLookupBatch {
  readonly batchId: string;
  readonly cars: readonly FineLookupBatchCar[];
}

/** Intervalo entre leituras do estado do lote. */
export const BATCH_POLL_MS = 2500;
/** Leitura que falha (fora o 404): tenta de novo com espera crescente antes de desistir. */
export const BATCH_POLL_RETRIES = 3;
export const BATCH_RETRY_BASE_MS = 1000;

const STORAGE_KEY = 'fineLookupBatch';

/**
 * Dono do lote em andamento. A folha de progresso promete "Pode fechar: a busca continua":
 * por isso a leitura periódica não vive na folha. Ela corre aqui, fora do ciclo de vida da
 * folha, e para quando o servidor diz `finished`. O lote fica guardado na sessão: reabrir a
 * página volta a mostrar o mesmo lote; um lote guardado que o servidor não conhece (404) some.
 *
 * O lote é da empresa: troca de empresa (seletor, entrada e saída do "Ver como") e fim de
 * sessão o esquecem, na memória e na sessão, para que as placas de A não apareçam em B.
 */
@Injectable({ providedIn: 'root' })
export class FineLookupBatchRunner {
  private readonly api = inject(FineLookupBatchService);
  private readonly session = inject(SessionService);

  private readonly _batch = signal<FineLookupBatch | null>(null);
  private readonly _status = signal<FineLookupBatchStatus | null>(null);
  private readonly _error = signal(false);
  private readonly finishedSubject = new Subject<FineLookupBatch>();
  private poll: Subscription | null = null;

  readonly batch = this._batch.asReadonly();
  /** O último estado lido do servidor (`null` até a primeira leitura). */
  readonly status = this._status.asReadonly();

  readonly items = computed<ReadonlyMap<string, FineLookupBatchItem>>(
    () => new Map((this._status()?.items ?? []).map((it) => [it.vehicleId, it])),
  );

  /** Cada lote que terminou: quem mostra a lista relê. */
  readonly finished: Observable<FineLookupBatch> = this.finishedSubject.asObservable();

  readonly settledCount = computed(() => {
    const st = this._status();
    return st ? st.done + st.failed : 0;
  });

  readonly done = computed(() => !!this._batch() && this._status()?.finished === true);
  /** As leituras falharam e desistiram: a folha oferece "Tentar de novo". */
  readonly error = this._error.asReadonly();
  /** Lote em voo e acompanhado (com erro de leitura, "Buscar agora" abre uma escolha nova). */
  readonly running = computed(() => !!this._batch() && !this.done() && !this._error());
  /** O lote foi pago pela plataforma ("Ver como" do admin). */
  readonly platformPaid = computed(() => this._status()?.paidBy === 'PLATFORM');

  constructor() {
    inject(TenantResetRegistry).register(() => this.clear());
    inject(SessionResetRegistry).register(() => this.clear());
    const saved = this.restore();
    if (saved) this.track(saved, null);
  }

  /**
   * Dispara o lote. O 202 já traz o estado; com `replayed` é o lote que já existia, e a tela
   * mostra esse. O `Observable` erra com o 400 do servidor (a folha trata).
   */
  start(cars: readonly FineLookupBatchCar[]): Observable<FineLookupBatchStatus> {
    return this.api.start(cars.map((c) => c.id)).pipe(
      map((st) => {
        const current = this._batch();
        const batch: FineLookupBatch =
          st.replayed && current?.batchId === st.batchId
            ? current
            : { batchId: st.batchId, cars: [...cars] };
        this.session.setItem(STORAGE_KEY, JSON.stringify(batch));
        this.track(batch, st);
        return st;
      }),
    );
  }

  /** Esquece o lote (o card deixa de mostrar a linha do lote). */
  clear(): void {
    this.stop();
    this._batch.set(null);
    this._status.set(null);
    this._error.set(false);
    this.session.removeItem(STORAGE_KEY);
  }

  /** "Tentar de novo" depois de as leituras desistirem. */
  retryPolling(): void {
    const batch = this._batch();
    if (batch) this.track(batch, this._status(), true);
  }

  private track(batch: FineLookupBatch, first: FineLookupBatchStatus | null, now = false): void {
    this.stop();
    this._batch.set(batch);
    this._status.set(first);
    this._error.set(false);
    if (first?.finished) {
      this.finishedSubject.next(batch);
      return;
    }
    this.poll = timer(first && !now ? BATCH_POLL_MS : 0, BATCH_POLL_MS)
      .pipe(
        exhaustMap(() =>
          this.api.status(batch.batchId).pipe(
            retry({
              count: BATCH_POLL_RETRIES,
              delay: (err: unknown, attempt: number) =>
                isBatchNotFound(err)
                  ? throwError(() => err)
                  : timer(BATCH_RETRY_BASE_MS * 2 ** (attempt - 1)),
            }),
          ),
        ),
        takeWhile((st) => !st.finished, true),
      )
      .subscribe({
        next: (st) => {
          this._status.set(st);
          if (st.finished) this.finishedSubject.next(batch);
        },
        error: (err: unknown) => {
          this.poll = null;
          // Lote guardado que o servidor não conhece mais: some da tela. Outro erro, depois
          // das novas tentativas: a folha mostra "Não foi possível atualizar".
          if (isBatchNotFound(err)) this.clear();
          else this._error.set(true);
        },
      });
  }

  private stop(): void {
    this.poll?.unsubscribe();
    this.poll = null;
  }

  private restore(): FineLookupBatch | null {
    const raw = this.session.getItem(STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return isBatch(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
}

function isBatch(value: unknown): value is FineLookupBatch {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return typeof rec['batchId'] === 'string' && Array.isArray(rec['cars']);
}
