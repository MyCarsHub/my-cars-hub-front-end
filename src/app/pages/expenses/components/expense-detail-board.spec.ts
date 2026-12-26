import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import type { Expense } from '../../../types/expense.types';
import { ExpenseDetailBoard } from './expense-detail-board';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

const EXPENSE: Expense = {
  id: 'g1', createdDate: null, modifyDate: null, companyId: 'c1', vehicleId: 'v1',
  vehicleLabel: 'TST0A10 · Chevrolet Onix 1.0 LT', category: 'OTHER', categoryLabel: 'Outros',
  description: 'Lavagem completa', expenseDate: '2026-12-18', amountCents: 12000,
};

describe('ExpenseDetailBoard', () => {
  function render(over: Partial<Expense> = {}) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ExpenseDetailBoard);
    fixture.componentRef.setInput('expense', { ...EXPENSE, ...over });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, text: el.textContent!.replace(/\s+/g, ' ') };
  }

  it('do carro: valor, efeito no painel, dados e o atalho do veículo', () => {
    const { el, text } = render();
    expect(el.querySelector('[data-expense-amount]')!.textContent).toContain('120,00');
    expect(text).toContain('Conta em dezembro de 2026, pela data do gasto (18/12/2026).');
    expect(text).toContain('Rentabilidade do carro');
    expect(text).toContain('Saída em 18/12/2026');
    expect(text).toContain('Lavagem completa');
    const link = el.querySelector('[data-link="vehicle"]')!;
    expect(link.getAttribute('href')).toBe('/veiculos/v1');
    expect(link.textContent).toContain('Chevrolet Onix 1.0 LT');
    expect(text).not.toContain('·');
  });

  it('da locadora: sem atalho de veículo, e diz onde entra', () => {
    const { el, text } = render({ vehicleId: null, vehicleLabel: null });
    expect(el.querySelector('[data-link="vehicle"]')).toBeNull();
    expect(text).toContain('Só no total da locadora');
    expect(text).toContain('Locadora toda');
  });
});
