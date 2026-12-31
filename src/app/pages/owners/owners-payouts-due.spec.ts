import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { PayoutDue } from '../../types/owner-period.types';
import { OwnersPayoutsDue } from './owners-payouts-due';

const due = (n: number, over: Partial<PayoutDue> = {}): PayoutDue => ({
  ownerId: `o${n}`, ownerName: `Dono ${n}`, complement: false, receivedOn: '2026-12-28', dueOn: '2026-12-30', amountCents: 45000,
  period: { key: '2026-12-21', frequency: 'WEEKLY', start: '2026-12-21', end: '2026-12-27' },
  ...over,
});

function mount(read = vi.fn(() => of([] as readonly PayoutDue[]))) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideUiNextOn(), { provide: OwnerPayoutPeriodsService, useValue: { due: read } }],
  });
  const fixture = TestBed.createComponent(OwnersPayoutsDue);
  fixture.detectChanges();
  return { fixture, read, host: fixture.nativeElement as HTMLElement };
}

describe('Repasses a fazer', () => {
  it('a quem, desde quando, quanto, e o extrato certo no toque', () => {
    const { host } = mount(vi.fn(() => of([due(1), due(2, { complement: true, amountCents: 8000 })])));
    const rows = [...host.querySelectorAll('[data-payout-due]')];
    expect(rows[0].textContent).toContain('Aluguel recebido em 28/12. Repasse de 21/12 a 27/12.');
    expect(rows[1].textContent).toContain('Diferença do repasse de 21/12 a 27/12.');
    expect(rows[0].getAttribute('href')).toBe('/proprietarios/o1/repasse?periodo=2026-12-21');
  });

  it('mostra três e abre o resto; relê quando a página muda', () => {
    const { host, fixture, read } = mount(vi.fn(() => of([1, 2, 3, 4, 5].map((n) => due(n)))));
    expect(host.querySelectorAll('[data-payout-due]')).toHaveLength(3);
    host.querySelector<HTMLElement>('[data-payouts-due-all]')!.click();
    fixture.componentRef.setInput('version', 1);
    fixture.detectChanges();
    expect(host.querySelectorAll('[data-payout-due]')).toHaveLength(5);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['nada a fazer', () => of([] as readonly PayoutDue[])],
    ['a leitura falhou', () => throwError(() => new Error('x'))],
  ])('%s: a página fica como era', (_, read) => {
    expect(mount(vi.fn(read)).host.querySelector('[data-payouts-due]')).toBeNull();
  });
});
