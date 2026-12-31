import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { ImpersonationService } from '../../services/impersonation.service';
import { NotificationService } from '../../services/notification.service';
import { UiNext } from '../../services/ui-next.service';
import type { RentalChargeDto, RentalResponseDto } from '../../types/rental.types';
import { RentalDetail } from './rental-detail';

const BASE = `${environment.apiUrl}/rentals/r-1`;
const RESOLUTION = `${BASE}/charges/c8/resolution`;

const charge = (n: number, over: Partial<RentalChargeDto> = {}): RentalChargeDto =>
  ({
    id: `c${n}`,
    kind: 'RENTAL_PERIOD',
    amount: 70_000,
    status: 'PAST_DUE',
    provider: 'ASAAS',
    externalId: null,
    checkoutUrl: null,
    paidAt: null,
    dueDate: '2026-11-23',
    periodIndex: n - 1,
    periodStart: '2026-11-23',
    periodEnd: '2026-11-29',
    canResolve: true,
    canResolveOnClose: false,
    allowedOutcomes: ['NOT_OWED', 'DAYS_USED', 'LOSS'],
    ...over,
  }) as RentalChargeDto;

const answered = (over: Partial<RentalChargeDto> = {}): RentalChargeDto =>
  charge(8, {
    status: 'LOSS',
    canResolve: false,
    resolution: {
      outcome: 'LOSS',
      originalAmountCents: 70_000,
      daysUsed: null,
      periodDays: null,
      returnedOn: null,
      note: null,
      resolvedBy: { userId: 'u1', name: 'Marina Exemplo' },
      resolvedAt: '2026-12-30T13:42:00Z',
      canUndo: true,
    },
    ...over,
  });

const rental = (over: Partial<RentalResponseDto> = {}): RentalResponseDto =>
  ({
    id: 'r-1',
    vehicleId: 'v-1',
    driverId: 'd-1',
    startDate: '2026-10-05',
    endDate: '2026-12-29',
    completedAt: '2026-12-02',
    periodRate: 70_000,
    totalAmount: 700_000,
    caucaoAmount: 0,
    caucaoPaid: false,
    status: 'COMPLETED',
    billingFrequency: 'WEEKLY',
    automaticCharge: false,
    notes: null,
    charges: [charge(8)],
    createdAt: '2026-10-05T00:00:00Z',
    modifiedAt: '2026-10-05T00:00:00Z',
    ...over,
  }) as RentalResponseDto;

let fixture: ComponentFixture<RentalDetail>;
let http: HttpTestingController;

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
}

async function open(loaded: RentalResponseDto, features: string[] = [], support = false) {
  sessionStorage.clear();
  const payload = { role: 'OWNER', exp: Math.floor(Date.now() / 1000) + 3600 };
  sessionStorage.setItem('token', `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.s`);
  sessionStorage.setItem('features', JSON.stringify(features));
  const params = convertToParamMap({ id: 'r-1' });
  TestBed.configureTestingModule({
    imports: [RentalDetail],
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideNoopAnimations(),
      { provide: UiNext, useValue: { on: signal(true) } },
      ...(support
        ? [{
            provide: ImpersonationService,
            useValue: { active: signal(true), editMode: signal(true), readOnly: signal(false) },
          }]
        : []),
      {
        provide: ActivatedRoute,
        useValue: { paramMap: of(params), snapshot: { paramMap: params, queryParamMap: convertToParamMap({}) } },
      },
    ],
  });
  fixture = TestBed.createComponent(RentalDetail);
  http = TestBed.inject(HttpTestingController);
  await settle();
  http.expectOne(BASE).flush(loaded);
  await settle();
}

const q = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
async function click(id: string): Promise<void> {
  const el = q(id);
  expect(el, id).not.toBeNull();
  el!.click();
  await settle();
}
async function type(id: string, value: string): Promise<void> {
  const el = q(id) as HTMLInputElement;
  el.value = value;
  el.dispatchEvent(new Event('input'));
  await settle();
}
async function menu(name = 'Semana 8'): Promise<void> {
  document.querySelector<HTMLElement>(`button[aria-label="Ações: ${name}"]`)!.click();
  await settle();
}
/** The radio of an answer, and "Continuar". */
async function pick(outcome: string): Promise<void> {
  q(`resolve-${outcome}`)!.querySelector('input')!.click();
  await settle();
  await click('resolve-next');
}
async function ask(outcome: string): Promise<void> {
  await menu();
  await click('charge-menu-resolve');
  await pick(outcome);
}

