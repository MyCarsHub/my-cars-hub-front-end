import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderNext } from '../../services/ui-next.testing';
import type { CashflowEventDto } from '../../types/dashboard.types';
import { FinancialCalendar } from './financial-calendar';

const ev = (date: string, direction: 'IN' | 'OUT', amountCents: number): CashflowEventDto => ({
  date,
  kind: direction === 'IN' ? 'RENTAL_RECEIPT_DUE' : 'FINE_PAID',
  direction,
  amountCents,
  label: 'x',
});

describe('FinancialCalendar no visual novo', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-12-04T15:00:00Z');
  });
  afterEach(() => vi.useRealTimers());

  const events = [ev('2026-12-04', 'IN', 150000), ev('2026-12-10', 'OUT', 30000)];

  it('dias com traço de entrada e saída, hoje pintado, totais no pé e o toque no dia', () => {
    const fixture = renderNext(FinancialCalendar, { events });
    const el = fixture.nativeElement as HTMLElement;
    const picked = vi.fn();
    fixture.componentInstance.daySelect.subscribe(picked);
    expect(el.querySelector('[data-today]')!.className).toContain('bg-primary-500');
    expect(el.querySelectorAll('[data-dot="in"]')).toHaveLength(1);
    expect(el.querySelectorAll('[data-dot="out"]')).toHaveLength(1);
    expect(el.querySelector('[data-tile="balance"]')!.textContent).toContain('1.200');
    el.querySelector<HTMLButtonElement>('[data-today]')!.click();
    expect(picked).toHaveBeenCalledExactlyOnceWith('2026-12-04');
  });

  it('dentro de uma folha a troca de mês não sobe para o título do cartão', () => {
    const fixture = renderNext(FinancialCalendar, { events });
    const nav = (fixture.nativeElement as HTMLElement).querySelector('app-calendar-nav')!;
    expect(nav.className).toContain('-mt-13');
    fixture.componentRef.setInput('inCard', false);
    fixture.detectChanges();
    expect(nav.className).not.toMatch(/-mt-/);
  });

  it('com o dia do negócio informado, hoje e o mês aberto são os dele, não os do aparelho', () => {
    vi.setSystemTime('2027-01-01T02:00:00Z');
    const fixture = renderNext(FinancialCalendar, { events, today: '2026-11-30' });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Novembro de 2026');
    expect(el.querySelector('[data-today]')!.textContent).toContain('30');
    fixture.componentRef.setInput('today', '2026-12-01');
    fixture.detectChanges();
    expect(el.querySelector('[data-today]')).toBeNull();
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Hoje')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Dezembro de 2026');
    expect(el.querySelector('[data-today]')!.textContent).toContain('1');
  });

  it('o caixa da plataforma, no admin, continua como hoje', () => {
    const el = renderNext(FinancialCalendar, { events, variant: 'platform' }).nativeElement as HTMLElement;
    expect(el.querySelector('app-calendar-face')).toBeNull();
  });
});
