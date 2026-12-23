import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationService } from '../../services/notification.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverFinanceClock } from './driver-finance.clock';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from './driver-finance.source';
import { FakeFinanceSource, TODAY, expense, income } from './driver-finance.testing';
import { LedgerEntrySheet } from './ledger-entry-sheet';

@Component({
  imports: [LedgerEntrySheet],
  providers: [DriverFinanceClock],
  template: `<app-ledger-entry-sheet [lastOdometer]="49050" />`,
})
class Host {
  readonly sheet = viewChild.required(LedgerEntrySheet);
}

/** The body of a launch, field by field, is the same in the two looks. */
describe.each(LOOKS)('o que o lançamento envia, $look', ({ next }) => {
  let source: FakeFinanceSource;
  let fixture: ComponentFixture<Host>;

  const q = <E extends HTMLElement>(sel: string) => document.body.querySelector<E>(sel);
  const press = (sel: string) => {
    q(sel)!.click();
    fixture.detectChanges();
  };
  const type = (sel: string, value: string) => {
    const input = q<HTMLInputElement>(sel)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const AMOUNT = next ? '[data-entry] [data-amount-box]' : '[data-field="amount"]';
  const pill = (label: string) => {
    [...document.body.querySelectorAll<HTMLElement>('[role="radio"]')]
      .find((b) => b.textContent?.trim() === label)!
      .click();
    fixture.detectChanges();
  };

  afterEach(() => vi.useRealTimers());

  beforeEach(() => {
    // The choice of day reads the clock of the device, in São Paulo.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T15:00:00Z`) });
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    source = new FakeFinanceSource();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ...lookProviders(next),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
      ],
    });
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  it('ganho novo', () => {
    fixture.componentInstance.sheet().openCreate('INCOME');
    fixture.detectChanges();
    type(AMOUNT, '210,00');
    pill('99');
    type('#ledger-rides', '14');
    type('#ledger-hours', '7,5');
    type('#ledger-km', '150');
    type('#ledger-notes', 'em dinheiro');
    press('[data-action="save"]');
    expect(source.created).toEqual([
      {
        date: TODAY,
        type: 'INCOME',
        category: 'RIDES',
        amount: 21000,
        app: '99',
        rides: 14,
        hours: 7.5,
        km: 150,
        odometerKm: null,
        notes: 'em dinheiro',
        rentalId: null,
      },
    ]);
  });

  it('custo novo', () => {
    fixture.componentInstance.sheet().openCreate('EXPENSE');
    fixture.detectChanges();
    type(AMOUNT, '96,00');
    pill('Lavagem');
    type('#ledger-odometer', '49200');
    press('[data-action="save"]');
    expect(source.created).toEqual([
      {
        date: TODAY,
        type: 'EXPENSE',
        category: 'CAR_WASH',
        amount: 9600,
        app: null,
        rides: null,
        hours: null,
        km: null,
        odometerKm: 49200,
        notes: null,
        rentalId: null,
      },
    ]);
  });

  it.each([
    [
      'ganho sem app',
      income({ id: 'x', date: '2026-09-02', app: null, rentalId: 'r1', notes: 'n' }),
    ],
    [
      'custo de categoria sem opção',
      expense({ id: 'x', date: '2026-09-02', category: 'FINE', notes: 'multa', rentalId: 'r1' }),
    ],
  ])('editar e salvar sem mexer devolve tudo como veio: %s', (_, item) => {
    fixture.componentInstance.sheet().openEdit(item);
    fixture.detectChanges();
    press('[data-action="save"]');
    const { id, ...request } = item;
    expect(source.updated).toEqual([{ id, request }]);
  });

  it('salvar recusado: diz por quê e não perde nada do que foi digitado', () => {
    source.writeError = new HttpErrorResponse({ status: 0 });
    fixture.componentInstance.sheet().openCreate('INCOME');
    fixture.detectChanges();
    type(AMOUNT, '210,00');
    type('#ledger-km', '150');
    press('[data-action="save"]');
    expect(document.body.textContent).toContain('Sem conexão. Confira a internet e tente de novo.');
    expect(q<HTMLInputElement>(AMOUNT)!.value).toBe('210,00');
    expect(q<HTMLInputElement>('#ledger-km')!.value).toBe('150');
    source.writeError = null;
    press('[data-action="save"]');
    expect(source.created).toHaveLength(1);
  });

  if (!next) return;

  it('o motorista escolhe o dia: ontem, ou outro dia no calendário', () => {
    const success = vi.spyOn(TestBed.inject(NotificationService), 'success');
    fixture.componentInstance.sheet().openCreate('INCOME');
    fixture.detectChanges();
    type(AMOUNT, '210,00');
    press('[data-testid="day-yesterday"]');
    press('[data-action="save"]');
    expect(source.created[0].date).toBe('2026-10-09');
    expect(success).toHaveBeenCalledWith('Ganho de R$ 210,00 lançado em 09/10.');
  });

  it('editar mostra o dia do lançamento e deixa corrigir', () => {
    fixture.componentInstance.sheet().openEdit(income({ date: '2026-09-02' }));
    fixture.detectChanges();
    expect(q('[data-testid="day-other"]')!.textContent).toContain('02/09');
    press('[data-testid="day-today"]');
    press('[data-action="save"]');
    expect(source.updated[0].request.date).toBe(TODAY);
  });

  it('alimentação é uma opção de custo', () => {
    fixture.componentInstance.sheet().openCreate('EXPENSE');
    fixture.detectChanges();
    type(AMOUNT, '32,00');
    pill('Alimentação');
    press('[data-action="save"]');
    expect(source.created[0].category).toBe('FOOD');
  });
});
