import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { UiNext } from '../../services/ui-next.service';
import type { RentalResponseDto } from '../../types/rental.types';
import { RentalDetail } from './rental-detail';

const BASE = `${environment.apiUrl}/rentals`;

const rental = (id: string, over: Partial<RentalResponseDto> = {}): RentalResponseDto =>
  ({
    id,
    vehicleId: `v-${id}`,
    driverId: `d-${id}`,
    startDate: '2026-11-24',
    endDate: '2026-12-22',
    periodRate: 60_000,
    totalAmount: 240_000,
    caucaoAmount: 120_000,
    caucaoPaid: false,
    status: 'ACTIVE',
    billingFrequency: 'WEEKLY',
    automaticCharge: true,
    notes: null,
    charges: [],
    createdAt: '2026-11-24T00:00:00Z',
    modifiedAt: '2026-11-24T00:00:00Z',
    ...over,
  }) as RentalResponseDto;

function signIn(role: string): void {
  const payload = { role, exp: Math.floor(Date.now() / 1000) + 3600 };
  sessionStorage.setItem('token', `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.s`);
}

async function settle(fixture: ComponentFixture<RentalDetail>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

async function mount(on: boolean, role = 'OWNER', features: string[] = []) {
  sessionStorage.clear();
  signIn(role);
  sessionStorage.setItem('features', JSON.stringify(features));
  const params = new BehaviorSubject(convertToParamMap({ id: 'r-1' }));
  TestBed.configureTestingModule({
    imports: [RentalDetail],
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideNoopAnimations(),
      { provide: UiNext, useValue: { on: signal(on) } },
      {
        provide: ActivatedRoute,
        useValue: {
          paramMap: params,
          snapshot: { paramMap: params.value, queryParamMap: convertToParamMap({}) },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(RentalDetail);
  const http = TestBed.inject(HttpTestingController);
  await settle(fixture);
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, http, params, host };
}

/** Answers what the page asked; a pattern in `keep` leaves those requests on their way. */
function answer(http: HttpTestingController, keep?: string) {
  return http
    .match((r) => r.method === 'GET')
    .filter((req) => {
      if (keep && req.request.url.includes(keep)) return true;
      if (!req.cancelled) req.flush(req.request.url.includes('signature') ? null : []);
      return false;
    });
}

describe('RentalDetail in the new look', () => {
  afterEach(() => sessionStorage.clear());

  it('one card holds the deposit and the charges, and the deposit comes first', async () => {
    const { fixture, http, host } = await mount(true);
    http.expectOne(`${BASE}/r-1`).flush(
      rental('r-1', {
        charges: [
          {
            id: 'c-1',
            kind: 'RENTAL_PERIOD',
            periodIndex: 0,
            amount: 60_000,
            status: 'PENDING',
            dueDate: '2099-01-01',
          },
        ] as RentalResponseDto['charges'],
      }),
    );
    await settle(fixture);
    const rows = [...host.querySelectorAll('[data-testid=charge-row]')].map((r) => r.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Caução');
    expect(rows[1]).toContain('Semana 1');
  });

  it.each([
    [true, 'USED_DAYS', 'Semana 2, 1 dia de 7'],
    [false, 'USED_DAYS', 'Semana 2, 1 dia de 7'],
    [true, undefined, 'Semana 2'],
    [false, 'FULL_PERIOD', 'Semana 2'],
  ])('new look %s, rule %s: the last charge reads "%s"', async (on, lastPeriodRule, name) => {
    const { fixture, http, host } = await mount(on);
    const charges = [0, 1].map((periodIndex) => ({
      id: `c-${periodIndex}`, kind: 'RENTAL_PERIOD', periodIndex, amount: 60_000, status: 'PENDING', dueDate: '2099-01-01',
    }));
    http.expectOne(`${BASE}/r-1`).flush(
      rental('r-1', { endDate: '2026-12-02', lastPeriodRule, charges: charges as RentalResponseDto['charges'] }),
    );
    await settle(fixture);
    expect(host.textContent).toContain(name);
    expect(host.textContent!.includes('1 dia de 7')).toBe(name !== 'Semana 2');
    expect(host.textContent).not.toContain('Semana 1, 1 dia');
  });

  it.each([true, false])('renewed and split (new look %s): the days of the charge, before the part', async (on) => {
    const { fixture, http, host } = await mount(on);
    const part = (instalmentIndex: number) => ({
      id: `p-${instalmentIndex}`, kind: 'RENTAL_PERIOD', periodIndex: 1, periodDays: 1, instalmentIndex, instalmentCount: 2, amount: 4_286, status: 'PENDING', dueDate: '2099-01-01',
    });
    const whole = { ...part(1), id: 'w', periodIndex: 2, periodDays: 7, instalmentCount: 1 };
    http.expectOne(`${BASE}/r-1`).flush(
      rental('r-1', { endDate: '2026-12-09', renewalCount: 1, lastPeriodRule: 'USED_DAYS', charges: [part(1), part(2), whole] as RentalResponseDto['charges'] }),
    );
    await settle(fixture);
    expect(host.textContent).toContain('Semana 2, 1 dia de 7, parcela 1 de 2');
    expect(host.textContent).not.toContain('parcela 1 de 2, 1 dia de 7');
    expect(host.textContent).not.toContain('Semana 3, ');
  });

  it('today: the new card and the new actions are not there', async () => {
    const { fixture, http, host } = await mount(false);
    http.expectOne(`${BASE}/r-1`).flush(rental('r-1'));
    await settle(fixture);
    expect(host.querySelector('app-rental-charges-card')).toBeNull();
    expect(host.querySelector('app-rental-head-actions')).toBeNull();
    expect(host.querySelector('h1')?.textContent).toContain('Detalhes do aluguel');
  });

  it('the driver sees neither the charges nor the actions of the company', async () => {
    const { fixture, http, host } = await mount(true, 'DRIVER');
    http.expectOne(`${BASE}/r-1`).flush(rental('r-1'));
    await settle(fixture);
    expect(host.querySelector('app-rental-charges-card')).toBeNull();
    expect(host.querySelector('app-rental-head-actions')).toBeNull();
    expect(host.querySelector('app-detail-actions')).toBeNull();
  });

  it('an answer of the previous rental never lands on the next one', async () => {
    const { fixture, http, params, host } = await mount(true);
    http.expectOne(`${BASE}/r-1`).flush(rental('r-1'));
    await settle(fixture);
    const [late] = answer(http, '/drivers/d-r-1');
    expect(late).toBeDefined();

    params.next(convertToParamMap({ id: 'r-2' }));
    await settle(fixture);

    expect(late.cancelled).toBe(true);
    http.expectOne(`${BASE}/r-2`).flush(rental('r-2', { notes: 'Outro aluguel' }));
    await settle(fixture);
    expect(host.textContent).toContain('Outro aluguel');
  });

  it('leaving before the first answer cancels it', async () => {
    const { http, fixture } = await mount(true);
    const first = http.expectOne(`${BASE}/r-1`);
    fixture.destroy();
    expect(first.cancelled).toBe(true);
  });

  it('opens by itself with one read of the documents and of the photos', async () => {
    const { fixture, http, host } = await mount(true);
    http.expectOne(`${BASE}/r-1`).flush(rental('r-1'));
    await settle(fixture);
    const reads = () => http.match((r) => /\/(documents|photos)$/.test(r.url));
    const first = reads();
    expect(first).toHaveLength(3);
    first.forEach((req) => req.flush([]));
    await settle(fixture);
    expect(host.querySelector('app-rental-contract-card')).not.toBeNull();
    expect(reads()).toHaveLength(0);
  });

  it.each([
    [true, /Devolvida por fora, R\$\s500,00, 15\/12/],
    [false, /Devolvida por fora · R\$\s500,00 · 15\/12/],
  ])('the returned deposit, new look %s', async (on, line) => {
    const { fixture, http, host } = await mount(on);
    http.expectOne(`${BASE}/r-1`).flush(
      rental('r-1', {
        status: 'COMPLETED',
        caucaoAmount: 50_000,
        caucaoPaid: true,
        caucaoRefundMethod: 'MANUAL',
        caucaoRefundedAmount: 50_000,
        caucaoRefundedAt: '2026-12-15T12:00:00',
      }),
    );
    await settle(fixture);
    expect(host.textContent).toMatch(line);
  });

  // A running rental is renewed or completed; only a reserved one is cancelled, as today.
  it.each([
    ['ACTIVE', 'Renovar aluguel', 'renewOpen'],
    ['ACTIVE', 'Concluir aluguel', 'completeOpen'],
    ['RESERVED', 'Cancelar aluguel', 'cancelOpen'],
  ] as const)('the 3 dots of a rental %s: %s', async (status, label, opened) => {
    const { fixture, http, host } = await mount(true, 'OWNER', ['CHARGES_FLEX', 'RENTAL_RENEWAL']);
    http.expectOne(`${BASE}/r-1`).flush(rental('r-1', { status, endDate: '2099-12-22' }));
    await settle(fixture);
    answer(http);
    await settle(fixture);
    const page = fixture.componentInstance as unknown as Page;
    expect(page[opened]()).toBe(false);
    host.querySelector<HTMLButtonElement>('app-detail-actions button[aria-haspopup]')?.click();
    await settle(fixture);
    const items = [...document.querySelectorAll<HTMLButtonElement>('button[dataListMenuItem]')];
    const item = items.find((b) => b.textContent?.trim() === label);
    expect(item, label).toBeDefined();
    item?.click();
    await settle(fixture);
    expect(page[opened]()).toBe(true);
  });
});

/** The page's own signals, by name. */
type Page = Record<string, WritableSignal<unknown>> &
  Record<'askDelete' | 'confirmDelete' | 'activate', () => void>;

/** What a dialog, a sheet or a note leaves behind, and how each one looks closed. */
const CLOSED: Record<string, unknown> = {
  cancelOpen: false,
  cancelBusy: false,
  completeOpen: false,
  completeBusy: false,
  overduePreview: null,
  overduePreviewLoading: false,
  overduePreviewError: null,
  deleteOpen: false,
  deleting: false,
  deleteRemoveOverdue: false,
  supportDeleteRemovals: null,
  activateBusy: false,
  retrying: null,
  markCaucaoOpen: false,
  unmarkCaucaoOpen: false,
  caucaoBusy: false,
  settleRefundMethod: null,
  settleRefundBusy: false,
  markPaidTarget: null,
  markPaidBusy: false,
  unmarkPaidTarget: null,
  unmarkPaidBusy: false,
  reconciling: null,
  reconcileNote: null,
  cancelChargeTarget: null,
  cancelChargeNote: '',
  cancelChargeBusy: false,
  cancelChargeMarkReceived: false,
  cancelChargeResult: null,
  generatingCaucao: false,
  renewOpen: false,
  renegotiateFor: null,
  agreementSheetId: null,
  receivedOutsideTarget: null,
  receivedOutsideSheetOpen: false,
  receivedOutsideDraft: null,
  receivedOutsideConfirmOpen: false,
  receivedOutsideBusy: false,
  receivedOutsideDateError: null,
  receivedOutsideServerError: null,
};

describe.each([
  ['new look', true],
  ['today', false],
])('RentalDetail when the address changes or a read fails (%s)', (_, on) => {
  afterEach(() => sessionStorage.clear());

  async function open() {
    const m = await mount(on);
    m.http.expectOne(`${BASE}/r-1`).flush(rental('r-1', { status: 'RESERVED' }));
    await settle(m.fixture);
    const goToNext = async () => {
      m.params.next(convertToParamMap({ id: 'r-2' }));
      await settle(m.fixture);
      m.http.expectOne(`${BASE}/r-2`).flush(rental('r-2', { status: 'RESERVED' }));
      await settle(m.fixture);
    };
    return { ...m, goToNext, page: m.fixture.componentInstance as unknown as Page };
  }

  it('"Excluir" opened on one rental never deletes the next one', async () => {
    const { http, page, goToNext, fixture } = await open();
    page.askDelete();
    await settle(fixture);
    expect(document.querySelector('[role=alertdialog], [role=dialog]')).not.toBeNull();

    await goToNext();

    expect(document.querySelector('[role=alertdialog], [role=dialog]')).toBeNull();
    expect(http.match((r) => r.method === 'DELETE')).toHaveLength(0);
  });

  it('every dialog, sheet, target and note starts over', async () => {
    const { http, page, params, fixture } = await open();
    for (const [name, closed] of Object.entries(CLOSED)) {
      page[name].set(typeof closed === 'boolean' ? true : { id: 'of the previous rental' });
    }
    params.next(convertToParamMap({ id: 'r-2' }));
    fixture.detectChanges();
    const left = Object.keys(CLOSED).filter((name) => page[name]() !== CLOSED[name]);
    expect(left).toEqual([]);
    http.expectOne(`${BASE}/r-2`);
  });

  it('a late delete of the previous rental neither leaves the page nor frees the button', async () => {
    const { http, page, goToNext, fixture } = await open();
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page.askDelete();
    page.confirmDelete();
    const late = http.expectOne((r) => r.method === 'DELETE');
    await goToNext();
    expect(late.cancelled).toBe(false);
    page.askDelete();
    page.confirmDelete();
    expect(http.expectOne((r) => r.method === 'DELETE').request.url).toContain('/r-2');

    late.flush(null);
    await settle(fixture);

    expect(go).not.toHaveBeenCalled();
    expect(page['deleting']()).toBe(true);
  });

  it('a delete answered after the page was left does not pull the person to the list', async () => {
    const { http, page, fixture } = await open();
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page.askDelete();
    page.confirmDelete();
    const late = http.expectOne((r) => r.method === 'DELETE');
    fixture.destroy();
    expect(late.cancelled).toBe(false);
    late.flush(null);
    expect(go).not.toHaveBeenCalled();
  });

  it('a late activation of the previous rental does not replace the open one', async () => {
    const { http, page, goToNext, fixture } = await open();
    page.activate();
    const late = http.expectOne(`${BASE}/r-1/activate`);
    await goToNext();
    late.flush(rental('r-1', { status: 'ACTIVE' }));
    await settle(fixture);
    expect(page['rental']()).toMatchObject({ id: 'r-2', status: 'RESERVED' });
    expect(page['activateBusy']()).toBe(false);
  });

  it('only a 404 says the rental was not found; any other failure can be tried again', async () => {
    const { fixture, http, host } = await mount(on);
    http.expectOne(`${BASE}/r-1`).flush(null, { status: 500, statusText: 'Error' });
    await settle(fixture);
    expect(host.textContent).not.toContain('Aluguel não encontrado');
    host.querySelector<HTMLButtonElement>('app-load-failed [data-load-retry]')?.click();
    await settle(fixture);
    http.expectOne(`${BASE}/r-1`).flush(null, { status: 404, statusText: 'Not Found' });
    await settle(fixture);
    expect(host.textContent).toContain('Aluguel não encontrado.');
    expect(host.querySelector('app-load-failed')).toBeNull();
  });

  it('a history that failed to load says so and can be tried again', async () => {
    const { fixture, http, host } = await open();
    http
      .expectOne(`${BASE}/r-1/history`)
      .flush(null, { status: 500, statusText: 'Error' });
    await settle(fixture);
    const card = host.querySelector('app-rental-history-card');
    expect(card?.textContent).not.toContain('Nenhum evento registrado');
    card?.querySelector<HTMLButtonElement>('app-load-failed [data-load-retry]')?.click();
    http.expectOne(`${BASE}/r-1/history`).flush([]);
    await settle(fixture);
    expect(card?.textContent).toContain('Nenhum evento registrado');
  });

  it('documents that failed to load never look like a missing contract', async () => {
    const { fixture, http, host } = await open();
    const reads = () => http.match((r) => /\/(documents|photos)$/.test(r.url));
    reads().forEach((req) =>
      req.request.url.endsWith('/documents')
        ? req.flush(null, { status: 500, statusText: 'Error' })
        : !req.cancelled && req.flush([]),
    );
    await settle(fixture);
    const list = host.querySelector('app-rental-progress-checklist');
    expect(list?.textContent).not.toContain('Falta o contrato');
    expect(list?.textContent).not.toContain('Anexe o');
    list?.querySelector<HTMLButtonElement>('app-load-failed [data-load-retry]')?.click();
    reads().forEach((req) => req.flush([]));
    await settle(fixture);
    expect(list?.querySelector('app-load-failed')).toBeNull();
    expect(list?.textContent).toContain('Contrato');
  });
});
