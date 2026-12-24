import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverFinanceClock } from './driver-finance.clock';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from './driver-finance.source';
import { FakeFinanceSource, TODAY } from './driver-finance.testing';
import { LedgerEntryState } from './ledger-entry-state';

describe.each(LOOKS)('o fim de um lançamento ($look)', ({ next }) => {
  afterEach(() => vi.useRealTimers());

  function setup() {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T15:00:00Z`) });
    const source = new FakeFinanceSource();
    source.items = [];
    TestBed.configureTestingModule({
      providers: [
        LedgerEntryState, DriverFinanceClock, provideRouter([]), ...lookProviders(next),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
      ],
    });
    const state = TestBed.inject(LedgerEntryState);
    const toasts = TestBed.inject(NotificationService).notifications;
    const launch = (amount: string, type: 'INCOME' | 'EXPENSE' = 'INCOME') => {
      state.openCreate(type);
      state.amount.set(amount);
      state.save();
      TestBed.tick();
    };
    const scene = () => document.querySelector<HTMLElement>('app-saved-moment');
    return { source, state, toasts, launch, scene };
  }

  it('o ganho que passa da meta do dia abre a cena, uma vez; os outros ficam no aviso', () => {
    const { toasts, launch, scene, source } = setup();
    launch('200,00');
    expect(scene()).toBeNull();
    expect(toasts().map((t) => t.message)).toEqual(['Ganho de R$ 200,00 lançado.']);
    expect(source.dashboardCalls).toHaveLength(next ? 1 : 0);
    launch('150,00');
    if (!next) {
      expect(scene()).toBeNull();
      expect(toasts()).toHaveLength(2);
      return;
    }
    expect(scene()!.textContent).toContain('Meta do dia batida');
    expect(scene()!.textContent!.replace(/\u00a0/g, ' ')).toContain('R$ 350,00');
    expect(toasts()).toHaveLength(1);
  });

  it('sem saber da meta, vale o aviso', () => {
    const { source, toasts, launch, scene } = setup();
    source.failList = true;
    launch('900,00');
    expect(scene()).toBeNull();
    expect(toasts()).toHaveLength(1);
  });

  it('"Desfazer" exclui o que foi lançado; recusado, diz que não saiu', () => {
    const { source, toasts, launch } = setup();
    launch('90,00', 'EXPENSE');
    const action = toasts()[0].action;
    if (!next) {
      expect(action).toBeUndefined();
      return;
    }
    expect(action!.label).toBe('Desfazer');
    source.removeError = new HttpErrorResponse({ status: 0 });
    action!.run();
    expect(source.removed).toEqual([]);
    expect(toasts().at(-1)!.kind).toBe('error');
    source.removeError = null;
    action!.run();
    expect(source.removed).toEqual(['new-1']);
    expect(toasts().at(-1)!.message).toBe('Custo removido.');
  });

  it('resposta perdida: nem cena nem "lançado"', () => {
    const { source, toasts, launch, scene } = setup();
    source.writeError = new HttpErrorResponse({ status: 0 });
    launch('900,00');
    expect(scene()).toBeNull();
    expect(toasts()).toEqual([]);
  });

  it('saiu da conta antes de a meta responder: nada aparece', () => {
    const { toasts, source, launch, scene } = setup();
    const read = source.dashboard.bind(source);
    source.dashboard = (from, to) => {
      TestBed.inject(SessionService).clear();
      return read(from, to);
    };
    if (!next) return;
    launch('900,00');
    expect(scene()).toBeNull();
    expect(toasts()).toEqual([]);
  });
});
