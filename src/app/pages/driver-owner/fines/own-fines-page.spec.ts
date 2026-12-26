import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { environment } from '../../../../environments/environment';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { DriverFine, DriverLookupStatus } from '../../../types/driver-fine.types';
import { DRIVER_FINANCE_TODAY } from '../../driver-finance/driver-finance.source';
import { lookup, lookupStatus } from '../plan/plan.testing';
import { OwnFinesPage } from './own-fines-page';
import { PAID_FINE, driverFine } from './own-fines.testing';

const FINES = `${environment.apiUrl}/driver/fines`;
const LOOKUP = `${environment.apiUrl}/driver/fine-lookup`;
const PAID_NEXT = lookupStatus({
  nextIsFree: false,
  nextPriceCents: 536,
  freeUsedThisMonth: 1,
  freeAgainOn: '2027-01-01',
  last: lookup({ id: 'old', free: true, priceCents: 0 }),
});

describe('fines of his own car', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<OwnFinesPage>;
  const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? '';
  const q = <T extends HTMLElement>(sel: string) => document.body.querySelector<T>(sel);
  const press = (sel: string) => {
    q(sel)!.click();
    fixture.detectChanges();
  };
  const flushList = (fines: DriverFine[]) => {
    http
      .expectOne((r) => r.url === FINES && r.method === 'GET')
      .flush({ content: fines, page: 0, size: 100, total: fines.length });
    fixture.detectChanges();
  };
  const flushStatus = (status: DriverLookupStatus) => {
    http.expectOne({ method: 'GET', url: LOOKUP }).flush(status);
    fixture.detectChanges();
  };

  afterEach(() => fixture.destroy());

  function open(fines: DriverFine[], status = lookupStatus()): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideUiNextOn(),
        { provide: DRIVER_FINANCE_TODAY, useValue: () => '2026-12-21' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OwnFinesPage);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    flushList(fines);
    flushStatus(status);
  }
  function openLookup(status: DriverLookupStatus): void {
    press('[data-open-lookup]');
    flushStatus(status);
  }

  it('lists his fines with the amount, the situation and the due date', () => {
    open([driverFine(), PAID_FINE]);
    expect(text()).toContain('Velocidade até 20% acima');
    expect(text()).toMatch(/R\$ 130,16/);
    expect(text()).toContain('Vence 12/01');
    expect(text()).toContain('Paga em 01/09');
    expect(q('[data-lookup-line]')!.textContent).toMatch(/1 busca grátis por mês\. Depois, R\$\s5,36/);
  });

  it('with none, the first thing is to enter one by hand', () => {
    open([]);
    expect(q<HTMLAnchorElement>('[data-action="first"]')!.getAttribute('href')).toBe('/minhas-multas/nova');
  });

  it('the free lookup is shown as free and goes at once, with no price', () => {
    open([driverFine()]);
    openLookup(lookupStatus());
    expect(q('[data-lookup-free]')!.textContent).toContain('Grátis');
    press('[data-lookup-go]');
    const req = http.expectOne({ method: 'POST', url: LOOKUP });
    expect(req.request.body).toEqual({ acceptedPriceCents: null });
    expect(text()).toContain('Buscando agora');
    req.flush({ lookup: lookup({ free: true, priceCents: 0, finesFound: 2, finesCreated: 1 }), replayed: false });
    fixture.detectChanges();
    expect(text()).toContain('2 multas encontradas');
    expect(q('[data-lookup-cost]')!.textContent).toContain('Foi a grátis do mês.');
    flushStatus(PAID_NEXT);
    flushList([driverFine(), PAID_FINE]);
  });

  it('a paid one shows its price and only leaves after the confirmation, with that price', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    expect(q('[data-lookup-paid]')!.textContent).toMatch(/R\$\s5,36/);
    press('[data-lookup-go]');
    http.expectNone({ method: 'POST', url: LOOKUP });
    expect(q('[data-lookup-confirm]')!.textContent).toContain('próxima fatura');
    press('[data-lookup-yes]');
    const req = http.expectOne({ method: 'POST', url: LOOKUP });
    expect(req.request.body).toEqual({ acceptedPriceCents: 536 });
    req.flush({ lookup: lookup({ free: false, priceCents: 536 }), replayed: false });
    fixture.detectChanges();
    expect(q('[data-lookup-cost]')!.textContent).toMatch(/R\$\s5,36, na próxima fatura/);
    flushStatus(PAID_NEXT);
    flushList([driverFine()]);
  });

  it('another price at the server: asks again instead of charging', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    press('[data-lookup-go]');
    press('[data-lookup-yes]');
    http
      .expectOne({ method: 'POST', url: LOOKUP })
      .flush({ code: 'FINES_PRICE_NOT_CONFIRMED', message: 'x' }, { status: 409, statusText: 'x' });
    flushStatus({ ...PAID_NEXT, nextPriceCents: 600 });
    expect(text()).toContain('O preço mudou.');
    expect(q('[data-lookup-paid]')!.textContent).toMatch(/R\$\s6,00/);
  });

  it('a lost answer is unknown: never "nothing was charged", and it is found again by reading', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    press('[data-lookup-go]');
    press('[data-lookup-yes]');
    http
      .expectOne({ method: 'POST', url: LOOKUP })
      .error(new ProgressEvent('error'), { status: 0 });
    flushStatus(PAID_NEXT);
    expect(q('[data-lookup-lost]')!.textContent).toContain('Não sabemos');
    expect(text()).not.toMatch(/não foi cobrad|nada foi cobrado/i);
    expect(q('[data-lookup-go]')).toBeNull();
    press('[data-lookup-check]');
    flushStatus({ ...PAID_NEXT, last: lookup({ id: 'new', free: false, priceCents: 536 }) });
    expect(q('[data-lookup-cost]')!.textContent).toMatch(/R\$\s5,36/);
    flushList([driverFine()]);
  });

  it('a failed lookup says what the server charged', () => {
    open([driverFine()]);
    openLookup(lookupStatus());
    press('[data-lookup-go]');
    http.expectOne({ method: 'POST', url: LOOKUP }).flush({
      lookup: lookup({ result: 'FAILED', free: true, priceCents: 0, finesFound: 0 }),
      replayed: false,
    });
    fixture.detectChanges();
    expect(text()).toContain('A busca não terminou');
    expect(q('[data-lookup-cost]')!.textContent).toContain('Esta busca não foi cobrada.');
    flushStatus(lookupStatus());
    flushList([driverFine()]);
  });

  it.each([
    ['DRIVER_PLAN_REQUIRED', '/meu-plano'],
    ['OWN_CAR_REQUIRED', '/meu-carro/novo'],
    ['FINES_VEHICLE_NOT_QUERYABLE', '/meu-carro/editar'],
  ])('refused by %s: says why and takes him to %s', (blockedReason, route) => {
    const status = lookupStatus({ canLookupNow: false, blockedReason });
    open([driverFine()], status);
    openLookup(status);
    expect(q('[data-lookup-block]')).not.toBeNull();
    expect(q(`app-bottom-sheet a[href="${route}"]`)).not.toBeNull();
    expect(q('[data-lookup-go]')).toBeNull();
  });

  it('refused at the last second by the limit of the month', () => {
    open([driverFine()]);
    openLookup(lookupStatus());
    press('[data-lookup-go]');
    http
      .expectOne({ method: 'POST', url: LOOKUP })
      .flush({ code: 'FINES_MANUAL_VEHICLE_LIMIT', message: 'x' }, { status: 400, statusText: 'x' });
    fixture.detectChanges();
    expect(q('[data-lookup-block]')!.textContent).toContain('Dia 1º libera de novo');
  });

  it('marks as paid with the day', () => {
    open([driverFine()]);
    fixture.componentInstance['paying'].set(driverFine());
    fixture.detectChanges();
    press('[data-pay-save]');
    const req = http.expectOne({ method: 'POST', url: `${FINES}/f-1/pay` });
    expect(req.request.body).toEqual({ paidDate: '2026-12-21' });
    req.flush(driverFine({ status: 'PAID', paidDate: '2026-12-21' }));
    flushList([driverFine({ status: 'PAID', paidDate: '2026-12-21' })]);
    expect(text()).toContain('Paga em 21/12');
  });

  it('deletes only after confirming', () => {
    open([driverFine()]);
    fixture.componentInstance['removing'].set(driverFine());
    fixture.detectChanges();
    http.expectNone({ method: 'DELETE', url: `${FINES}/f-1` });
    [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Excluir')!.click();
    http.expectOne({ method: 'DELETE', url: `${FINES}/f-1` }).flush(null);
    flushList([]);
    expect(q('[data-state="empty"]')).not.toBeNull();
  });
});
