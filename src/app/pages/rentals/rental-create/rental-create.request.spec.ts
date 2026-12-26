import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../services/session.service';
import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import { RentalCreate } from './rental-create';
import { signInOwner } from '../../../services/staff-access.testing';

/**
 * O que vai ao servidor é o mesmo nos dois visuais: o MESMO aluguel, preenchido pelos campos da
 * tela (nada de `patchValue`), com a rede de verdade por baixo. As datas entram pelo formulário: o
 * calendário tem o próprio spec.
 */

const DRIVER = { id: 'drv-1', name: 'Joana Amostra Pires', status: 'ACTIVE', registrationStatus: 'COMPLETE' };
const OTHER = { id: 'drv-2', name: 'Ivan Teste Barbosa', status: 'ACTIVE', registrationStatus: 'COMPLETE' };
const CAR = { id: 'veh-1', plate: 'TST0K20', brand: 'Renault', model: 'Logan', sold: false };
const OTHER_CAR = { id: 'veh-2', plate: 'TST1L21', brand: 'Fiat', model: 'Mobi', sold: false };

const PREVIEW = {
  automaticCharge: true,
  willCreateInGateway: true,
  charges: [
    { kind: 'CAUCAO', index: 0, dueDate: '2026-12-23', amountCents: 100_000, destination: 'ASAAS', instalmentIndex: 1, instalmentCount: 1 },
    { kind: 'RENTAL_PERIOD', index: 0, dueDate: '2026-12-23', amountCents: 60_000, destination: 'ASAAS', instalmentIndex: 1, instalmentCount: 1 },
  ],
  totalCents: 160_000,
  gatewayCount: 2,
  localCount: 0,
  firstDueDate: '2026-12-23',
  blocker: null,
};

const BASE = {
  automaticCharge: true,
  billingFrequency: 'WEEKLY',
  caucaoAmount: 100_000,
  caucaoPaid: false,
  contractSource: 'MANUAL',
  driverId: 'drv-1',
  endDate: '2027-02-03',
  extraKmPrice: 50,
  firstPaymentDate: '2026-12-23',
  franchiseKm: 200,
  initialKm: 45_200,
  lateFineType: 'PERCENT',
  lateFineValue: 200,
  lateInterestPercentPerMonth: 1,
  notes: 'Entrega na garagem',
  periodRate: 60_000,
  pickupDate: '2026-12-23T09:00',
  returnFuelPolicy: 'Tanque cheio',
  startDate: '2026-12-23',
  vehicleId: 'veh-1',
};
const PLAN = {
  defaultSplit: { count: 2, intervalDays: 3, intervalUnit: 'DAYS' },
  discount: { firstPeriods: 1, type: 'AMOUNT', value: 10_000 },
  overrides: [
    {
      target: 'CAUCAO',
      periodIndex: null,
      instalments: [
        { amountCents: 50_000, dueDate: '2026-12-23' },
        { amountCents: 50_000, dueDate: '2027-01-06' },
      ],
    },
  ],
};

interface Sent {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}

const seen: Record<string, Sent[]> = {};

describe.each(LOOKS)('RentalCreate: o pedido ao servidor ($look)', ({ look, next }) => {
  let fixture: ComponentFixture<RentalCreate>;
  let http: HttpTestingController;
  let sent: Sent[];
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T12:00:00-03:00'));
    sessionStorage.clear();
    signInOwner();
    sent = [];
    TestBed.configureTestingModule({
      imports: [RentalCreate],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
        ...lookProviders(next),
      ],
    });
    TestBed.inject(SessionService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  /** Responde tudo o que está em voo; guarda o que não é leitura. */
  function serve(): void {
    for (const req of http.match(() => true)) {
      if (req.cancelled) continue;
      const path = new URL(req.request.url, 'http://x.test').pathname.replace(/^\/v1/, '');
      if (req.request.method !== 'GET') {
        sent.push({ method: req.request.method, url: path, body: structuredClone(req.request.body) });
      }
      answer(req, path);
    }
  }
  function answer(req: TestRequest, path: string): void {
    const page = (content: unknown[]) => req.flush({ content, page: 0, size: 500, total: content.length });
    if (path === '/drivers') return page([DRIVER, OTHER]);
    if (path === '/vehicles') return page([CAR, OTHER_CAR]);
    if (path === '/vehicles/veh-1') return req.flush({ ...CAR, hodometer: 45_200 });
    if (path === '/rentals/readiness') return req.flush({ missing: [] });
    if (path === '/rentals/preflight') return req.flush({ ok: true, issues: [], warnings: [], limits: null });
    if (path === '/rentals/charge-preview') return req.flush(PREVIEW);
    if (path === '/rentals') return req.flush({ id: 'novo', chargeSync: null });
    if (path.includes('contact-readiness')) return req.flush({ complete: true, missing: [], fillPath: '/x' });
    if (path.includes('integrations/asaas')) return req.flush({ connected: true });
    return req.flush({});
  }
  async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      serve();
    }
    fixture.detectChanges();
  }
  function at<T extends HTMLElement>(id: string): T {
    const found = el().querySelector<T>(`[data-testid="${id}"]`);
    if (!found) throw new Error(`sem ${id} (${look})`);
    return found;
  }
  async function click(id: string): Promise<void> {
    at(id).click();
    await settle();
  }
  async function type(id: string, value: string): Promise<void> {
    const input = at<HTMLInputElement>(id);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
    await settle();
  }
  async function choose(group: string, label: string): Promise<void> {
    const radio = [...at(group).querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent?.trim() === label);
    radio!.click();
    await settle();
  }
  async function dates(values: Record<string, string>): Promise<void> {
    (fixture.componentInstance as unknown as { form: { patchValue(v: unknown): void } }).form.patchValue(values);
    await settle();
  }

  it('preflight, prévia e create com os mesmos corpos', async () => {
    fixture = TestBed.createComponent(RentalCreate);
    await settle();
    await click('driver');
    await click('driver-drv-1');
    await click('vehicle');
    await click('vehicle-veh-1');
    await dates({ startDate: '2026-12-23', endDate: '2027-02-03' });
    await type('caucao-value', '1.200,00');
    await click('caucao-desc');
    await type('caucao-discount', '200,00');
    await click('caucao-split');
    await choose('frequency', 'Por mês');
    await choose('frequency', 'Por semana');
    await type('rate', '600,00');
    await click('charges-desc');
    await type('discount-value', '100,00');
    await click('charges-split');
    await choose('fine-type', 'R$');
    await choose('fine-type', '%');
    await type('fine-value', '2');
    await type('interest', '1,00');
    await choose('km-limit', 'Com limite por dia');
    await type('franchise-km', '200');
    await type('extra-km', '0,50');
    await click('fuel');
    await click('fuel-1');
    await click('contract-template');
    const notes = at<HTMLTextAreaElement>('notes');
    notes.value = 'Entrega na garagem';
    notes.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    await click('create-submit');
    await click('confirm-create');

    expect(sent.map((s) => `${s.method} ${s.url}`)).toEqual([
      'POST /rentals/preflight',
      'POST /rentals/charge-preview',
      'POST /rentals',
    ]);
    expect(sent[0].body).toEqual(BASE);
    expect(sent[1].body).toEqual({ ...BASE, chargePlan: PLAN });
    expect(sent[2].body).toEqual({ ...BASE, chargePlan: PLAN });
    seen[look] = sent;
  });

  it('os dois visuais mandaram o mesmo texto', () => {
    if (!next) return;
    expect(JSON.stringify(seen[LOOKS[1].look])).toBe(JSON.stringify(seen[LOOKS[0].look]));
  });
});
