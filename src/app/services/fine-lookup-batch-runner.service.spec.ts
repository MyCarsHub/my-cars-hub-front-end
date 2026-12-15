import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, defer, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BATCH_POLL_MS,
  BATCH_RETRY_BASE_MS,
  FineLookupBatchRunner,
} from './fine-lookup-batch-runner.service';
import { SessionResetRegistry } from './session-reset.registry';
import { TenantResetRegistry } from './tenant-reset.registry';
import {
  FineLookupBatchItem,
  FineLookupBatchService,
  FineLookupBatchStatus,
  batchRejection,
} from './fine-lookup-batch.service';
import { SessionService } from './session.service';

const CARS = [
  { id: 'v-1', plate: 'RTA2C81', model: 'Onix' },
  { id: 'v-2', plate: 'FQH7J12', model: 'HB20' },
];

const item = (vehicleId: string, status: FineLookupBatchItem['status']): FineLookupBatchItem => ({
  vehicleId,
  status,
  newFines: 0,
  charged: status === 'DONE',
  failureCode: null,
});

function body(
  items: FineLookupBatchItem[],
  over: Partial<FineLookupBatchStatus> = {},
): FineLookupBatchStatus {
  const count = (s: FineLookupBatchItem['status']) => items.filter((i) => i.status === s).length;
  return {
    batchId: 'b-9',
    paidBy: 'COMPANY',
    replayed: false,
    finished: count('QUEUED') + count('RUNNING') === 0,
    total: items.length,
    queued: count('QUEUED'),
    running: count('RUNNING'),
    done: count('DONE'),
    failed: count('FAILED'),
    newFines: 0,
    chargedCents: count('DONE') * 290,
    items,
    ...over,
  };
}

