import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../../environments/environment';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { DriverFine, DriverLookup, DriverLookupStatus } from '../../../types/driver-fine.types';
import { DRIVER_FINANCE_TODAY } from '../../driver-finance/driver-finance.source';
import { lookup, lookupStatus } from '../plan/plan.testing';
import { CHECK_EVERY_MS, CONFIRM_AFTER_MS, GIVE_UP_MS, SETTLED_MS } from './lookup-desk';
import { OwnFineRecords } from './own-fine-records';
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

  const wait = (ms: number) => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };
  /** The yes to the price, after the moment in which a double tap is ignored. */
  const yes = () => {
    wait(CONFIRM_AFTER_MS);
    press('[data-lookup-yes]');
  };
  const loseTheAnswer = () =>
    http
      .expectOne({ method: 'POST', url: LOOKUP })
      .error(new ProgressEvent('error'), { status: 0 });
  const busyWith = (over: Partial<DriverLookup>, blockedReason = 'FINES_LOOKUP_IN_PROGRESS') => ({
    ...PAID_NEXT,
    canLookupNow: false,
    blockedReason,
    last: lookup({ id: 'new', ...over }),
  });

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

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
    expect(q('[data-list-count]')?.textContent).toBe('2 multas');
    expect(q('[data-lookup-line]')!.textContent).toMatch(/1 busca grátis por mês\. Depois, R\$\s5,36/);
  });

  /** FEAT-0856: a cancelled fine is not a debt. */
  it('a cancelled fine offers no payment, in the menu and in the sheet', () => {
    open([driverFine({ status: 'CANCELED' })]);
    press('[aria-label^="Ações da multa"]');
    expect(q('[data-fine-edit]')).not.toBeNull();
    expect(q('[data-fine-pay]')).toBeNull();
    fixture.debugElement.query(By.directive(OwnFineRecords)).componentInstance.open.emit(driverFine({ status: 'CANCELED' }));
    fixture.detectChanges();
    expect(q('[data-fine-sheet]')).not.toBeNull();
    expect(q('[data-sheet-pay]')).toBeNull();
    expect(text()).not.toContain('Marcar como paga');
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
    yes();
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
    yes();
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
    yes();
    loseTheAnswer();
    flushStatus(PAID_NEXT);
    expect(q('[data-lookup-lost]')!.textContent).toContain('Não sabemos');
    expect(text()).not.toMatch(/não foi cobrad|nada foi cobrado/i);
    expect(q('[data-lookup-go]')).toBeNull();
    press('[data-lookup-check]');
    flushStatus({ ...PAID_NEXT, last: lookup({ id: 'new', free: false, priceCents: 536 }) });
    expect(q('[data-lookup-cost]')!.textContent).toMatch(/R\$\s5,36/);
    flushList([driverFine()]);
  });

  it('two quick taps on "Continuar" do not buy: the yes only counts after a moment', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    press('[data-lookup-go]');
    press('[data-lookup-yes]');
    wait(CONFIRM_AFTER_MS - 1);
    press('[data-lookup-yes]');
    http.expectNone({ method: 'POST', url: LOOKUP });
    wait(1);
    press('[data-lookup-yes]');
    http.expectOne({ method: 'POST', url: LOOKUP });
  });

  it('two quick taps on "Confirmar" buy one lookup, not two', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    press('[data-lookup-go]');
    wait(CONFIRM_AFTER_MS);
    // Both land before the screen changes, on the same button.
    const button = q('[data-lookup-yes]')!;
    button.click();
    button.click();
    fixture.detectChanges();
    expect(http.match({ method: 'POST', url: LOOKUP })).toHaveLength(1);
  });

  it.each(['RUNNING', 'WAITING'] as const)(
    'after a lost answer, a lookup still %s is not finished: goes on checking until it is',
    (result) => {
      open([driverFine()], PAID_NEXT);
      openLookup(PAID_NEXT);
      press('[data-lookup-go]');
      yes();
      loseTheAnswer();
      flushStatus(busyWith({ result, priceCents: 0 }));
      expect(text()).toContain('Uma busca está em andamento');
      expect(q('[data-lookup-cost]')).toBeNull();
      expect(q('[data-lookup-go]')).toBeNull();
      http.expectNone((r) => r.url === FINES);
      wait(CHECK_EVERY_MS);
      flushStatus(busyWith({ result, priceCents: 0 }));
      expect(text()).toContain('Uma busca está em andamento');
      wait(CHECK_EVERY_MS);
      flushStatus({ ...PAID_NEXT, last: lookup({ id: 'new', finesFound: 1, finesCreated: 1 }) });
      expect(text()).toContain('1 multa encontrada');
      expect(q('[data-lookup-cost]')!.textContent).toMatch(/R\$\s5,36/);
      flushList([driverFine(), PAID_FINE]);
      wait(CHECK_EVERY_MS * 3);
      http.expectNone({ method: 'GET', url: LOOKUP });
    },
  );

  it('an answer that says it is still waiting is followed until the end too', () => {
    open([driverFine()]);
    openLookup(lookupStatus());
    press('[data-lookup-go]');
    http.expectOne({ method: 'POST', url: LOOKUP }).flush({
      lookup: lookup({ id: 'new', result: 'WAITING', free: true, priceCents: 0 }),
      replayed: false,
    });
    flushStatus(busyWith({ result: 'WAITING' }, 'FINES_LOOKUP_PENDING'));
    expect(text()).toContain('Uma busca está em andamento');
    wait(CHECK_EVERY_MS);
    flushStatus({ ...PAID_NEXT, last: lookup({ id: 'new', free: true, priceCents: 0 }) });
    expect(q('[data-lookup-cost]')!.textContent).toContain('Foi a grátis do mês.');
    flushList([driverFine()]);
  });

  it('opened with one running (another visit): says so, and shows its end', () => {
    const busy = busyWith({ result: 'RUNNING' });
    open([driverFine()], busy);
    expect(q('[data-lookup-line]')!.textContent).toContain('Busca em andamento');
    openLookup(busy);
    expect(text()).toContain('Uma busca está em andamento');
    expect(q('[data-lookup-go]')).toBeNull();
    press('[data-lookup-check]');
    flushStatus({ ...PAID_NEXT, last: lookup({ id: 'new' }) });
    expect(text()).toContain('Nenhuma multa encontrada');
    flushList([driverFine()]);
  });

  it('refused because one is running: follows it instead of only refusing', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    press('[data-lookup-go]');
    yes();
    http
      .expectOne({ method: 'POST', url: LOOKUP })
      .flush({ code: 'FINES_LOOKUP_IN_PROGRESS', message: 'x' }, { status: 400, statusText: 'x' });
    flushStatus(busyWith({ result: 'RUNNING' }));
    wait(CHECK_EVERY_MS);
    flushStatus({ ...PAID_NEXT, last: lookup({ id: 'new' }) });
    expect(text()).toContain('Nenhuma multa encontrada');
    flushList([driverFine()]);
  });

  it('reopened after it finished: the result is still there, and another one takes a step more', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    press('[data-lookup-go]');
    yes();
    const done = { ...PAID_NEXT, last: lookup({ id: 'new' }) };
    http
      .expectOne({ method: 'POST', url: LOOKUP })
      .flush({ lookup: lookup({ id: 'new' }), replayed: false });
    flushStatus(done);
    flushList([driverFine()]);
    fixture.componentInstance['looking'].set(false);
    fixture.detectChanges();
    openLookup(done);
    expect(q('[data-lookup-cost]')!.textContent).toMatch(/R\$\s5,36/);
    expect(q('[data-lookup-go]')).toBeNull();
    press('[data-lookup-another]');
    expect(q('[data-lookup-go]')!.textContent).toContain('Continuar');
  });

  it('before another one, says what the last one brought and cost', () => {
    const status = { ...PAID_NEXT, last: lookup({ date: '2026-12-21', finesFound: 2 }) };
    open([driverFine()], status);
    openLookup(status);
    expect(q('[data-lookup-last]')!.textContent).toMatch(
      /Última busca em 21\/12: 2 multas encontradas\. Custou R\$\s5,36\./,
    );
  });

  it('one that never reached the server: only a good read, late enough, lets him try again', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    press('[data-lookup-go]');
    yes();
    loseTheAnswer();
    flushStatus(PAID_NEXT);
    expect(q('[data-lookup-lost]'), 'too early to know').not.toBeNull();
    wait(SETTLED_MS);
    // The timer asked in the meantime; this read fails, and proves nothing.
    http
      .expectOne({ method: 'GET', url: LOOKUP })
      .error(new ProgressEvent('error'), { status: 0 });
    fixture.detectChanges();
    expect(q('[data-lookup-lost]')).not.toBeNull();
    expect(q('[data-lookup-go]')).toBeNull();
    expect(text()).toContain('Não deu para conferir agora');
    press('[data-lookup-check]');
    flushStatus(PAID_NEXT);
    expect(q('[data-lookup-lost]')).toBeNull();
    expect(text()).toContain('A busca de antes não começou.');
    expect(q('[data-lookup-go]')).not.toBeNull();
  });

  it('his first lookup ever, lost: with none at the server it is too early to say anything', () => {
    open([driverFine()]);
    openLookup(lookupStatus());
    press('[data-lookup-go]');
    loseTheAnswer();
    flushStatus(lookupStatus());
    expect(q('[data-lookup-lost]')).not.toBeNull();
    expect(q('[data-lookup-go]')).toBeNull();
  });

  it('the same lookup again (`replayed`): says that it is the one of before, and charged nothing new', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    press('[data-lookup-go]');
    yes();
    const same = lookup({ id: 'old', finesFound: 2 });
    http.expectOne({ method: 'POST', url: LOOKUP }).flush({ lookup: same, replayed: true });
    flushStatus({ ...PAID_NEXT, last: same });
    flushList([driverFine()]);
    expect(q('[data-lookup-replayed]')!.textContent).toContain('Esta é a sua busca de antes');
    expect(text()).toContain('2 multas encontradas');
    expect(q('[data-lookup-cost]')!.textContent).toContain('Nada novo foi cobrado.');
    expect(q('[data-lookup-cost]')!.textContent).not.toContain('R$');
  });

  it('`replayed` and still waiting: its end does not look like a new charge either', () => {
    open([driverFine()], PAID_NEXT);
    openLookup(PAID_NEXT);
    press('[data-lookup-go]');
    yes();
    http.expectOne({ method: 'POST', url: LOOKUP }).flush({
      lookup: lookup({ id: 'new', result: 'WAITING', priceCents: 0 }),
      replayed: true,
    });
    flushStatus(busyWith({ result: 'WAITING' }, 'FINES_LOOKUP_PENDING'));
    wait(CHECK_EVERY_MS);
    flushStatus({ ...PAID_NEXT, last: lookup({ id: 'new' }) });
    flushList([driverFine()]);
    expect(q('[data-lookup-cost]')!.textContent).toContain('Nada novo foi cobrado.');
    // The next one is another lookup: its price shows again.
    press('[data-lookup-another]');
    press('[data-lookup-go]');
    yes();
    http
      .expectOne({ method: 'POST', url: LOOKUP })
      .flush({ lookup: lookup({ id: 'newer' }), replayed: false });
    flushStatus({ ...PAID_NEXT, last: lookup({ id: 'newer' }) });
    flushList([driverFine()]);
    expect(q('[data-lookup-replayed]')).toBeNull();
    expect(q('[data-lookup-cost]')!.textContent).toMatch(/R\$\s5,36, na próxima fatura/);
  });

  it.each([
    ['not started', undefined, 'A busca de antes não começou.'],
    ['not finished', 'RUNNING', 'A busca de antes não terminou.'],
  ] as const)(
    'one %s: "Você pode buscar agora" only when the server would take another',
    (_, result, sentence) => {
      for (const canLookupNow of [true, false]) {
        TestBed.resetTestingModule();
        document.body.innerHTML = '';
        open([driverFine()], PAID_NEXT);
        openLookup(PAID_NEXT);
        press('[data-lookup-go]');
        yes();
        loseTheAnswer();
        flushStatus(PAID_NEXT);
        wait(SETTLED_MS);
        const last = result ? lookup({ id: 'new', result }) : PAID_NEXT.last;
        const blockedReason = canLookupNow ? null : 'FINES_MANUAL_VEHICLE_LIMIT';
        flushStatus({ ...PAID_NEXT, last, canLookupNow, blockedReason });
        expect(text()).toContain(sentence);
        expect(text().includes('Você pode buscar agora.')).toBe(canLookupNow);
        expect(q('[data-lookup-block]') === null).toBe(canLookupNow);
        fixture.destroy();
      }
    },
  );

  it('a past lookup says what it cost, not on which invoice: that one may be closed', () => {
    const status = { ...PAID_NEXT, last: lookup({ date: '2026-10-02' }) };
    open([driverFine()], status);
    openLookup(status);
    expect(q('[data-lookup-last]')!.textContent).toMatch(/Última busca em 02\/10: .*Custou R\$\s5,36\./);
    expect(q('[data-lookup-last]')!.textContent).not.toContain('fatura');
  });

  it.each([
    ['DRIVER_PLAN_REQUIRED', 'A busca vem com o plano'],
    ['FINES_LOOKUP_UNAVAILABLE', 'A busca está fora do ar'],
  ])('a row left RUNNING does not hide %s', (blockedReason, title) => {
    const status = busyWith({ result: 'RUNNING' }, blockedReason);
    open([driverFine()], status);
    expect(q('[data-lookup-line]')!.textContent).not.toContain('Busca em andamento');
    openLookup(status);
    expect(q('[data-lookup-block]')!.textContent).toContain(title);
  });

  it('one that he saw running is still followed when another reason comes first, but not for ever', () => {
    open([driverFine()], busyWith({ result: 'RUNNING' }));
    openLookup(busyWith({ result: 'RUNNING' }));
    const masked = busyWith({ result: 'RUNNING' }, 'FINES_LOOKUP_UNAVAILABLE');
    wait(CHECK_EVERY_MS);
    flushStatus(masked);
    expect(text()).toContain('Uma busca está em andamento');
    vi.setSystemTime(Date.now() + GIVE_UP_MS);
    press('[data-lookup-check]');
    flushStatus(masked);
    expect(q('[data-lookup-block]')!.textContent).toContain('A busca está fora do ar');
    expect(text()).toContain('A busca de antes não terminou.');
  });

  it('one the server gave up on does not lock the page', () => {
    const abandoned = { ...PAID_NEXT, last: lookup({ id: 'new', result: 'RUNNING' }) };
    open([driverFine()], abandoned);
    openLookup(abandoned);
    expect(q('[data-lookup-go]')).not.toBeNull();
    expect(q('[data-lookup-last]')!.textContent).toContain('não terminou');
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
