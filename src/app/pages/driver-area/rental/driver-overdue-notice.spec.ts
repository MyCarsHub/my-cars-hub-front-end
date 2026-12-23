import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DriverRentalChargesService } from '../../../services/driver-rental-charges.service';
import { DriverCharge } from '../../../types/driver-charges.types';
import { renderNext } from '../../../services/ui-next.testing';
import { DriverOverdueNotice } from './driver-overdue-notice';
import { DRIVER_RENTAL_TODAY } from './driver-rental-view';

const TODAY = '2026-10-10';

const charge = (over: Partial<DriverCharge> = {}): DriverCharge => ({
  id: 'c',
  kind: 'RENTAL_PERIOD',
  amount: 65000,
  status: 'PAST_DUE',
  dueDate: '2026-10-06',
  periodIndex: 1,
  paidAt: null,
  checkoutUrl: 'https://pay.example/i/1',
  ...over,
});

describe('DriverOverdueNotice — aviso de cobrança em atraso do motorista', () => {
  const service = { list: vi.fn() };

  function mount(rentalId = 'rental-1') {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DriverOverdueNotice],
      providers: [
        provideRouter([]),
        { provide: DriverRentalChargesService, useValue: service },
        { provide: DRIVER_RENTAL_TODAY, useValue: () => TODAY },
      ],
    });
    const fixture = TestBed.createComponent(DriverOverdueNotice);
    fixture.componentRef.setInput('rentalId', rentalId);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    service.list.mockReset();
  });

  it('mostra o valor e os dias de atraso, em rose, com «Pagar agora» para o aluguel dele', () => {
    service.list.mockReturnValue(of([charge()]));
    const host = mount('rental-1');

    const notice = host.querySelector<HTMLElement>('[data-driver-overdue-notice]');
    expect(notice).not.toBeNull();
    expect(notice!.className).toContain('bg-rose-50');
    expect(notice!.className).toContain('dark:bg-rose-500/10');
    expect(notice!.querySelector('[data-notice-title]')!.textContent).toContain(
      '1 cobrança atrasada',
    );
    expect(notice!.querySelector('[data-notice-amount]')!.textContent).toContain('650,00');
    expect(notice!.querySelector('[data-notice-late]')!.textContent).toContain('4 dias de atraso');
    const pay = notice!.querySelector<HTMLAnchorElement>('[data-pay-now]')!;
    expect(pay.textContent).toContain('Pagar agora');
    expect(pay.getAttribute('href')).toBe('/alugueis/rental-1');
    expect(pay.className).toContain('min-h-11');
  });

  it('soma as atrasadas e conta os dias da mais antiga; PENDING vencida também conta', () => {
    service.list.mockReturnValue(
      of([
        charge({ id: 'a', amount: 65000, dueDate: '2026-10-06' }),
        charge({ id: 'b', amount: 65000, dueDate: '2026-09-29', status: 'PENDING' }),
      ]),
    );
    const host = mount();

    expect(host.querySelector('[data-notice-title]')!.textContent).toContain(
      '2 cobranças atrasadas',
    );
    expect(host.querySelector('[data-notice-amount]')!.textContent).toContain('1.300,00');
    expect(host.querySelector('[data-notice-late]')!.textContent).toContain(
      '11 dias de atraso na mais antiga',
    );
  });

  it('só as cobranças DELE: lê apenas o aluguel recebido e ignora o que está em dia', () => {
    service.list.mockReturnValue(
      of([
        charge({ id: 'ok', status: 'PENDING', dueDate: '2026-10-13', amount: 99900 }),
        charge({ id: 'paid', status: 'PAID', dueDate: '2026-10-01', amount: 88800 }),
        charge({ id: 'late', amount: 65000 }),
      ]),
    );
    const host = mount('rental-do-carlos');

    expect(service.list).toHaveBeenCalledTimes(1);
    expect(service.list).toHaveBeenCalledWith('rental-do-carlos');
    const amount = host.querySelector('[data-notice-amount]')!.textContent!;
    expect(amount).toContain('650,00');
    expect(amount).not.toContain('999');
    expect(amount).not.toContain('888');
  });

  describe('FAILED vencida: a locadora está regularizando', () => {
    const failed = (over: Partial<DriverCharge> = {}): DriverCharge =>
      charge({ id: 'f', status: 'FAILED', checkoutUrl: null, dueDate: '2026-10-06', ...over });

    it('só FAILED vencida: texto da locadora, SEM botão Pagar, SEM link', () => {
      service.list.mockReturnValue(of([failed()]));
      const host = mount();

      const notice = host.querySelector<HTMLElement>('[data-driver-overdue-notice]');
      expect(notice).not.toBeNull();
      expect(notice!.querySelector('[data-notice-regularizing]')!.textContent).toContain(
        'Esta cobrança está sendo regularizada pela locadora',
      );
      expect(notice!.querySelector('[data-pay-now]')).toBeNull();
      expect(notice!.querySelector('a')).toBeNull();
      expect(notice!.querySelector('[data-notice-amount]')).toBeNull();
      expect(notice!.textContent!.toLowerCase()).not.toContain('falh');
    });

    it('várias FAILED: o texto vai para o plural', () => {
      service.list.mockReturnValue(of([failed(), failed({ id: 'f2' })]));
      expect(host(mount()).textContent).toContain(
        'Estas cobranças estão sendo regularizadas pela locadora',
      );
    });

    it('com atraso pagável + FAILED: UM só link (Pagar agora); o total NÃO soma a FAILED', () => {
      service.list.mockReturnValue(of([charge({ amount: 65000 }), failed({ amount: 99900 })]));
      const notice = mount().querySelector<HTMLElement>('[data-driver-overdue-notice]')!;

      expect(notice.querySelectorAll('a')).toHaveLength(1);
      expect(notice.querySelectorAll('[data-pay-now]')).toHaveLength(1);
      expect(notice.querySelector('[data-notice-amount]')!.textContent).toContain('650,00');
      expect(notice.querySelector('[data-notice-amount]')!.textContent).not.toContain('999');
      expect(notice.querySelector('[data-notice-title]')!.textContent).toContain('1 cobrança atrasada');
      expect(notice.querySelector('[data-notice-regularizing]')!.textContent).toContain(
        'regularizada pela locadora',
      );
    });

    it('FAILED que ainda não venceu, ou sem vencimento, não gera aviso', () => {
      service.list.mockReturnValue(
        of([failed({ dueDate: '2026-10-13' }), failed({ id: 'x', dueDate: TODAY }), failed({ id: 'y', dueDate: null })]),
      );
      expect(mount().querySelector('[data-driver-overdue-notice]')).toBeNull();
    });

    function host(el: HTMLElement): HTMLElement {
      return el;
    }
  });

  it('sem atraso, o aviso não aparece', () => {
    service.list.mockReturnValue(
      of([charge({ status: 'PENDING', dueDate: '2026-10-13' }), charge({ status: 'PAID' })]),
    );
    expect(mount().querySelector('[data-driver-overdue-notice]')).toBeNull();
  });

  it('vence hoje não é atraso', () => {
    service.list.mockReturnValue(of([charge({ status: 'PENDING', dueDate: TODAY })]));
    expect(mount().querySelector('[data-driver-overdue-notice]')).toBeNull();
  });

  it('se a leitura falha, o aviso fica quieto (o card ao lado oferece o retry)', () => {
    service.list.mockReturnValue(throwError(() => new Error('boom')));
    expect(mount().querySelector('[data-driver-overdue-notice]')).toBeNull();
  });

  describe('visual novo', () => {
    const next = (list: DriverCharge[]) => {
      service.list.mockReturnValue(of(list));
      TestBed.resetTestingModule();
      const fixture = renderNext(DriverOverdueNotice, { rentalId: 'rental-1' }, [
        provideRouter([]),
        { provide: DriverRentalChargesService, useValue: service },
        { provide: DRIVER_RENTAL_TODAY, useValue: () => TODAY },
      ]);
      expect(fixture.componentInstance.overdue()).toBe(list.some((c) => c.status !== 'FAILED'));
      const host = fixture.nativeElement as HTMLElement;
      const text = (host.textContent ?? '').replace(/\s+/g, ' ').trim();
      return { host, text };
    };
    const two = [
      charge({ id: 'a', dueDate: '2026-10-06' }),
      charge({ id: 'b', dueDate: '2026-09-29', amount: 60000 }),
    ];

    it('cartão da cor da página: só o chip tem a cor da situação, e um só «Pagar agora»', () => {
      const { host } = next(two);
      const rose = [...host.querySelectorAll('[class*="rose"]')];
      expect(rose.map((el) => el.textContent!.trim())).toEqual(['Atrasada']);
      const pay = host.querySelectorAll<HTMLAnchorElement>('[data-pay-now]');
      expect(pay).toHaveLength(1);
      expect(pay[0].getAttribute('href')).toBe('/alugueis/rental-1');
    });

    it('o valor é o da mais antiga, como o servidor mandou: a tela não soma', () => {
      const { text } = next(two);
      expect(text).toContain('2 cobranças em atraso');
      expect(text).toContain('A mais antiga: R$ 600,00, venceu em 29/09');
      expect(text).toContain('11 dias de atraso');
      expect(text).not.toContain('1.250');
    });

    it('só a que a locadora regulariza: o aviso fica, sem botão e sem chip', () => {
      const { host, text } = next([charge({ status: 'FAILED' })]);
      expect(text).toContain('Esta cobrança está sendo regularizada pela locadora');
      expect(text).not.toContain('Atrasada');
      expect(host.querySelector('[data-pay-now]')).toBeNull();
    });
  });
});