describe('FineLookupBatchRunner', () => {
  let store: Map<string, string>;
  let queue: Array<() => Observable<FineLookupBatchStatus>>;
  let calls: number;
  let first: FineLookupBatchStatus;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    store = new Map();
    queue = [];
    calls = 0;
    first = body([item('v-1', 'QUEUED'), item('v-2', 'QUEUED')]);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FineLookupBatchService,
          useValue: {
            start: () => of(first),
            // `defer`: cada nova tentativa do `retry` conta como uma leitura, como no HttpClient.
            status: () =>
              defer(() => {
                calls++;
                return (queue.length > 1 ? queue.shift()! : queue[0])();
              }),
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

  it('usa o estado do 202, lê até "finished" e então para; avisa o fim uma vez', () => {
    queue = [
      () => of(body([item('v-1', 'DONE'), item('v-2', 'RUNNING')])),
      () => of(body([item('v-1', 'DONE'), item('v-2', 'FAILED')])),
    ];
    const runner = TestBed.inject(FineLookupBatchRunner);
    const finished = vi.fn();
    runner.finished.subscribe(finished);
    runner.start(CARS).subscribe();
    expect(runner.running()).toBe(true);
    expect(runner.items().get('v-1')?.status).toBe('QUEUED');
    vi.advanceTimersByTime(BATCH_POLL_MS);
    expect(runner.settledCount()).toBe(1);
    vi.advanceTimersByTime(BATCH_POLL_MS);
    expect(runner.done()).toBe(true);
    expect(runner.status()?.chargedCents).toBe(290);
    expect(finished).toHaveBeenCalledTimes(1);
    const n = calls;
    vi.advanceTimersByTime(BATCH_POLL_MS * 5);
    expect(calls).toBe(n);
  });

  it('o lote fica na sessão: um runner novo retoma; GET 404 de lote velho o esquece', () => {
    queue = [
      () => of(body([item('v-1', 'RUNNING'), item('v-2', 'QUEUED')], { paidBy: 'PLATFORM' })),
    ];
    TestBed.inject(FineLookupBatchRunner).start(CARS).subscribe();
    expect(JSON.parse(store.get('fineLookupBatch')!).batchId).toBe('b-9');

    const restart = (status: () => Observable<FineLookupBatchStatus>) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          { provide: FineLookupBatchService, useValue: { status } },
          {
            provide: SessionService,
            useValue: {
              getItem: (k: string) => store.get(k) ?? null,
              setItem: vi.fn(),
              removeItem: (k: string) => store.delete(k),
            },
          },
        ],
      });
      return TestBed.inject(FineLookupBatchRunner);
    };

    const again = restart(queue[0]);
    expect(again.batch()?.batchId).toBe('b-9');
    vi.advanceTimersByTime(0);
    expect(again.items().get('v-1')?.status).toBe('RUNNING');
    expect(again.platformPaid()).toBe(true);

    const stale = restart(() => throwError(() => new HttpErrorResponse({ status: 404 })));
    vi.advanceTimersByTime(0);
    expect(stale.batch()).toBeNull();
    expect(store.has('fineLookupBatch')).toBe(false);
  });

  const resets: ReadonlyArray<[string, () => void]> = [
    ['troca de empresa ("Ver como" de A para B)', () => TestBed.inject(TenantResetRegistry).run()],
    ['logout', () => TestBed.inject(SessionResetRegistry).run()],
  ];
  for (const [label, reset] of resets) {
    it(`${label}: o lote de A some da memória e da sessão, e a leitura para`, () => {
      queue = [() => of(body([item('v-1', 'RUNNING'), item('v-2', 'QUEUED')]))];
      const runner = TestBed.inject(FineLookupBatchRunner);
      runner.start(CARS).subscribe();
      expect(store.has('fineLookupBatch')).toBe(true);
      reset();
      expect(runner.batch()).toBeNull();
      expect(runner.items().size).toBe(0);
      expect(store.has('fineLookupBatch')).toBe(false);
      const n = calls;
      vi.advanceTimersByTime(BATCH_POLL_MS * 3);
      expect(calls).toBe(n);
    });
  }

  it('leitura que falha (não 404): tenta 3 vezes com espera crescente, depois erro; "Tentar de novo" volta', () => {
    let fail = true;
    queue = [
      () =>
        fail
          ? throwError(() => new HttpErrorResponse({ status: 503 }))
          : of(body([item('v-1', 'DONE'), item('v-2', 'DONE')])),
    ];
    const runner = TestBed.inject(FineLookupBatchRunner);
    runner.start(CARS).subscribe();
    vi.advanceTimersByTime(BATCH_POLL_MS);
    expect(calls).toBe(1);
    vi.advanceTimersByTime(BATCH_RETRY_BASE_MS);
    vi.advanceTimersByTime(BATCH_RETRY_BASE_MS * 2);
    expect(runner.error()).toBe(false);
    vi.advanceTimersByTime(BATCH_RETRY_BASE_MS * 4);
    expect(calls).toBe(4);
    expect(runner.error()).toBe(true);
    expect(runner.running()).toBe(false);
    expect(runner.batch()?.batchId).toBe('b-9');
    vi.advanceTimersByTime(BATCH_POLL_MS * 4);
    expect(calls).toBe(4);

    fail = false;
    runner.retryPolling();
    vi.advanceTimersByTime(0);
    expect(runner.error()).toBe(false);
    expect(runner.done()).toBe(true);
  });

  it('batchRejection: lê os três 400 do lote; qualquer outro erro dá null', () => {
    const err = (status: number, error: unknown) => new HttpErrorResponse({ status, error });
    expect(
      batchRejection(err(400, { code: 'FINES_LOOKUP_BATCH_OVER_BUDGET', fits: 3, requested: 5 })),
    ).toEqual({
      kind: 'over',
      fits: 3,
    });
    expect(
      batchRejection(
        err(400, {
          code: 'FINES_LOOKUP_BATCH_VEHICLES_BLOCKED',
          vehicles: [{ vehicleId: 'v-1', code: 'FINES_MANUAL_VEHICLE_LIMIT' }],
        }),
      ),
    ).toEqual({
      kind: 'blocked',
      vehicles: [{ vehicleId: 'v-1', code: 'FINES_MANUAL_VEHICLE_LIMIT' }],
    });
    expect(batchRejection(err(400, { code: 'FINES_LOOKUP_BATCH_INVALID' }))).toEqual({
      kind: 'invalid',
    });
    expect(batchRejection(err(400, { code: 'OTHER' }))).toBeNull();
    expect(
      batchRejection(err(500, { code: 'FINES_LOOKUP_BATCH_OVER_BUDGET', fits: 3 })),
    ).toBeNull();
    expect(batchRejection(new Error('x'))).toBeNull();
  });
});
