import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverDashboard } from './driver-dashboard';
import { DriverEarnings } from './driver-earnings';
import { DriverExpenses } from './driver-expenses';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from './driver-finance.source';
import { FakeFinanceSource, TODAY, expense, income } from './driver-finance.testing';
import { LedgerEntrySheet } from './ledger-entry-sheet';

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

  function mount(page: Type<unknown>): void {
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
  }

  /** Opens the launch, loses the answer; returns the reads so far. */
  function lose(page: Type<unknown>, opener: string): number {
    mount(page);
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

  it.each(PAGES)(
    '%s: salvar de novo dá certo, e a página lê o que já estava salvo',
    (_, page, opener) => {
      const before = lose(page, opener);
      // The first try was saved after all: only a new read shows it.
      source.items = [income({ id: 'perdido', amount: 5000 }), ...source.items];
      source.writeError = null;
      press(q('[data-action="save"]'));
      expect(source.created).toHaveLength(1);
      expect(source.listCalls).toHaveLength(before + 1);
    },
  );

  it('Ganhos: o lançamento repetido aparece duas vezes na lista', () => {
    lose(DriverEarnings, '[data-action="new"]');
    source.items = [income({ id: 'perdido', amount: 5000 }), ...source.items];
    source.writeError = null;
    press(q('[data-action="save"]'));
    const rows = [...document.body.querySelectorAll('[data-row]')];
    expect(rows.filter((r) => r.textContent?.includes('50,00'))).toHaveLength(2);
  });

  describe('excluir pelo menu da lista, sem popup por baixo', () => {
    const button = (label: string) =>
      [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;

    /** The delete was done, but its answer got lost. */
    function loseRemoval(): number {
      mount(DriverEarnings);
      fixture.debugElement
        .query(By.directive(LedgerEntrySheet))
        .componentInstance.askRemove(source.items[0]);
      fixture.detectChanges();
      source.removeError = new HttpErrorResponse({ status: 0 });
      press(button('Excluir'));
      source.items = source.items.slice(1);
      return source.listCalls.length;
    }

    it('a segunda vez responde 404: "Voltar" lê de novo e a linha sai', () => {
      const before = loseRemoval();
      source.removeError = new HttpErrorResponse({ status: 404 });
      press(button('Excluir'));
      expect(source.listCalls).toHaveLength(before);
      press(button('Voltar'));
      expect(source.listCalls).toHaveLength(before + 1);
      expect(document.body.querySelectorAll('[data-row]')).toHaveLength(0);
    });

    it('a segunda vez dá certo: lê de novo, uma vez', () => {
      const before = loseRemoval();
      source.removeError = null;
      press(button('Excluir'));
      expect(source.listCalls).toHaveLength(before + 1);
    });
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
