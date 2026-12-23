import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DriverRentalChargesService } from '../../services/driver-rental-charges.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverDashboard } from './driver-dashboard';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from './driver-finance.source';
import { FakeFinanceSource, TODAY } from './driver-finance.testing';

/**
 * The «Aluguel da semana» slot of the Dashboard is the production card of Meu aluguel
 * (`app-driver-next-charge`), fed by the active rental's id; without a rental there is no card.
 */
describe.each(LOOKS)('DriverDashboard — «Aluguel da semana», $look', ({ next }) => {
  let source: FakeFinanceSource;
  const charges = { list: vi.fn((_id: string) => of([] as unknown[])) };

  function mount() {
    TestBed.configureTestingModule({
      imports: [DriverDashboard],
      providers: [
        provideRouter([]),
        ...lookProviders(next),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
        { provide: DriverRentalChargesService, useValue: charges },
      ],
    });
    const fixture = TestBed.createComponent(DriverDashboard);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    source = new FakeFinanceSource();
    charges.list.mockClear();
    document.body.innerHTML = '';
  });

  it('com aluguel ativo, mostra o card de produção e lê as cobranças daquele aluguel', () => {
    source.contextValue = {
      firstName: 'Carlos',
      licenseExpiry: null,
      rental: {
        rentalId: 'rental-1',
        vehicleLabel: 'Mobi',
        plate: null,
        periodAmount: 70000,
        periodDays: 7,
        startDate: '2026-10-01',
        nextCharge: null,
        charges: [],
      },
    };
    const host = mount();
    expect(host.querySelector(`app-driver-next-charge${next ? '' : '[data-cover]'}`)).not.toBeNull();
    expect(host.querySelector('app-driver-rent-cover-card')).toBeNull();
    expect(charges.list).toHaveBeenCalledWith('rental-1');
  });

  it('com cobrança atrasada, o aviso rose abre a tela, antes do resto', () => {
    charges.list.mockReturnValue(
      of([
        {
          id: 'c1',
          kind: 'RENTAL_PERIOD',
          amount: 65000,
          status: 'PAST_DUE',
          dueDate: '2026-09-01',
          periodIndex: 1,
          paidAt: null,
          checkoutUrl: 'https://pay.example/i/1',
        },
      ]),
    );
    source.contextValue = {
      firstName: 'Carlos',
      licenseExpiry: null,
      rental: {
        rentalId: 'rental-1',
        vehicleLabel: 'Mobi',
        plate: null,
        periodAmount: 70000,
        periodDays: 7,
        startDate: '2026-08-01',
        nextCharge: null,
        charges: [],
      },
    };
    const host = mount();
    const notice = host.querySelector('app-driver-overdue-notice');
    expect(notice).not.toBeNull();
    expect(notice!.querySelector('[data-pay-now]')).not.toBeNull();
    const hero = host.querySelector(next ? '[data-home-hero]' : '[data-hero]');
    expect(
      notice!.compareDocumentPosition(hero!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    charges.list.mockReturnValue(of([]));
  });

  if (next) {
    it('atrasada e a próxima: um só «Pagar agora», e cada cobrança aparece uma vez', () => {
      const charge = (id: string, status: string, dueDate: string, amount: number) => ({
        id,
        kind: 'RENTAL_PERIOD',
        amount,
        status,
        dueDate,
        periodIndex: 1,
        paidAt: null,
        checkoutUrl: 'https://pay.example/i/1',
      });
      const late = charge('c1', 'PAST_DUE', '2026-09-01', 61000);
      source.contextValue = {
        firstName: 'Carlos',
        licenseExpiry: null,
        rental: {
          rentalId: 'rental-1',
          vehicleLabel: 'Mobi',
          plate: null,
          periodAmount: 70000,
          periodDays: 7,
          startDate: '2026-08-01',
          nextCharge: null,
          charges: [],
        },
      };
      const pays = (host: HTMLElement) =>
        [...host.querySelectorAll('a')].filter((a) => a.textContent!.includes('Pagar agora'));
      const card = (host: HTMLElement) =>
        host.querySelector('app-driver-next-charge')!.textContent!.replace(/\s+/g, ' ');

      charges.list.mockReturnValue(of([late, charge('c2', 'PENDING', '2099-10-13', 65000)]));
      const both = mount();
      expect(pays(both)).toHaveLength(1);
      expect(card(both)).toContain('R$ 650,00');
      expect(card(both)).not.toContain('R$ 610,00');
      expect(card(both)).toContain('Ver aluguel');

      TestBed.resetTestingModule();
      charges.list.mockReturnValue(of([late]));
      expect(card(mount())).toContain('Nenhuma outra cobrança em aberto');

      TestBed.resetTestingModule();
      charges.list.mockReturnValue(of([charge('c2', 'PENDING', '2099-10-13', 65000)]));
      const calm = mount();
      expect(pays(calm)).toHaveLength(1);
      // Nothing to say: the host leaves no gap behind.
      expect(calm.querySelector('app-driver-overdue-notice')!.className).toContain('empty:hidden');
      charges.list.mockReturnValue(of([]));
    });
  }

  it('sem aluguel, não há card', () => {
    const host = mount();
    expect(host.querySelector('app-driver-overdue-notice')).toBeNull();
    expect(host.querySelector('app-driver-next-charge')).toBeNull();
    expect(charges.list).not.toHaveBeenCalled();
  });
});
