import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ExpensesService } from '../../services/expenses.service';
import { NotificationService } from '../../services/notification.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { VehiclesService } from '../../services/vehicles.service';
import { ExpensesList } from './expenses-list';

describe('ExpensesList no visual novo', () => {
  it('o nome da maior categoria só quebra depois da barra, nunca no meio da palavra', () => {
    const row = {
      id: '1',
      category: 'ACCOUNTING_ADMIN',
      categoryLabel: 'Contador/administrativo',
      description: 'Contador',
      amountCents: 35000,
      expenseDate: '2026-12-06',
    };
    TestBed.configureTestingModule({
      imports: [ExpensesList],
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ExpensesService, useValue: { listMonth: () => of([row]) } },
        { provide: VehiclesService, useValue: { list: () => of({ content: [] }) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(ExpensesList);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const name = el.querySelector('[data-kpi="biggest"] wbr')!.parentElement!;
    const drawn = name.innerHTML.replace(/<!--.*?-->| class="[^"]*"/g, '');
    expect(drawn).toBe('Contador/<wbr>administrativo<wbr>');
  });
});
