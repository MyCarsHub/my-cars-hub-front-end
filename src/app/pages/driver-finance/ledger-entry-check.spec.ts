import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverDashboard } from './driver-dashboard';
import { DriverEarnings } from './driver-earnings';
import { DriverExpenses } from './driver-expenses';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from './driver-finance.source';
import { FakeFinanceSource, TODAY, expense, income } from './driver-finance.testing';

const PAGES: readonly (readonly [string, Type<unknown>, string])[] = [
  ['Início', DriverDashboard, '[data-home-launch], [data-action="launch"]'],
  ['Ganhos', DriverEarnings, '[data-action="new"]'],
  ['Custos', DriverExpenses, '[data-action="new"]'],
];

/** The entry may be saved: whatever the driver does next, the page he goes back to reads it again. */
describe.each(LOOKS)('a resposta do lançamento se perdeu, $look', ({ next }) => {
  let source: FakeFinanceSource;
  let fixture: ComponentFixture<unknown>;
  const q = <E extends HTMLElement>(sel: string) => document.body.querySelector<E>(sel);
  const AMOUNT = next ? '[data-entry] [data-amount-box]' : '[data-field="amount"]';
  const press = (el: HTMLElement | null) => {
    el!.click();
    fixture.detectChanges();
  };
  const close = () => q('[role="dialog"] button[aria-label^="Fechar"]');

  beforeEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    source = new FakeFinanceSource();
    source.items = [income(), expense()];
  });

  /** Opens the launch, loses the answer; returns the reads so far. */
  function lose(page: Type<unknown>, opener: string): number {
    TestBed.configureTestingModule({
      imports: [page],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ...lookProviders(next),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
      ],
    });
    fixture = TestBed.createComponent(page);
    fixture.detectChanges();
    source.writeError = new HttpErrorResponse({ status: 0 });
    press(q(opener));
    const amount = q<HTMLInputElement>(AMOUNT)!;
    amount.value = '50,00';
    amount.dispatchEvent(new Event('input'));
    press(q('[data-action="save"]'));
    return source.listCalls.length;
  }

  it.each(PAGES)('%s: "Conferir os lançamentos" lê de novo, uma vez', async (_, page, opener) => {
    const before = lose(page, opener);
    press(q('[data-action="check"]'));
    expect(source.listCalls).toHaveLength(before + 1);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(q('[role="dialog"]') === null).toBe(true);
    });
    expect(source.listCalls).toHaveLength(before + 1);
  });

  it.each(PAGES)('%s: fechar sem conferir também lê de novo', async (_, page, opener) => {
    const before = lose(page, opener);
    press(close());
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(source.listCalls).toHaveLength(before + 1);
    });
  });

  it('abrir outro lançamento com o popup ainda saindo também lê de novo', () => {
    const before = lose(DriverEarnings, '[data-action="new"]');
    press(q('[data-action="new"]'));
    expect(source.listCalls).toHaveLength(before + 1);
  });

  it('fechar depois de uma recusa não lê nada', async () => {
    lose(DriverEarnings, '[data-action="new"]');
    press(q('[data-action="check"]'));
    const checked = source.listCalls.length;
    source.writeError = new HttpErrorResponse({ status: 400 });
    press(q('[data-action="new"]'));
    const amount = q<HTMLInputElement>(AMOUNT)!;
    amount.value = '50,00';
    amount.dispatchEvent(new Event('input'));
    press(q('[data-action="save"]'));
    expect(document.body.textContent).toContain('O servidor recusou');
    press(close());
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(q('[role="dialog"]') === null).toBe(true);
    });
    expect(source.listCalls).toHaveLength(checked);
  });
});
