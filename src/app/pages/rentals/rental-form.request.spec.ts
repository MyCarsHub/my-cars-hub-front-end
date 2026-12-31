import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ImpersonationService } from '../../services/impersonation.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { RentalFormPage } from './rental-form-page';
import { signInOwner } from '../../services/staff-access.testing';

/**
 * O que a edição (e o cadastro sem `CHARGES_FLEX`) manda ao servidor é o mesmo nos dois visuais: o
 * MESMO aluguel, preenchido pelos campos da tela (nada de `patchValue`), com a rede por baixo.
 */

const DRIVER = { id: 'drv-1', name: 'Joana Amostra Pires', status: 'ACTIVE' };
const OTHER = { id: 'drv-2', name: 'Ivan Teste Barbosa', status: 'ACTIVE' };
const CAR = { id: 'veh-1', plate: 'TST0K20', brand: 'Renault', model: 'Logan' };
const OTHER_CAR = { id: 'veh-2', plate: 'TST1L21', brand: 'Fiat', model: 'Mobi' };

const RENTAL = {
  id: 'r-1',
  vehicleId: 'veh-1',
  driverId: 'drv-1',
  startDate: '2026-12-23',
  endDate: '2027-07-15',
  periodRate: 60_000,
  totalAmount: 1_740_000,
  caucaoAmount: 100_000,
  caucaoPaid: true,
  status: 'RESERVED',
  billingFrequency: 'WEEKLY',
  automaticCharge: true,
  notes: null,
  initialKm: 61_300,
  pickupDate: '2026-12-23T09:00:00',
  firstPaymentDate: '2026-12-30',
  dailyInterestAmount: null,
  lateInterestPercentPerMonth: 1,
  lateFineType: 'PERCENT',
  lateFineValue: 200,
  contractSource: 'AUTO',
  franchiseKm: 200,
  returnFuelPolicy: 'Devolver com 1/4 do tanque',
  extraKmPrice: 50,
  charges: [],
};

/** O corpo do aluguel aberto e salvo sem tocar em nada. */
const UNTOUCHED = {
  vehicleId: 'veh-1',
  driverId: 'drv-1',
  startDate: '2026-12-23',
  endDate: '2027-07-15',
  periodRate: 60_000,
  billingFrequency: 'WEEKLY',
  caucaoAmount: 100_000,
  caucaoPaid: true,
  initialKm: 61_300,
  pickupDate: '2026-12-23T09:00',
  firstPaymentDate: '2026-12-30',
  dailyInterestAmount: 0,
  lateInterestPercentPerMonth: 1,
  lateFineType: 'PERCENT',
  lateFineValue: 200,
  franchiseKm: 200,
  returnFuelPolicy: 'Devolver com 1/4 do tanque',
  extraKmPrice: 50,
};

const PREVIEW = {
  automaticCharge: true,
  willCreateInGateway: true,
  charges: [
    { kind: 'RENTAL_PERIOD', index: 0, dueDate: '2027-01-04', amountCents: 60_000, destination: 'ASAAS', instalmentIndex: 1, instalmentCount: 1 },
  ],
  totalCents: 60_000,
  gatewayCount: 1,
  localCount: 0,
  firstDueDate: '2027-01-04',
  blocker: null,
};

interface Sent {
  readonly call: string;
  readonly body: unknown;
}
const seen: Record<string, Record<string, Sent[]>> = {};

