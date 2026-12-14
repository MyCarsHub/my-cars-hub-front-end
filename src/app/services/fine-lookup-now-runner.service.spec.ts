import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupNowRunner, FineLookupNowSettled } from './fine-lookup-now-runner.service';
import { FineLookupService } from './fine-lookup.service';
import type { FineManualLookupResult } from '../types/fine-lookup.types';

/** FEAT-0617 — a busca em voo vive fora da folha e avisa quem estiver na tela. */
describe('FineLookupNowRunner', () => {
  let pending: Subject<FineManualLookupResult>;
  let lookupNow: ReturnType<typeof vi.fn>;
  let runner: FineLookupNowRunner;

  beforeEach(() => {
    TestBed.resetTestingModule();
    pending = new Subject<FineManualLookupResult>();
    lookupNow = vi.fn(() => pending.asObservable());
    TestBed.configureTestingModule({ providers: [{ provide: FineLookupService, useValue: { lookupNow } }] });
    runner = TestBed.inject(FineLookupNowRunner);
  });

  it('o mesmo carro em voo: um POST só', () => {
    runner.run('v-1').subscribe();
    runner.run('v-1').subscribe();
    expect(lookupNow).toHaveBeenCalledTimes(1);
    expect(runner.isRunning('v-1')).toBe(true);
  });

  it('quem pediu largou a inscrição (folha fechou): o fim ainda chega em `settled`', () => {
    const settled: FineLookupNowSettled[] = [];
    runner.settled.subscribe((s) => settled.push(s));
    runner.run('v-1').subscribe().unsubscribe();
    const result = { run: { outcome: 'NOT_FOUND' } } as FineManualLookupResult;
    pending.next(result);
    pending.complete();
    expect(settled).toEqual([{ vehicleId: 'v-1', result, error: null }]);
    expect(runner.isRunning('v-1')).toBe(false);
  });

  it('POST que termina sem valor: o carro não fica preso em voo', () => {
    runner.run('v-1').subscribe();
    pending.complete();
    expect(runner.isRunning('v-1')).toBe(false);
    runner.run('v-1').subscribe();
    expect(lookupNow).toHaveBeenCalledTimes(2);
  });
});
