import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, NEVER, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DriverRentalChargesService } from '../../../services/driver-rental-charges.service';
import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import type { DriverCharge } from '../../../types/driver-charges.types';
import { DriverNextCharge } from './driver-next-charge';
import { DRIVER_RENTAL_TODAY } from './driver-rental-view';

const charge = (over: Partial<DriverCharge> = {}): DriverCharge => ({
  id: 'c1',
  kind: 'RENTAL_PERIOD',
  amount: 65000,
  status: 'PENDING',
  dueDate: '2026-12-26',
  periodIndex: 11,
  paidAt: null,
  checkoutUrl: 'https://pay.example/i/1',
  ...over,
});

describe.each(LOOKS)('DriverNextCharge, $look', ({ next }) => {
  let today = '2026-12-23';
  afterEach(() => {
    today = '2026-12-23';
    vi.useRealTimers();
  });

  function mount(answer: Observable<DriverCharge[]>): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...lookProviders(next),
        { provide: DRIVER_RENTAL_TODAY, useValue: () => today },
        { provide: DriverRentalChargesService, useValue: { list: () => answer } },
      ],
    });
    const fixture = TestBed.createComponent(DriverNextCharge);
    fixture.componentRef.setInput('rentalId', 'r1');
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const flat = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('a próxima cobrança com valor, dia e o caminho para o aluguel', () => {
    const host = mount(of([charge()]));
    expect(flat(host)).toContain('R$ 650,00');
    expect(flat(host)).toContain('26/12');
    expect(host.querySelector('a[href="/alugueis/r1"]')).not.toBeNull();
  });

  it('leitura falhou: diz que falhou, nunca "nenhuma cobrança"', () => {
    const text = flat(mount(throwError(() => new Error('500'))));
    expect(text).toMatch(/Não foi possível carregar/);
    expect(text).not.toContain('Nenhuma cobrança');
  });

  if (!next) return;

  it('a tela aberta na virada do dia conta de novo os dias que faltam', () => {
    vi.useFakeTimers();
    const host = mount(of([charge()]));
    expect(flat(host.querySelector('[data-next-due]'))).toBe('Vence em 3 dias.');
    today = '2026-12-24';
    vi.advanceTimersByTime(60_000);
    TestBed.tick();
    expect(flat(host.querySelector('[data-next-due]'))).toBe('Vence em 2 dias.');
  });

  it('sábado leva "no", segunda leva "na"; hoje e atraso mudam a frase', () => {
    const line = (c: DriverCharge) => {
      TestBed.resetTestingModule();
      const host = mount(of([c]));
      return `${flat(host.querySelector('[data-next-line]'))} | ${flat(host.querySelector('[data-next-due]'))}`;
    };
    expect(line(charge())).toBe('R$ 650,00 no sábado, 26/12 | Vence em 3 dias.');
    expect(line(charge({ dueDate: '2026-12-28' }))).toBe(
      'R$ 650,00 na segunda, 28/12 | Vence em 5 dias.',
    );
    expect(line(charge({ dueDate: '2026-12-23' }))).toContain('Vence hoje.');
    expect(line(charge({ dueDate: '2026-12-21', status: 'PAST_DUE' }))).toBe(
      'R$ 650,00, venceu em 21/12 | 2 dias de atraso. Pode incluir multa e juros.',
    );
  });

  it('carregando não mostra texto de vazio; sem cobrança, não oferece pagar', () => {
    expect(flat(mount(NEVER))).toBe('Aluguel da semana');
    TestBed.resetTestingModule();
    const host = mount(of([]));
    expect(flat(host)).toContain('Nenhuma cobrança em aberto');
    expect(host.querySelector('[data-how-to-pay]')).toBeNull();
  });
});