describe('"Resolver parcela" on an ended rental', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-30T15:00:00Z'), toFake: ['Date'] }));
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it('an older server, which says nothing of it, keeps the menu as it was', async () => {
    await open(rental({ charges: [charge(8, { canResolve: undefined, canResolveOnClose: undefined })] }));
    await menu();
    expect(q('charge-menu-resolve')).toBeNull();
    expect(document.body.textContent).toContain('Marcar como paga');
  });

  it('a charge issued by Asaas stays as it was', async () => {
    await open(rental({ charges: [charge(8, { externalId: 'pay_1', canResolve: false })] }));
    await menu();
    expect(q('charge-menu-resolve')).toBeNull();
    expect(q('charge-menu-undo-resolution')).toBeNull();
  });

  it('the support session does not offer it: the server refuses it there', async () => {
    await open(rental({ charges: [charge(8, { externalId: 'pay_1' })] }), [], true);
    expect(q('charge-menu-resolve')).toBeNull();
  });

  it('the loss: one request per double tap, the row tells it, and the notice undoes it', async () => {
    await open(rental());
    await ask('LOSS');
    await type('resolve-note', '  Não responde  ');
    q('resolve-submit')!.click();
    q('resolve-submit')!.click();
    await settle();
    const req = http.expectOne({ method: 'POST', url: RESOLUTION });
    expect(req.request.body).toEqual({ outcome: 'LOSS', expectedAmount: 70_000, note: 'Não responde' });
    req.flush(answered());
    await settle();

    const row = document.querySelector('[data-charge=c8]')!;
    expect(row.textContent).toContain('Perda');
    expect(row.textContent).toContain('Vencia em 23/11');
    expect(q('charge-resolution-note')!.textContent).toContain('Marina Exemplo, 30/12 às 10:42');
    expect(q('charges-overdue')).toBeNull();

    const [notice] = TestBed.inject(NotificationService).notifications();
    expect(notice.message).toBe('Perda registrada.');
    notice.action!.run();
    http.expectOne({ method: 'DELETE', url: RESOLUTION }).flush(charge(8));
    await settle();
    expect(document.querySelector('[data-charge=c8]')!.textContent).toContain('Atrasada');
  });

  it('the days used: the value follows the days, and one above the charge does not go', async () => {
    await open(rental());
    await ask('DAYS_USED');
    expect(q('resolve-submit')!.getAttribute('aria-disabled')).toBe('true');
    await type('resolve-days', '3');
    expect((q('resolve-amount') as HTMLInputElement).value).toBe('300,00');
    expect(q('resolve-days-line')!.textContent).toContain('3 de 7 dias, a R$ 100,00 por dia');

    await type('resolve-amount', '750,00');
    expect(q('resolve-charge-sheet')!.textContent).toContain('Precisa ser menor que R$ 700,00');
    expect(q('resolve-submit')!.getAttribute('aria-disabled')).toBe('true');

    await type('resolve-amount', '250,00');
    await click('resolve-submit');
    const req = http.expectOne({ method: 'POST', url: RESOLUTION });
    expect(req.request.body).toEqual({ outcome: 'DAYS_USED', expectedAmount: 70_000, daysUsed: 3, amount: 25_000 });
  });

  it('a last charge already reduced to 3 days: the suggestion divides by those 3, and the name follows the answer', async () => {
    const last = { amount: 32_143, periodDays: 3, periodEnd: '2026-11-25' };
    await open(rental({ periodRate: 75_000, lastPeriodRule: 'USED_DAYS', charges: [charge(8, last)] }));
    await menu('Semana 8, 3 dias de 7');
    await click('charge-menu-resolve');
    await pick('DAYS_USED');
    await type('resolve-days', '1');
    expect((q('resolve-amount') as HTMLInputElement).value).toBe('107,14');
    expect(q('resolve-days-line')!.textContent).toContain('1 de 3 dias, a R$ 107,14 por dia');
    expect(q('resolve-charge-sheet')!.closest('app-bottom-sheet')!.textContent).toContain('Semana 8, 3 dias de 7, de 23/11 a 25/11');
    await click('resolve-submit');
    const req = http.expectOne({ method: 'POST', url: RESOLUTION });
    expect(req.request.body).toEqual({ outcome: 'DAYS_USED', expectedAmount: 32_143, daysUsed: 1, amount: 10_714 });
    const after = answered({ ...last, status: 'PAST_DUE', amount: 10_714 });
    after.resolution = { ...after.resolution!, outcome: 'DAYS_USED', originalAmountCents: 32_143, daysUsed: 1, periodDays: 3 };
    req.flush(after);
    await settle();
    const row = document.querySelector('[data-charge=c8]')!.textContent;
    expect(row).toContain('Semana 8, 1 dia de 7');
    expect(row).not.toContain('3 dias de 7');
    expect(row).toContain('Usou 1 de 3 dias');
  });

  it('over the days used only the loss is left: the sheet opens in it, for the current value', async () => {
    const days = answered({ status: 'PAST_DUE', amount: 30_000, canResolve: true, allowedOutcomes: ['LOSS'] });
    days.resolution = { ...days.resolution!, outcome: 'DAYS_USED', daysUsed: 3, periodDays: 7 };
    await open(rental({ charges: [days] }));
    await menu('Semana 8, 3 dias de 7');
    expect(q('charge-menu-undo-resolution')!.textContent).toContain('Desfazer dias usados');
    await click('charge-menu-resolve');
    expect(q('resolve-next')).toBeNull();
    expect(q('resolve-back')!.textContent).toContain('Cancelar');
    await click('resolve-submit');
    const req = http.expectOne({ method: 'POST', url: RESOLUTION });
    expect(req.request.body).toEqual({ outcome: 'LOSS', expectedAmount: 30_000 });
    req.flush({ ...answered({ amount: 30_000 }) });
    await settle();
    const row = document.querySelector('[data-charge=c8]')!.textContent;
    expect(row).toMatch(/R\$\s300,00/);
    expect(q('charge-original-amount')!.textContent).toMatch(/R\$\s700,00/);
  });

  it('a lost answer is never told as "not saved", and the list is read again', async () => {
    await open(rental());
    await ask('LOSS');
    await click('resolve-submit');
    http.expectOne({ method: 'POST', url: RESOLUTION }).error(new ProgressEvent('error'));
    await settle();
    expect(q('resolve-error')!.textContent).toContain('Não recebemos a confirmação');
    expect(q('resolve-submit')).toBeNull();
    await click('resolve-see');
    await vi.waitFor(async () => {
      await settle();
      http.expectOne(BASE).flush(rental({ charges: [answered()] }));
    });
    await settle();
    expect(document.querySelector('[data-charge=c8]')!.textContent).toContain('Perda');
  });

  it('a charge that changed is read again, and the sheet says what it was and what it is', async () => {
    await open(rental());
    await ask('LOSS');
    await click('resolve-submit');
    http
      .expectOne({ method: 'POST', url: RESOLUTION })
      .flush({ code: 'CHARGE_CHANGED', message: 'x' }, { status: 409, statusText: 'Conflict' });
    await settle();
    http
      .expectOne(BASE)
      .flush(rental({ charges: [charge(8, { status: 'PAID', paidAt: '2026-12-30T10:00:00', canResolve: false })] }));
    await settle();
    expect(q('resolve-error')!.textContent).toContain(
      'Antes: R$ 700,00, atrasada. Agora: R$ 700,00, paga.',
    );
    expect(q('resolve-effects')).toBeNull();
    expect(q('resolve-submit')).toBeNull();
  });

  it.each([
    ['the suggested value follows the new charge', null, '180,00', 18_000],
    ['the typed one stays', '250,00', '250,00', 25_000],
  ])('days used on a charge that changed value: %s', async (_, typed, shown, sent) => {
    await open(rental());
    await ask('DAYS_USED');
    await type('resolve-days', '3');
    if (typed) await type('resolve-amount', typed);
    await click('resolve-submit');
    http
      .expectOne({ method: 'POST', url: RESOLUTION })
      .flush({ code: 'CHARGE_CHANGED', message: 'x' }, { status: 409, statusText: 'Conflict' });
    await settle();
    http.expectOne(BASE).flush(rental({ charges: [charge(8, { amount: 42_000 })] }));
    await settle();
    expect((q('resolve-amount') as HTMLInputElement).value).toBe(shown);
    await click('resolve-submit');
    const again = http.expectOne({ method: 'POST', url: RESOLUTION });
    expect(again.request.body).toEqual({ outcome: 'DAYS_USED', expectedAmount: 42_000, daysUsed: 3, amount: sent });
  });

  it('undoing from the menu asks first; a refusal speaks on the page', async () => {
    await open(rental({ charges: [answered()] }));
    await menu();
    await click('charge-menu-undo-resolution');
    expect(document.body.textContent).toContain('Desfazer a perda?');
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Desfazer')!.click();
    await settle();
    http
      .expectOne({ method: 'DELETE', url: RESOLUTION })
      .flush({ code: 'CHARGE_CHANGED', message: 'x' }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(document.body.textContent).toContain('Esta parcela mudou enquanto você olhava');
  });

  it('a loss can still be marked as paid', async () => {
    await open(rental({ charges: [answered()] }));
    await menu();
    expect(document.body.textContent).toContain('Marcar como paga');
    expect(document.body.textContent).toContain('Desfazer perda');
  });
});

