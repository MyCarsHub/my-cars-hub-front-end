import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subject, Subscription, map, switchMap, takeWhile, timer } from 'rxjs';
import {
  FineLookupBatchItem,
  FineLookupBatchService,
  isBatchItemSettled,
} from './fine-lookup-batch.service';
import { SessionService } from './session.service';

/** O carro do lote como a tela o mostra (placa e modelo não vêm do GET do lote). */
export interface FineLookupBatchCar {
  readonly id: string;
  readonly plate: string;
  readonly model: string;
}

export interface FineLookupBatch {
  readonly batchId: string;
  readonly cars: readonly FineLookupBatchCar[];
  /** O lote foi pago pela plataforma ("Ver como" do admin). */
  readonly platformPaid: boolean;
}

/** Intervalo entre leituras do estado do lote. */
export const BATCH_POLL_MS = 2500;

const STORAGE_KEY = 'fineLookupBatch';

/**
 * Dono do lote em andamento. A folha de progresso promete "Pode fechar: a busca continua":
 * por isso a leitura periódica não vive na folha. Ela corre aqui, fora do ciclo de vida da
 * folha, e para quando todo carro terminou (`DONE` ou `FAILED`). O lote fica guardado na
 * sessão: reabrir a página volta a mostrar o mesmo lote.
 */
@Injectable({ providedIn: 'root' })
export class FineLookupBatchRunner {
  private readonly api = inject(FineLookupBatchService);
  private readonly session = inject(SessionService);

  private readonly _batch = signal<FineLookupBatch | null>(null);
  private readonly _items = signal<ReadonlyMap<string, FineLookupBatchItem>>(new Map());
  private readonly finishedSubject = new Subject<FineLookupBatch>();
  private poll: Subscription | null = null;

  readonly batch = this._batch.asReadonly();
  readonly items = this._items.asReadonly();

  /** Cada lote que terminou: quem mostra a lista relê. */
  readonly finished: Observable<FineLookupBatch> = this.finishedSubject.asObservable();

  readonly settledCount = computed(() => {
    const b = this._batch();
    if (!b) return 0;
    const items = this._items();
    return b.cars.filter((c) => {
      const it = items.get(c.id);
      return !!it && isBatchItemSettled(it.status);
    }).length;
  });

  readonly done = computed(() => {
    const b = this._batch();
    return !!b && b.cars.length > 0 && this.settledCount() >= b.cars.length;
  });

  readonly running = computed(() => !!this._batch() && !this.done());

  constructor() {
    const saved = this.restore();
    if (saved) this.track(saved);
  }

  /** Dispara o lote; o `Observable` erra com o 400 do servidor (a folha trata). */
  start(cars: readonly FineLookupBatchCar[], platformPaid: boolean): Observable<FineLookupBatch> {
    return this.api.start(cars.map((c) => c.id)).pipe(
      map(({ batchId }) => {
        const batch: FineLookupBatch = { batchId, cars: [...cars], platformPaid };
        this.session.setItem(STORAGE_KEY, JSON.stringify(batch));
        this.track(batch);
        return batch;
      }),
    );
  }

  /** Esquece o lote terminado (o card deixa de mostrar a linha "Busca concluída"). */
  clear(): void {
    if (this.running()) return;
    this.stop();
    this._batch.set(null);
    this._items.set(new Map());
    this.session.removeItem(STORAGE_KEY);
  }

  private track(batch: FineLookupBatch): void {
    this.stop();
    this._batch.set(batch);
    this._items.set(new Map());
    this.poll = timer(0, BATCH_POLL_MS)
      .pipe(
        switchMap(() => this.api.status(batch.batchId)),
        takeWhile((st) => !allSettled(batch, st.items), true),
      )
      .subscribe({
        next: (st) => {
          this._items.set(new Map(st.items.map((it) => [it.vehicleId, it])));
          if (allSettled(batch, st.items)) this.finishedSubject.next(batch);
        },
        // Leitura que falha: para de ler; o lote continua no servidor e reabrir relê.
        error: () => (this.poll = null),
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

function allSettled(batch: FineLookupBatch, items: readonly FineLookupBatchItem[]): boolean {
  const byId = new Map(items.map((it) => [it.vehicleId, it]));
  return batch.cars.every((c) => {
    const it = byId.get(c.id);
    return !!it && isBatchItemSettled(it.status);
  });
}

function isBatch(value: unknown): value is FineLookupBatch {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return typeof rec['batchId'] === 'string' && Array.isArray(rec['cars']);
}
