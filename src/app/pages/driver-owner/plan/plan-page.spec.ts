import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../../environments/environment';
import { LEAVE_TO } from '../../../services/lost-answer';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { DriverPlan } from '../../../types/driver-plan.types';
import type { DriverLookup } from '../../../types/driver-fine.types';
import { DRIVER_FINANCE_TODAY } from '../../driver-finance/driver-finance.source';
import { typeIn } from '../car/own-car.testing';
import { DocumentPreviewService } from '../../../components/document-preview/document-preview.service';
import { CONFIRM_EVERY_MS, CONFIRM_TRIES, PlanDesk } from './plan-desk';
import { PlanPage } from './plan-page';
import { ACTIVE_PLAN, ADDRESS, FAILED_PLAN, driverPlan, lookup, lookupStatus } from './plan.testing';

const PLAN = `${environment.apiUrl}/driver/plan`;
const LOOKUP = `${environment.apiUrl}/driver/fine-lookup`;
const PAY_PAGE = 'https://pay.example.test/session';

describe('plan of the driver', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PlanPage>;
  let leave: ReturnType<typeof vi.fn>;
  let preview: ReturnType<typeof vi.fn>;
  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? '';
  const q = <T extends HTMLElement>(sel: string) => document.body.querySelector<T>(sel);
  const press = (sel: string) => {
    q<HTMLButtonElement>(sel)!.click();
    fixture.detectChanges();
  };

  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearInterval', 'clearTimeout'] }));
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  function open(plan: DriverPlan, query: Record<string, string> = {}, history: DriverLookup[] = []): void {
    leave = vi.fn(() => true);
    preview = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideUiNextOn(),
        { provide: LEAVE_TO, useValue: leave },
        { provide: DocumentPreviewService, useValue: { open: preview } },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => '2026-12-21' },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
        },
      ],
    });
    TestBed.inject(Router).navigate = vi.fn().mockResolvedValue(true) as never;
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PlanPage);
    document.body.append(host());
    fixture.detectChanges();
    http.expectOne(LOOKUP).flush(lookupStatus());
    http.expectOne({ method: 'GET', url: PLAN }).flush(plan);
    fixture.detectChanges();
    http
      .expectOne((r) => r.url === `${LOOKUP}/history`)
      .flush({ content: history, page: 0, size: 50, total: history.length });
    fixture.detectChanges();
  }
  const answer = (url: string, body: object) => {
    http.expectOne({ method: 'POST', url: `${PLAN}/${url}` }).flush(body);
    fixture.detectChanges();
  };

  it('shows the price of the server and lists only what exists', () => {
    open(driverPlan({ priceCents: 2990 }));
    expect(text()).toMatch(/R\$ 29,90/);
    const benefits = q('[data-plan-benefits]')!.textContent!;
    expect(benefits).toContain('1 busca de multas grátis por mês');
    expect(benefits).toContain('Histórico completo');
    expect(text()).toContain('Histórico deste mês e dos 3 anteriores');
    expect(benefits).not.toMatch(/PDF|[Aa]viso/);
    expect(q('[data-lookup-price]')!.textContent).toMatch(/R\$\s5,36 cada/);
    expect(q('[data-plan-cancel]')).toBeNull();
  });

  it('starts the trial with one touch, and leaves the page for nowhere', () => {
    open(driverPlan());
    press('[data-plan-main]');
    answer(
      'trial',
      driverPlan({
        status: 'TRIAL',
        trial: { state: 'RUNNING', days: 7, endsAt: '2026-12-28T15:00:00', cardRequired: false },
      }),
    );
    expect(text()).toContain('Nada será cobrado');
    expect(q('[data-trial-note]')!.textContent).toContain('a busca de multas ainda não entra');
    expect(leave).not.toHaveBeenCalled();
  });

  it('subscribes on the page of Stripe: there is no card field here', () => {
    open(driverPlan({ trial: { state: 'USED', days: 7, endsAt: null, cardRequired: false } }));
    press('[data-plan-main]');
    answer('checkout', { redirectUrl: PAY_PAGE, externalId: 'x' });
    expect(leave).toHaveBeenCalledWith(PAY_PAGE);
    expect(host().querySelector('input')).toBeNull();
  });

  it('asks the address first when the server has none, and sends it along', () => {
    open(driverPlan({ checkoutPending: false, addressMissing: true }));
    press('[data-plan-other]');
    http.expectNone({ method: 'POST', url: `${PLAN}/checkout` });
    typeIn(document.body, 'plan-cep', '01001000');
    http.match((r) => !r.url.startsWith(environment.apiUrl));
    typeIn(document.body, 'plan-street', 'Rua Exemplo');
    typeIn(document.body, 'plan-district', 'Centro');
    typeIn(document.body, 'plan-city', 'São Paulo');
    typeIn(document.body, 'plan-uf', 'SP');
    press('[data-address-send]');
    const req = http.expectOne({ method: 'POST', url: `${PLAN}/checkout` });
    expect(req.request.body.address).toMatchObject({ cep: '01001000', city: 'São Paulo', uf: 'SP' });
    req.flush({ redirectUrl: PAY_PAGE, externalId: 'x' });
    expect(leave).toHaveBeenCalledWith(PAY_PAGE);
  });

  it('a lost answer of the payment is unknown, never "nothing was charged"', () => {
    open(driverPlan({ trial: undefined }));
    press('[data-plan-main]');
    http
      .expectOne({ method: 'POST', url: `${PLAN}/checkout` })
      .error(new ProgressEvent('error'), { status: 0 });
    http.expectOne({ method: 'GET', url: PLAN }).flush(driverPlan({ checkoutPending: true }));
    fixture.detectChanges();
    expect(text()).toContain('não sabemos se o pagamento foi aberto');
    expect(text()).not.toMatch(/nada foi cobrado/i);
    expect(q('[data-plan-main]')!.textContent).toContain('Continuar pagamento');
  });

  it('in the trial with a payment left open, the card and the bar both go on with it', () => {
    open(
      driverPlan({
        status: 'TRIAL',
        checkoutPending: true,
        trial: { state: 'RUNNING', days: 7, endsAt: '2026-12-28T15:00:00', cardRequired: false },
      }),
    );
    expect(q('[data-plan-main]')!.textContent).toContain('Continuar pagamento');
    expect(q('app-sticky-action-bar [data-action]')!.textContent).toContain('Continuar');
    expect(text()).toContain('Se já pagou, não pague de novo');
    expect(text()).toContain('a cobrança é feita na hora');
  });

  it('a refused payment keeps its own button in the bar, even with a payment left open', () => {
    open({ ...FAILED_PLAN, checkoutPending: true });
    expect(q('[data-plan-main]')!.textContent).toContain('Pagar agora');
    expect(q('app-sticky-action-bar [data-action]')!.textContent).toContain('Pagar');
  });

  it('places taken in the last second: the refusal of the server, and the button goes', () => {
    open(driverPlan({ trial: undefined }));
    press('[data-plan-main]');
    http
      .expectOne({ method: 'POST', url: `${PLAN}/checkout` })
      .flush(
        { code: 'PLAN_CAP_REACHED', message: 'As vagas acabaram.' },
        { status: 409, statusText: 'x' },
      );
    http
      .expectOne({ method: 'GET', url: PLAN })
      .flush(driverPlan({ saleState: 'CAP_REACHED', onSale: false, trial: undefined }));
    fixture.detectChanges();
    expect(text()).toContain('As vagas acabaram.');
    expect(q('[data-plan-main]')).toBeNull();
  });

  it('back from the payment: waits for the bank with nothing to press, then says it is active', () => {
    open(driverPlan({ checkoutPending: true }), { pagamento: 'enviado' });
    expect(q('[data-plan-confirming]')!.textContent).toContain('Não precisa pagar de novo');
    expect(q('[data-plan-main]')).toBeNull();
    vi.advanceTimersByTime(CONFIRM_EVERY_MS);
    http.expectOne({ method: 'GET', url: PLAN }).flush(ACTIVE_PLAN);
    fixture.detectChanges();
    expect(q('[data-plan-confirming]')).toBeNull();
    expect(text()).toContain('Pagamento confirmado');
    vi.advanceTimersByTime(CONFIRM_EVERY_MS * 3);
    http.expectNone({ method: 'GET', url: PLAN });
  });

  it('the return address is read once and leaves the URL: it proves nothing', () => {
    open(driverPlan({ checkoutPending: true }), { pagamento: 'enviado' });
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {}, replaceUrl: true }),
    );
  });

  it.each([
    ['the payment was refused', FAILED_PLAN, 'Pagar agora'],
    ['the plan is over and nothing is open', driverPlan({ status: 'ENDED', trial: undefined }), 'Assinar'],
    ['nothing is open', driverPlan({ trial: undefined }), 'Assinar'],
  ])('back from the payment, but %s: stops waiting and gives the button back', (_, plan, label) => {
    open(plan, { pagamento: 'enviado' });
    expect(q('[data-plan-confirming]')).toBeNull();
    expect(q('[data-plan-main]')!.textContent).toContain(label);
    expect(text()).not.toContain('Pagamento confirmado');
    vi.advanceTimersByTime(CONFIRM_EVERY_MS * 3);
    http.expectNone({ method: 'GET', url: PLAN });
  });

  it('who subscribes again after the end keeps waiting while that payment is open', () => {
    open(driverPlan({ status: 'ENDED', trial: undefined, checkoutPending: true }), {
      pagamento: 'enviado',
    });
    expect(q('[data-plan-confirming]')).not.toBeNull();
    expect(q('[data-plan-main]')).toBeNull();
  });

  it('the bank did not confirm in time: says so, with "Conferir" and the way on', () => {
    const open_ = driverPlan({ checkoutPending: true, trial: undefined });
    open(open_, { pagamento: 'enviado' });
    for (let i = 0; i < CONFIRM_TRIES; i++) {
      vi.advanceTimersByTime(CONFIRM_EVERY_MS);
      http.expectOne({ method: 'GET', url: PLAN }).flush(open_);
    }
    fixture.detectChanges();
    expect(q('[data-plan-confirming]')).toBeNull();
    expect(q('[data-plan-late]')!.textContent).toContain('ainda não foi confirmado');
    expect(q('[data-plan-main]')!.textContent).toContain('Continuar pagamento');
    press('[data-plan-check]');
    http.expectOne({ method: 'GET', url: PLAN }).flush(open_);
    fixture.detectChanges();
    expect(q('[data-plan-late]')).not.toBeNull();
    press('[data-plan-check]');
    http.expectOne({ method: 'GET', url: PLAN }).flush(ACTIVE_PLAN);
    fixture.detectChanges();
    expect(q('[data-plan-late]')).toBeNull();
    expect(text()).toContain('Pagamento confirmado');
  });

  it('a lost answer and then a failed read: says both, and shows no old plan to press', () => {
    open(driverPlan({ trial: undefined }));
    press('[data-plan-main]');
    http
      .expectOne({ method: 'POST', url: `${PLAN}/checkout` })
      .error(new ProgressEvent('error'), { status: 0 });
    fixture.detectChanges();
    expect(q<HTMLButtonElement>('[data-plan-main]')!.disabled, 'while it reads').toBe(true);
    http
      .expectOne({ method: 'GET', url: PLAN })
      .error(new ProgressEvent('error'), { status: 0 });
    fixture.detectChanges();
    expect(text()).toContain('não sabemos se o pagamento foi aberto');
    expect(text()).toContain('Não foi possível conferir o seu plano agora.');
    expect(text()).not.toContain('abaixo');
    expect(q('[data-plan-card]')).toBeNull();
    expect(q('[data-plan-main]')).toBeNull();
    expect(q('app-default-page-layout app-sticky-action-bar'), 'the way back stays').not.toBeNull();
    [...document.body.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Tentar'))!
      .click();
    http.expectOne({ method: 'GET', url: PLAN }).flush(driverPlan({ checkoutPending: true }));
    fixture.detectChanges();
    expect(q('[data-plan-main]')!.textContent).toContain('Continuar pagamento');
  });

  it('back from the card page without an answer: reads again before pointing at the card', () => {
    open(ACTIVE_PLAN, { cartao: 'atualizado' });
    http
      .expectOne({ method: 'POST', url: `${PLAN}/card-updated` })
      .error(new ProgressEvent('error'), { status: 0 });
    fixture.detectChanges();
    expect(text()).toContain('Ainda não confirmamos o cartão novo.');
    expect(text()).not.toContain('Confira abaixo');
    http.expectOne({ method: 'GET', url: PLAN }).flush(ACTIVE_PLAN);
    fixture.detectChanges();
    expect(text()).toContain('Confira abaixo qual cartão está no plano.');
  });

  it('the bar of the phone lives inside the page, with the margins of the page', () => {
    open(driverPlan());
    expect(q('app-default-page-layout app-sticky-action-bar')).not.toBeNull();
  });

  it('before subscribing, the payment is information: nothing there looks like it opens', () => {
    open(driverPlan());
    const payment = q('[data-plan-payment]')!;
    expect(payment.textContent).toContain('Cartão de crédito');
    expect(payment.textContent).toContain('Cancele quando quiser');
    expect(payment.querySelector('[appListRow], button, a, app-list-chevron')).toBeNull();
  });

  it('active: the card and the end of the plan are rows that open', () => {
    open(ACTIVE_PLAN);
    expect(q('[data-plan-payment]')!.querySelectorAll('button[appListRow]')).toHaveLength(2);
  });

  it('active: changes the card on the page of Stripe', () => {
    open(ACTIVE_PLAN);
    expect(text()).toContain('Visa final 4242');
    press('[data-plan-card-change]');
    answer('card-update-session', { url: PAY_PAGE });
    expect(leave).toHaveBeenCalledWith(PAY_PAGE);
  });

  it('back from the card page: the plan takes the new card', () => {
    open(ACTIVE_PLAN, { cartao: 'atualizado' });
    answer('card-updated', { outcome: 'UPDATED' });
    http.expectOne({ method: 'GET', url: PLAN }).flush(ACTIVE_PLAN);
    fixture.detectChanges();
    expect(text()).toContain('Cartão atualizado.');
  });

  it('cancels only after confirming, and says until when it is worth', () => {
    open(ACTIVE_PLAN);
    press('[data-plan-cancel]');
    http.expectNone({ method: 'POST', url: `${PLAN}/cancel` });
    expect(text()).toContain('O plano vale até 20/01/2027 e não renova.');
    [...document.body.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Cancelar o plano')!
      .click();
    answer('cancel', { ...ACTIVE_PLAN, cancelAtPeriodEnd: true });
    expect(text()).toContain('Vale até 20/01/2027');
    press('[data-plan-main]');
    answer('reactivate', ACTIVE_PLAN);
    expect(q('[data-plan-chip]')!.textContent).toContain('Ativo');
  });

  it('payment failed: pays the open invoice on the page of Stripe', () => {
    open(FAILED_PLAN);
    expect(text()).toContain('O cartão não tinha limite.');
    press('[data-plan-main]');
    expect(leave).toHaveBeenCalledWith('https://pay.example.test/inv-2');
  });

  it('an address that is not https is not offered as "Pagar agora", and opens nothing', () => {
    open({ ...FAILED_PLAN, openInvoice: { ...FAILED_PLAN.openInvoice!, payUrl: 'http://pay.example.test/inv-2' } });
    expect(q('[data-plan-main]')!.textContent).toContain('Trocar cartão');
    fixture.debugElement.injector.get(PlanDesk).payOpenInvoice();
    expect(leave).not.toHaveBeenCalled();
  });

  it('lists the invoices and every paid lookup with date and amount, never the free ones', () => {
    open(ACTIVE_PLAN, {}, [
      lookup(),
      lookup({ id: 'l-2', date: '2026-12-01', free: true, priceCents: 0 }),
    ]);
    expect(q('[data-plan-invoices]')!.textContent).toMatch(/21\/12\/2026.*Paga.*R\$\s29,90/s);
    const paid = q('[data-plan-lookups]')!.textContent!;
    expect(paid).toMatch(/10\/12\/2026.*R\$\s5,36/s);
    expect(paid).not.toContain('01/12/2026');
  });

  describe('the address of the service invoice', () => {
    const URL = `${PLAN}/address`;
    const NONE = Object.fromEntries(Object.keys(ADDRESS).map((key) => [key, null]));
    const readsAddress = (body: object = ADDRESS) => {
      http.expectOne({ method: 'GET', url: URL }).flush(body);
      fixture.detectChanges();
    };
    const block = () => q('[data-plan-address]')!.textContent!.replace(/\s+/g, ' ');

    it('shows what is saved, and that it is worth from the next note on', () => {
      open(ACTIVE_PLAN);
      readsAddress();
      expect(block()).toContain('Rua Exemplo, 100 · Centro · São Paulo/SP');
      expect(block()).toContain('Editar');
      expect(text()).toContain('Vale a partir da próxima nota fiscal. As já emitidas não mudam.');
    });

    it('changes it from what is saved, and shows what the server saved', () => {
      open(ACTIVE_PLAN);
      readsAddress();
      press('[data-address-edit]');
      expect(q<HTMLInputElement>('#plan-cep')!.value).toBe('01001-000');
      expect(q('[data-address-send]')!.textContent).toContain('Salvar endereço');
      typeIn(document.body, 'plan-number', '200');
      press('[data-address-send]');
      const req = http.expectOne({ method: 'PUT', url: URL });
      expect(req.request.body).toEqual({ ...ADDRESS, number: '200' });
      req.flush({ ...ADDRESS, number: '200' });
      fixture.detectChanges();
      expect(block()).toContain('Rua Exemplo, 200');
      expect(q('[data-address-notice]')!.textContent).toContain('Endereço salvo.');
      http.expectNone({ method: 'POST', url: `${PLAN}/checkout` });
    });

    it('a read that failed never opens an empty form over what is saved', () => {
      open(ACTIVE_PLAN);
      http.expectOne({ method: 'GET', url: URL }).flush(null, { status: 500, statusText: 'x' });
      fixture.detectChanges();
      expect(q('[data-address-edit]')).toBeNull();
      expect(block()).toContain('Não foi possível carregar agora.');
      press('[data-address-retry]');
      readsAddress();
      expect(block()).toContain('Rua Exemplo');
    });

    it('a refusal stays in the sheet, with what he typed', () => {
      open(ACTIVE_PLAN);
      readsAddress();
      press('[data-address-edit]');
      press('[data-address-send]');
      http
        .expectOne({ method: 'PUT', url: URL })
        .flush({ message: 'CEP inválido' }, { status: 400, statusText: 'x' });
      fixture.detectChanges();
      expect(q('#plan-address-form')!.textContent).toContain('CEP inválido');
      expect(q<HTMLInputElement>('#plan-street')!.value).toBe('Rua Exemplo');
    });

    it('a lost answer is unknown: reads again and says where to look', () => {
      open(ACTIVE_PLAN);
      readsAddress();
      press('[data-address-edit]');
      press('[data-address-send]');
      http.expectOne({ method: 'PUT', url: URL }).error(new ProgressEvent('error'), { status: 0 });
      fixture.detectChanges();
      expect(q('[data-address-notice]')!.textContent).toContain('não sabemos se o endereço foi salvo');
      expect(q('[data-address-notice]')!.textContent).not.toContain('Confira');
      readsAddress();
      expect(q('[data-address-notice]')!.textContent).toContain('Confira o que aparece acima.');
    });

    it('given here, the checkout does not ask for it again', () => {
      open(driverPlan({ addressMissing: true, trial: undefined }));
      readsAddress(NONE);
      expect(block()).toContain('Você ainda não informou');
      press('[data-address-edit]');
      for (const [key, value] of Object.entries(ADDRESS)) {
        if (value && key !== 'cep') typeIn(document.body, `plan-${key}`, value);
      }
      typeIn(document.body, 'plan-cep', '01001000');
      press('[data-address-send]');
      http.expectOne({ method: 'PUT', url: URL }).flush(ADDRESS);
      fixture.detectChanges();
      http.expectNone({ method: 'GET', url: URL });
      press('[data-plan-main]');
      http.expectOne({ method: 'POST', url: `${PLAN}/checkout` });
    });
  });

  describe('the service invoice of each payment', () => {
    const [PAID] = ACTIVE_PLAN.invoices;
    const rows = () => [...document.body.querySelectorAll<HTMLElement>('[data-bill]')];
    const menu = (row: HTMLElement) => {
      row.querySelector<HTMLButtonElement>('app-actions-menu button')!.click();
      fixture.detectChanges();
    };
    it('downloads the one that is ready; each one that is not says so, with nothing to press', () => {
      open({
        ...ACTIVE_PLAN,
        invoices: [
          { ...PAID, serviceInvoiceAvailable: true },
          { ...PAID, ref: 'inv-0', serviceInvoiceAvailable: false, hostedUrl: null },
          { ...PAID, ref: 'inv-v', status: 'VOID', serviceInvoiceAvailable: false },
        ],
      });
      const [ready, none, cancelled] = rows();
      expect(ready.textContent).toContain('Nota fiscal pronta');
      expect(none.textContent).toContain('Nota fiscal cancelada ou ainda não emitida');
      expect(none.querySelector('button, a')).toBeNull();
      expect(cancelled.textContent).toContain('Cancelada');
      expect(cancelled.querySelector('[data-bill-note]')).toBeNull();
      menu(cancelled);
      expect(q('[data-bill-open-note]')).toBeNull();
      expect(q('[data-bill-open]')).not.toBeNull();
    });

    it('says which it is when the server does, and nothing for an invoice of zero', () => {
      open({
        ...ACTIVE_PLAN,
        invoices: [
          { ...PAID, serviceInvoiceState: 'NOT_ISSUED' },
          { ...PAID, ref: 'inv-c', serviceInvoiceState: 'CANCELLED' },
          { ...PAID, ref: 'inv-z', amountCents: 0, serviceInvoiceState: 'NOT_ISSUED' },
        ],
      });
      expect(
        rows().map((row) => row.querySelector('[data-bill-note]')?.textContent ?? null),
      ).toEqual(['Nota fiscal ainda não emitida', 'Nota fiscal cancelada', null]);
    });

    it('an open invoice is to be paid; an address that is not https never opens', () => {
      const pdfUrl = 'https://pay.example.test/inv.pdf';
      open({
        ...ACTIVE_PLAN,
        invoices: [
          { ...PAID, status: 'OPEN' },
          { ...PAID, ref: 'inv-p', status: 'OPEN', hostedUrl: null, pdfUrl },
          { ...PAID, ref: 'inv-x', hostedUrl: 'http://pay.example.test/inv-x' },
        ],
      });
      const [toPay, onlyPdf, unsafe] = rows();
      menu(toPay);
      expect(q('[data-bill-open]')!.textContent!.trim()).toBe('Pagar fatura');
      menu(toPay);
      menu(onlyPdf);
      expect([...document.querySelectorAll('[data-bill-open]')].at(-1)!.textContent!.trim()).toBe(
        'Ver fatura',
      );
      expect(unsafe.querySelector('button, a')).toBeNull();
    });

    it('asks the note of that payment, and one cancelled meanwhile loses the button', () => {
      open({ ...ACTIVE_PLAN, invoices: [{ ...PAID, serviceInvoiceAvailable: true }] });
      menu(rows()[0]);
      press('[data-bill-open-note]');
      expect(preview).toHaveBeenCalledTimes(1);
      const asked = preview.mock.calls[0][0];
      expect(asked).toMatchObject({ fileName: 'nota-fiscal-21-12-2026.pdf', title: 'Nota fiscal' });
      asked.source().subscribe({ error: () => undefined });
      http
        .expectOne(`${environment.apiUrl}/billing/invoices/inv-1/service-invoice`)
        .flush({ message: 'Nota fiscal não encontrada.' }, { status: 404, statusText: 'x' });
      fixture.detectChanges();
      expect(rows()[0].textContent).toContain('Nota fiscal cancelada ou ainda não emitida');
    });
  });
});