describe.each(LOOKS)('Formulário do aluguel: o pedido ao servidor ($look)', ({ look, next }) => {
  let fixture: ComponentFixture<RentalFormPage>;
  let http: HttpTestingController;
  let sent: Sent[];
  let rental: Record<string, unknown>;
  let preview: Record<string, unknown>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T12:00:00-03:00'));
    // A data digitada do computador, nos dois visuais; o calendário tem o próprio spec.
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: /min-width/.test(media),
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    sessionStorage.clear();
    signInOwner();
    sent = [];
    rental = RENTAL;
    preview = PREVIEW;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  async function open(id: string | null, support = false): Promise<void> {
    TestBed.configureTestingModule({
      imports: [RentalFormPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap(id ? { id } : {})),
            snapshot: { paramMap: convertToParamMap(id ? { id } : {}), queryParamMap: convertToParamMap({}) },
          },
        },
        ...lookProviders(next),
      ],
    });
    if (support) Object.defineProperty(TestBed.inject(ImpersonationService), 'active', { value: () => true });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RentalFormPage);
    await settle();
  }

  /** Responde tudo o que está em voo; guarda o que não é leitura. */
  function serve(): void {
    for (const req of http.match(() => true)) {
      if (req.cancelled) continue;
      const path = new URL(req.request.url, 'http://x.test').pathname.replace(/^\/v1/, '');
      if (req.request.method !== 'GET') {
        sent.push({ call: `${req.request.method} ${path}`, body: JSON.parse(JSON.stringify(req.request.body)) });
      }
      answer(req, path);
    }
  }
  function answer(req: TestRequest, path: string): void {
    const page = (content: unknown[]) => req.flush({ content, page: 0, size: 500, total: content.length });
    if (path === '/drivers') return page([DRIVER, OTHER]);
    if (path === '/vehicles') return page([CAR, OTHER_CAR]);
    if (path === '/rentals/preflight') return req.flush({ ok: true, issues: [], warnings: [], limits: null });
    if (path === '/rentals/charge-preview') return req.flush(preview);
    if (path === '/rentals/r-1') return req.flush(rental);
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
  /** Passa da espera das listas (300 ms) e da conferência (400 ms), que olham o relógio. */
  async function rest(): Promise<void> {
    vi.setSystemTime(Date.now() + 1000);
    await new Promise((resolve) => setTimeout(resolve, 480));
    await settle();
  }

  function at<T extends HTMLElement>(id: string): T {
    const found = el().querySelector<T>(`#${id}`);
    if (!found) throw new Error(`sem ${id} (${look})`);
    return found;
  }
  function fire(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
  }
  async function type(id: string, value: string): Promise<void> {
    fire(at<HTMLInputElement>(id), value);
    await settle();
  }
  async function option(id: string, value: string): Promise<void> {
    const select = at<HTMLSelectElement>(id);
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  }
  async function radio(group: string, label: string): Promise<void> {
    const found = [...at(group).querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent?.trim() === label);
    if (!found) throw new Error(`sem ${label} em ${group}`);
    found.click();
    await settle();
  }
  async function pick(kind: 'driver' | 'vehicle', id: string): Promise<void> {
    if (!next) return option(`rental-${kind}`, id);
    el().querySelector<HTMLElement>(`[data-testid="${kind}"]`)!.click();
    await settle();
    document.querySelector<HTMLElement>(`[data-testid="${kind}-${id}"]`)!.click();
    await settle();
  }
  const frequency = (value: string, label: string) =>
    next ? radio('rental-billing-frequency', label) : option('rental-billing-frequency', value);
  const fine = (value: string, label: string) =>
    next ? radio('rental-late-fine-type', label) : option('rental-late-fine-type', value);
  async function pickup(day: string, time: string): Promise<void> {
    if (!next) return type('rental-pickup-date', `${day}T${time}`);
    await type('rental-pickup-time', time);
    const other = el().querySelector<HTMLInputElement>('#rental-pickup-day');
    if (other) await type('rental-pickup-day', day);
  }
  async function fuel(text: string): Promise<void> {
    if (!next) return type('rental-return-fuel', text);
    await option('rental-return-fuel', text);
  }
  async function toggle(id: string, label: string): Promise<void> {
    const found = next
      ? [...el().querySelectorAll<HTMLElement>('button[role="switch"]')].find((b) => b.textContent?.includes(label))
      : el().querySelector<HTMLElement>(id);
    if (!found) throw new Error(`sem ${label}`);
    found.click();
    await settle();
  }
  async function save(): Promise<void> {
    el().querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle();
  }
  const last = (call: string): unknown => sent.filter((s) => s.call === call).at(-1)?.body;
  const keep = (name: string): void => {
    (seen[look] ??= {})[name] = sent;
  };

  it('abrir e salvar sem mexer: o mesmo aluguel de volta', async () => {
    await open('r-1');
    await rest();
    await save();
    expect(last('POST /rentals/preflight')).toEqual({ ...UNTOUCHED, rentalId: 'r-1', automaticCharge: true, contractSource: 'AUTO' });
    expect(last('PUT /rentals/r-1')).toEqual(UNTOUCHED);
    expect(sent.filter((s) => s.call.startsWith('PUT'))).toHaveLength(1);
    keep('untouched');
  });

  it('reservado: todos os campos mudados', async () => {
    await open('r-1');
    await pick('driver', 'drv-2');
    await pick('vehicle', 'veh-2');
    await type('rental-start', '2027-01-04');
    await type('rental-end', '2027-03-01');
    await pickup('2027-01-04', '10:30');
    await type('rental-caucao', '1.200,00');
    await toggle('#rental-caucao-paid', 'Recebi por fora');
    await frequency('MONTHLY', 'Por mês');
    await type('rental-daily', '2.400,50');
    await type('rental-first-payment', '2027-01-05');
    await fine('FIXED', 'R$');
    await type('rental-late-fine-value', '35,00');
    await type('rental-late-interest', '1,50');
    await type('rental-initial-km', '62100');
    await type('rental-franchise-km', '150');
    await type('rental-extra-km-price', '0,75');
    await fuel('Tanque cheio');
    await type('rental-notes', '  Entrega na garagem ');
    await rest();
    await save();
    const body = {
      vehicleId: 'veh-2',
      driverId: 'drv-2',
      startDate: '2027-01-04',
      endDate: '2027-03-01',
      periodRate: 240_050,
      billingFrequency: 'MONTHLY',
      caucaoAmount: 120_000,
      caucaoPaid: false,
      notes: 'Entrega na garagem',
      initialKm: 62_100,
      pickupDate: '2027-01-04T10:30',
      firstPaymentDate: '2027-01-05',
      dailyInterestAmount: 0,
      lateInterestPercentPerMonth: 1.5,
      lateFineType: 'FIXED',
      lateFineValue: 3500,
      franchiseKm: 150,
      returnFuelPolicy: 'Tanque cheio',
      extraKmPrice: 75,
    };
    expect(last('POST /rentals/preflight')).toEqual({ ...body, rentalId: 'r-1', automaticCharge: true, contractSource: 'AUTO' });
    expect(last('PUT /rentals/r-1')).toEqual(body);
    keep('reserved');
  });

  it('ativo com parcelas emitidas: os travados voltam como vieram', async () => {
    rental = { ...RENTAL, status: 'ACTIVE', pickupDate: '2026-12-24T09:00:00', charges: [{ id: 'c', kind: 'RENTAL_PERIOD', status: 'PENDING' }] };
    await open('r-1');
    await pickup('2026-12-25', '11:00');
    await type('rental-caucao', '');
    await type('rental-late-interest', '');
    await type('rental-late-fine-value', '0');
    await type('rental-notes', 'Vidro trincado');
    await rest();
    await save();
    expect(last('PUT /rentals/r-1')).toEqual({
      ...UNTOUCHED,
      pickupDate: '2026-12-25T11:00',
      caucaoAmount: 0,
      caucaoPaid: false,
      lateInterestPercentPerMonth: 0,
      lateFineValue: 0,
      notes: 'Vidro trincado',
    });
    keep('active');
  });

  it('cadastro sem a chave das cobranças: conferência, prévia e criação', async () => {
    await open(null);
    await pick('driver', 'drv-1');
    await pick('vehicle', 'veh-1');
    await type('rental-start', '2027-01-04');
    await type('rental-end', '2027-01-11');
    await pickup('2027-01-04', '09:00');
    await frequency('WEEKLY', 'Por semana');
    await type('rental-daily', '600,00');
    await type('rental-late-fine-value', '2');
    await type('rental-initial-km', '61300');
    await rest();
    await save();
    [...document.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.trim() === 'Criar aluguel e cobranças')!
      .click();
    await settle();
    const body = {
      vehicleId: 'veh-1',
      driverId: 'drv-1',
      startDate: '2027-01-04',
      endDate: '2027-01-11',
      periodRate: 60_000,
      billingFrequency: 'WEEKLY',
      caucaoAmount: 0,
      caucaoPaid: false,
      automaticCharge: true,
      initialKm: 61_300,
      pickupDate: '2027-01-04T09:00',
      firstPaymentDate: '2027-01-04',
      lateFineType: 'PERCENT',
      lateFineValue: 200,
      franchiseKm: null,
      returnFuelPolicy: null,
      extraKmPrice: null,
      contractSource: 'AUTO',
    };
    expect(last('POST /rentals/preflight')).toEqual(body);
    expect(last('POST /rentals/charge-preview')).toEqual(body);
    expect(last('POST /rentals')).toEqual(body);
    expect(sent.filter((s) => s.call === 'POST /rentals')).toHaveLength(1);
    keep('create');
  });

  // PEND-0156 — a chave pode faltar aqui (sessão de suporte) ou ter mudado: manda o que o servidor cobrou.
  it.each([
    { features: '[]', last: 8_571, total: '685,71', row: 'R$ 85,71, 1 dia de 7' },
    { features: '["LAST_PERIOD_BY_DAYS"]', last: 60_000, total: '1.200,00', row: null },
  ])('a prévia do servidor manda no total e no diálogo ($features)', async ({ features, last: cents, total, row }) => {
    sessionStorage.setItem('features', features);
    preview = {
      ...PREVIEW,
      charges: [
        { ...PREVIEW.charges[0], periodDays: 7 },
        { ...PREVIEW.charges[0], index: 1, dueDate: '2027-01-11', amountCents: cents, periodDays: 1 },
      ],
      totalCents: 60_000 + cents,
      gatewayCount: 2,
    };
    await open(null);
    await pick('driver', 'drv-1');
    await pick('vehicle', 'veh-1');
    await type('rental-start', '2027-01-04');
    await type('rental-end', '2027-01-12');
    await pickup('2027-01-04', '09:00');
    await frequency('WEEKLY', 'Por semana');
    await type('rental-daily', '600,00');
    await type('rental-late-fine-value', '2');
    await type('rental-initial-km', '61300');
    await rest();
    expect(el().textContent).toContain(total);
    await save();
    const summary = document.querySelector('[data-testid="charge-confirm-summary"]')!.textContent!.replace(/\u00a0/g, ' ');
    expect(summary).toContain('R$ 600,00');
    if (row) expect(summary).toContain(row);
    else expect(summary).not.toContain('Última cobrança');
  });

  it('"Ver como empresa": sem a prévia, nem total nem regra são afirmados; ela responde e a tela diz', async () => {
    sessionStorage.setItem('features', '["LAST_PERIOD_BY_DAYS"]'); // a lista é a da empresa do admin
    const old = next ? 'Por semana conta semanas cheias.' : 'Semanal cobra por semana cheia';
    await open(null, true);
    await type('rental-start', '2027-01-04');
    await type('rental-end', '2027-01-12');
    await frequency('WEEKLY', 'Por semana');
    await type('rental-daily', '600,00');
    const text = () => el().textContent!.replace(/\u00a0/g, ' ');
    expect(text()).toContain('--');
    for (const said of ['1.200,00', '685,71', '2 semanas', '2 × semanal', old, 'cobra só os dias usados']) expect(text()).not.toContain(said);
    expect(text()).toContain('O valor da última aparece em Cobranças previstas.');

    // Semanas inteiras: o total é o mesmo nas duas regras, e a ajuda continua sem afirmar.
    await type('rental-end', '2027-01-18');
    expect(text()).toContain('1.200,00');
    expect(text()).not.toContain(old);

    // O backend de hoje não manda os dias: a prévia dele confirma a regra antiga.
    await type('rental-end', '2027-01-12');
    preview = { ...PREVIEW, charges: [PREVIEW.charges[0], { ...PREVIEW.charges[0], index: 1 }], totalCents: 120_000, gatewayCount: 2 };
    await pick('driver', 'drv-1');
    await pick('vehicle', 'veh-1');
    await pickup('2027-01-04', '09:00');
    await type('rental-late-fine-value', '2');
    await type('rental-initial-km', '61300');
    await rest();
    expect(text()).toContain('1.200,00');
    expect(text()).toContain(old);
  });

  it('os dois visuais gravaram o mesmo texto', () => {
    if (!next) return;
    const saved = (name: string): Record<string, string[]> =>
      Object.fromEntries(
        Object.entries(seen[name]).map(([k, list]) => [k, list.filter((s) => !/preflight|preview/.test(s.call)).map((s) => JSON.stringify(s))]),
      );
    expect(Object.keys(saved(LOOKS[1].look))).toHaveLength(4);
    expect(saved(LOOKS[1].look)).toEqual(saved(LOOKS[0].look));
  });
});