describe('the overdue charges inside the finishing dialog', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-30T15:00:00Z'), toFake: ['Date'] }));
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  const running = (over: Partial<RentalChargeDto> = {}) =>
    rental({
      status: 'ACTIVE',
      completedAt: null,
      endDate: '2027-01-04',
      charges: [8, 9].map((n) => charge(n, { canResolve: false, canResolveOnClose: true, ...over })),
    });
  const finish = async (): Promise<void> => {
    (fixture.componentInstance as unknown as { askComplete(): void }).askComplete();
    await settle();
  };

  it('without such a charge, or on an older server, the dialog is the one of before', async () => {
    await open(running({ canResolveOnClose: undefined }));
    await finish();
    expect(q('end-late-charges')).toBeNull();
  });

  it('sends the answers in the body of the ending; the one left out stays overdue', async () => {
    await open(running());
    await finish();
    expect(q('end-late-charges')!.textContent).toContain('2 parcelas atrasadas');
    expect(q('resolve-agreement')).toBeNull();
    await click('end-late-charge');
    await pick('LOSS');
    expect(q('resolve-when')!.textContent).toContain('Vale quando você concluir o aluguel.');
    await click('resolve-submit');
    http.expectNone({ method: 'POST', url: RESOLUTION });
    expect(q('end-late-charge')!.textContent).toContain('Vai virar perda, R$ 700,00');

    const page = fixture.componentInstance as unknown as {
      confirmComplete(e: object): void;
    };
    page.confirmComplete({ date: '2026-12-30', removeOverdueCharges: false, vehicleOutcome: 'AVAILABLE' });
    const req = http.expectOne({ method: 'POST', url: `${BASE}/complete` });
    expect(req.request.body.chargeResolutions).toHaveLength(1);
    expect(req.request.body.chargeResolutions[0]).toEqual({ chargeId: 'c8', outcome: 'LOSS', expectedAmount: 70_000 });
    req.error(new ProgressEvent('error'));
    await settle();
    expect(document.body.textContent).toContain('O aluguel pode ter sido encerrado');
  });

  it('the agreement is offered only here and only to the company that has it', async () => {
    await open(running(), ['CHARGES_FLEX']);
    await finish();
    await click('end-late-charge');
    expect(q('resolve-agreement')).not.toBeNull();
    await click('resolve-agreement');
    await vi.waitFor(async () => {
      await settle();
      expect(document.querySelector('app-renegotiate-sheet')).not.toBeNull();
    });
  });
});
