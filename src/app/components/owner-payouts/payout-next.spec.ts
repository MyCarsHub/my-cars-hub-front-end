import { Component, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderNext } from '../../services/ui-next.testing';
import type { LeftOut, PayoutChange } from '../../types/owner-payout-edit.types';
import { dayTime } from '../../utils/payout-periods';
import { DayChoice } from '../day-choice/day-choice';
import { AmountBox } from './amount-box';
import { PayoutLeftOut } from './payout-left-out';
import { PayoutTrail } from './payout-trail';
import { ReimbursementList } from './reimbursement-list';

const words = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

@Component({
  imports: [DayChoice],
  template: `<app-day-choice label="Quando foi o Pix" [alwaysOpen]="open()" />`,
})
class Days {
  readonly open = signal(true);
}

describe('repasse no visual novo: as peças', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('valor grande: igual, a menos e a mais que o total do período; o erro toma o lugar', () => {
    const f = renderNext(AmountBox, { amount: '1.755,00', totalCents: 175500 });
    const el = f.nativeElement as HTMLElement;
    expect(words(el.querySelector('[data-amount-compare]'))).toBe('Igual ao total do período');
    f.componentRef.setInput('amount', '1.700,00');
    f.detectChanges();
    expect(words(el.querySelector('[data-amount-compare]'))).toMatch(/^R\$\s55,00 a menos que o total do período$/);
    f.componentRef.setInput('amount', '1.800,00');
    f.detectChanges();
    expect(words(el.querySelector('[data-amount-compare]'))).toContain('a mais que o total');
    f.componentRef.setInput('error', 'Informe o valor.');
    f.detectChanges();
    expect(el.querySelector('[data-amount-compare]')).toBeNull();
    expect(el.querySelector('input')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('ficou de fora: cartão azul, um carro por linha, placa formatada e o carro certo no toque', () => {
    const leftOut = {
      payments: 3,
      totalCents: 195000,
      cars: [
        { vehicleId: 'v1', plate: 'TST1L21', since: '2026-12-22', payments: 2, totalCents: 130000 },
        { vehicleId: 'v2', plate: 'TST8I18', since: '2026-12-20', payments: 1, totalCents: 65000 },
      ],
    } as unknown as LeftOut;
    const f = renderNext(PayoutLeftOut, { leftOut, ownerName: 'Sérgio Exemplo' });
    const el = f.nativeElement as HTMLElement;
    const picked = vi.fn();
    f.componentInstance.include.subscribe(picked);
    const cars = el.querySelectorAll('[data-left-out-car]');
    expect(cars).toHaveLength(2);
    expect(words(cars[0])).toContain('O TST-1L21 só conta para Sérgio desde 22/12.');
    expect(el.querySelector('app-alert-banner')).toBeNull();
    (cars[1].querySelector('[data-left-out-include]') as HTMLElement).click();
    expect(picked).toHaveBeenCalledWith('v2');
  });

  it('nada de fora: não sobra cartão vazio', () => {
    const f = renderNext(PayoutLeftOut, { leftOut: null, ownerName: 'Sérgio' });
    expect((f.nativeElement as HTMLElement).querySelector('[data-left-out]')).toBeNull();
  });

  it('reembolso: uma linha por item, "18/12, 09:20", sem cabeçalho de tabela, com as ações', () => {
    const f = renderNext(ReimbursementList, {
      label: 'Reembolsos',
      items: [
        {
          id: 'r1', kind: 'TOLL', cents: 2800, occurredAt: '2026-12-18T12:20:00Z', plaza: 'Praça Exemplo',
          provider: 'Concessionária Exemplo', hasAttachment: true, settled: false,
        },
      ],
    });
    const el = f.nativeElement as HTMLElement;
    const row = el.querySelector('[data-rb-row]');
    expect(words(row)).toContain(`${dayTime('2026-12-18T12:20:00Z', ', ')}. Praça Exemplo, Concessionária Exemplo`);
    expect(words(row)).not.toContain('·');
    expect(row?.querySelector('[data-rb-value]')?.className).not.toMatch(/emerald|green/);
    expect(row?.querySelector('app-actions-menu')).not.toBeNull();
    expect(el.querySelector('table')).toBeNull();
  });

  it('a trilha mostra quem mexeu com as iniciais e abre o resto', () => {
    const changes = [1, 2, 3, 4, 5, 6].map((n) => ({
      kind: 'MARKED',
      at: `2026-12-1${n}T12:00:00Z`,
      byName: 'Marina Exemplo',
      byRole: 'OWNER',
      periodStart: null,
      periodEnd: null,
      vehicleId: null,
      plate: null,
      fields: [],
    })) as PayoutChange[];
    const f = renderNext(PayoutTrail, { changes });
    const el = f.nativeElement as HTMLElement;
    const before = el.querySelectorAll('[data-trail-row]').length;
    expect(before).toBeLessThan(6);
    expect(words(el.querySelector('app-initials'))).toBe('ME');
    (el.querySelector('[data-trail-more]') as HTMLElement).click();
    f.detectChanges();
    expect(el.querySelectorAll('[data-trail-row]')).toHaveLength(6);
  });

  it('dia sempre aberto no computador: o calendário já aparece ao lado, sem tocar em "Outro dia"', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const f = renderNext(Days, {}, [provideRouter([])]);
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-day]')).not.toBeNull();
    f.componentInstance.open.set(false);
    f.detectChanges();
    expect(el.querySelector('[data-day]')).toBeNull();
  });
});
