import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BATCH_POLL_MS, FineLookupBatchRunner } from './fine-lookup-batch-runner.service';
import {
  FineLookupBatchItem,
  FineLookupBatchService,
  FineLookupBatchStatus,
  batchOverBudgetFits,
} from './fine-lookup-batch.service';
import { HttpErrorResponse } from '@angular/common/http';
import { SessionService } from './session.service';

const CARS = [
  { id: 'v-1', plate: 'RTA2C81', model: 'Onix' },
  { id: 'v-2', plate: 'FQH7J12', model: 'HB20' },
];

const it_ = (vehicleId: string, status: FineLookupBatchItem['status']): FineLookupBatchItem => ({
  vehicleId,
  status,
  newFines: 0,
  charged: status === 'DONE',
});

describe('FineLookupBatchRunner', () => {
  let store: Map<string, string>;
  let queue: FineLookupBatchStatus[];
  let calls: number;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    store = new Map();
    queue = [];
    calls = 0;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FineLookupBatchService,
          useValue: {
            start: () => of({ batchId: 'b-9' }),
            status: () => {
              calls++;
              return of(queue.length > 1 ? queue.shift()! : queue[0]);
            },
          },
        },
        {
          provide: SessionService,
          useValue: {
            getItem: (k: string) => store.get(k) ?? null,
            setItem: (k: string, v: string) => store.set(k, v),
            removeItem: (k: string) => store.delete(k),
          },
        },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('lê o estado até todos terminarem e então para; avisa o fim uma vez', () => {
    queue = [
      { items: [it_('v-1', 'RUNNING'), it_('v-2', 'QUEUED')] },
      { items: [it_('v-1', 'DONE'), it_('v-2', 'RUNNING')] },
      { items: [it_('v-1', 'DONE'), it_('v-2', 'FAILED')] },
    ];
    const runner = TestBed.inject(FineLookupBatchRunner);
    const finished = vi.fn();
    runner.finished.subscribe(finished);
    runner.start(CARS, false).subscribe();
    vi.advanceTimersByTime(0);
    expect(runner.running()).toBe(true);
    expect(runner.settledCount()).toBe(0);
    vi.advanceTimersByTime(BATCH_POLL_MS);
    expect(runner.settledCount()).toBe(1);
    vi.advanceTimersByTime(BATCH_POLL_MS);
    expect(runner.done()).toBe(true);
    expect(finished).toHaveBeenCalledTimes(1);
    const n = calls;
    vi.advanceTimersByTime(BATCH_POLL_MS * 5);
    expect(calls).toBe(n);
  });

  it('o lote fica na sessão: um runner novo retoma a leitura do mesmo lote', () => {
    queue = [{ items: [it_('v-1', 'RUNNING'), it_('v-2', 'QUEUED')] }];
    TestBed.inject(FineLookupBatchRunner).start(CARS, true).subscribe();
    expect(JSON.parse(store.get('fineLookupBatch')!).batchId).toBe('b-9');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: FineLookupBatchService, useValue: { status: () => of(queue[0]) } },
        {
          provide: SessionService,
          useValue: {
            getItem: (k: string) => store.get(k) ?? null,
            setItem: vi.fn(),
            removeItem: vi.fn(),
          },
        },
      ],
    });
    const again = TestBed.inject(FineLookupBatchRunner);
    expect(again.batch()?.batchId).toBe('b-9');
    expect(again.batch()?.platformPaid).toBe(true);
    vi.advanceTimersByTime(0);
    expect(again.items().get('v-1')?.status).toBe('RUNNING');
  });

  it('batchOverBudgetFits: só o 400 com o código do lote; lê o "fits"', () => {
    const err = (status: number, error: unknown) => new HttpErrorResponse({ status, error });
    expect(batchOverBudgetFits(err(400, { code: 'FINES_LOOKUP_BATCH_OVER_BUDGET', fits: 3 }))).toBe(
      3,
    );
    expect(batchOverBudgetFits(err(400, { code: 'FINES_LOOKUP_BATCH_OVER_BUDGET' }))).toBe(0);
    expect(batchOverBudgetFits(err(400, { code: 'OTHER', fits: 3 }))).toBeNull();
    expect(
      batchOverBudgetFits(err(500, { code: 'FINES_LOOKUP_BATCH_OVER_BUDGET', fits: 3 })),
    ).toBeNull();
    expect(batchOverBudgetFits(new Error('x'))).toBeNull();
  });
});
