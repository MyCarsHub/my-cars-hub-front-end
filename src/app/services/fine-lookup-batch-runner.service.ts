import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subject, Subscription, map, switchMap, takeWhile, timer } from 'rxjs';
import {
  FineLookupBatchItem,
  FineLookupBatchService,
  FineLookupBatchStatus,
  isBatchNotFound,
} from './fine-lookup-batch.service';
import { SessionService } from './session.service';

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

const STORAGE_KEY = 'fineLookupBatch';

/**
 * Dono do lote em andamento. A folha de progresso promete "Pode fechar: a busca continua":
 * por isso a leitura periódica não vive na folha. Ela corre aqui, fora do ciclo de vida da
 * folha, e para quando o servidor diz `finished`. O lote fica guardado na sessão: reabrir a
 * página volta a mostrar o mesmo lote; um lote guardado que o servidor não conhece (404) some.
 */
@Injectable({ providedIn: 'root' })
export class FineLookupBatchRunner {
  private readonly api = inject(FineLookupBatchService);
  private readonly session = inject(SessionService);

  private readonly _batch = signal<FineLookupBatch | null>(null);
  private readonly _status = signal<FineLookupBatchStatus | null>(null);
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
  readonly running = computed(() => !!this._batch() && !this.done());
  /** O lote foi pago pela plataforma ("Ver como" do admin). */
  readonly platformPaid = computed(() => this._status()?.paidBy === 'PLATFORM');

  constructor() {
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
    this.session.removeItem(STORAGE_KEY);
  }

  private track(batch: FineLookupBatch, first: FineLookupBatchStatus | null): void {
    this.stop();
    this._batch.set(batch);
    this._status.set(first);
    if (first?.finished) {
      this.finishedSubject.next(batch);
      return;
    }
    this.poll = timer(first ? BATCH_POLL_MS : 0, BATCH_POLL_MS)
      .pipe(
        switchMap(() => this.api.status(batch.batchId)),
        takeWhile((st) => !st.finished, true),
      )
      .subscribe({
        next: (st) => {
          this._status.set(st);
          if (st.finished) this.finishedSubject.next(batch);
        },
        error: (err: unknown) => {
          this.poll = null;
          // Lote guardado que o servidor não conhece mais: some da tela.
          if (isBatchNotFound(err)) this.clear();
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
