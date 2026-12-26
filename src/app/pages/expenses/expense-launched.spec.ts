import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ExpensesService } from '../../services/expenses.service';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { VehiclesService } from '../../services/vehicles.service';
import type { Expense } from '../../types/expense.types';
import { ExpenseForm } from './expense-form';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const EXPENSE = {
  id: 'x1', vehicleId: null, vehicleLabel: null, category: 'FUEL', categoryLabel: 'Abastecimento', description: 'Tanque cheio',
  expenseDate: '2026-11-08', amountCents: 99900,
} as Expense;
let opened = 0;

@Component({ template: '' })
class Blank {}
interface Page {
  form: { patchValue(v: Record<string, unknown>): void };
  submit(): void;
  saving(): boolean;
}

describe.each(LOOKS)('o fim de um gasto novo ($look)', ({ next }) => {
  async function launch(reply: Observable<unknown> = of(EXPENSE), removal: () => Observable<unknown> = () => of(undefined)) {
    opened = 0;
    const create = vi.fn(() => reply);
    const remove = vi.fn(removal);
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next), provideNoopAnimations(),
        provideRouter([{ path: 'gastos', component: Blank, canActivate: [() => ++opened > 0] }, { path: 'gastos/novo', component: Blank }, { path: 'gastos/:id', component: Blank }]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) }, paramMap: NEVER } },
        { provide: VehiclesService, useValue: { list: () => of({ content: [] }) } },
        { provide: ExpensesService, useValue: { create, undo: remove } },
      ],
    });
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(ExpenseForm);
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as Page;
    page.form.patchValue({ amountReais: '1,00', description: 'Digitado', expenseDate: '2026-11-08' });
    page.submit();
    page.submit();
    const toasts = TestBed.inject(NotificationService).notifications;
    const texts = () => toasts().map((t) => t.message.replace(/\u00a0/g, ' '));
    return { create, remove, router, page, toasts, texts, fixture };
  }

  it('um pedido só, e o aviso conta a resposta do servidor', async () => {
    const { create, router, texts, toasts } = await launch();
    expect(create).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(router.url).toBe(next ? '/gastos' : '/gastos/x1'));
    expect(texts()).toEqual([next ? 'Gasto de R$ 999,00 lançado em novembro de 2026.' : 'Gasto salvo.']);
    expect(toasts()[0].action?.label).toBe(next ? 'Desfazer' : undefined);
  });

  it('resposta perdida: nem lista nem "lançado"', async () => {
    const { router, page, texts } = await launch(throwError(() => new HttpErrorResponse({ status: 0 })));
    expect(router.url).toBe('/');
    expect(texts().join()).not.toMatch(/lançado|salvo\./);
    expect(page.saving()).toBe(false);
  });

  if (!next) return;

  it('saiu antes da resposta: o aviso com "Desfazer" aparece, e ninguém é puxado', async () => {
    const reply = new Subject<unknown>();
    const { fixture, router, texts, toasts, remove } = await launch(reply);
    const go = vi.spyOn(router, 'navigate');
    fixture.destroy();
    reply.next(EXPENSE);
    expect(texts()).toEqual(['Gasto de R$ 999,00 lançado em novembro de 2026.']);
    expect(go).not.toHaveBeenCalled();
    toasts()[0].action!.run();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('saiu da conta antes da resposta: nada aparece', async () => {
    const reply = new Subject<unknown>();
    const { fixture, toasts } = await launch(reply);
    fixture.destroy();
    TestBed.inject(SessionService).clear();
    reply.next(EXPENSE);
    expect(toasts()).toEqual([]);
  });

  it('"Desfazer" exclui o gasto sem abrir a lista de novo', async () => {
    const { router, remove, toasts, texts } = await launch();
    await vi.waitFor(() => expect(opened).toBe(1));
    toasts()[0].action!.run();
    expect(remove.mock.calls[0]).toEqual(['x1', expect.anything()]);
    expect(texts().at(-1)).toBe('Gasto de R$ 999,00 desfeito.');
    expect(router.url).toBe('/gastos');
    expect(opened).toBe(1);
  });

  it('"Desfazer" sem resposta não diz que desfez', async () => {
    const { toasts, texts } = await launch(of(EXPENSE), () => throwError(() => new HttpErrorResponse({ status: 0 })));
    await vi.waitFor(() => expect(opened).toBe(1));
    toasts()[0].action!.run();
    expect(toasts().at(-1)!.kind).toBe('error');
    expect(texts().at(-1)).toContain('O gasto pode ter sido excluído.');
    expect(opened).toBe(1);
  });

  it('saiu da conta antes de a exclusão responder: nada aparece', async () => {
    const { toasts, router } = await launch(of(EXPENSE), () => {
      TestBed.inject(SessionService).clear();
      return of(undefined);
    });
    await vi.waitFor(() => expect(router.url).toBe('/gastos'));
    toasts()[0].action!.run();
    expect(toasts().some((t) => /desfeito/.test(t.message))).toBe(false);
  });
});
