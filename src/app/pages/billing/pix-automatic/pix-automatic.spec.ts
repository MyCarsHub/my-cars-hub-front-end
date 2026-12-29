import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BillingAccessService } from '../../../services/billing-access.service';
import { BillingService } from '../../../services/billing.service';
import { ExternalNavigationService } from '../../../services/external-navigation.service';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import { UiNext } from '../../../services/ui-next.service';
import type {
  BillingSummary,
  PixAutomatic,
  PlanResponse,
  SubscriptionResponse,
} from '../../../types/billing.types';
import { Billing } from '../billing';
import { PIX_RETURN_LIMIT_MS, PIX_RETURN_POLL_MS, PixAutomaticDesk } from './pix-automatic-desk';

const PLAN: PlanResponse = {
  id: 'pro',
  code: 'PRO_MONTHLY_STRIPE',
  name: 'PRO',
  period: 'MONTHLY',
  price: 149.9,
  vehicleLimit: 25,
  trialDays: 0,
  productExternalId: null,
  gateway: 'stripe',
  purchasable: true,
};

const SUBSCRIPTION: SubscriptionResponse = {
  id: 'sub-1',
  planCode: 'PRO_MONTHLY_STRIPE',
  planName: 'PRO',
  status: 'ACTIVE',
  billingCycle: 'MONTHLY',
  trialEndsAt: null,
  currentPeriodStart: '2026-12-10T12:00:00',
  currentPeriodEnd: '2027-01-10T12:00:00',
  cancelAtPeriodEnd: false,
  externalId: 'sub_1',
  pendingPlanCode: null,
  scheduledDowngradePlanCode: null,
  scheduledDowngradeAt: null,
};

const summary = (over: Partial<BillingSummary> = {}): BillingSummary => ({
  state: 'ACTIVE',
  canManage: true,
  plan: {
    code: 'PRO_MONTHLY_STRIPE',
    name: 'PRO',
    period: 'MONTHLY',
    price: 149.9,
    vehicleLimit: 25,
    contactOnly: false,
  },
  usage: { vehicles: 12, vehicleLimit: 25 },
  trialEndsAt: null,
  currentPeriodEnd: '2027-01-10T12:00:00',
  cancelAtPeriodEnd: false,
  pendingPlanCode: null,
  scheduledDowngradePlanCode: null,
  scheduledDowngradeAt: null,
  nextChargeAmountCents: 14990,
  pastDueSince: null,
  graceEndsAt: null,
  amountDueCents: null,
  openInvoice: null,
  paymentMethod: { brand: 'visa', last4: '4242', expMonth: 8, expYear: 2029 },
  lastFailure: null,
  invoices: [],
  actions: ['UPDATE_CARD', 'CHANGE_PLAN', 'CANCEL'],
  payWith: ['CARD'],
  providerDetailsAvailable: true,
  ...over,
});

const offered = (over: Partial<PixAutomatic> = {}): PixAutomatic => ({
  available: true,
  current: false,
  state: 'OFF',
  maxAmountCents: null,
  offerMaxAmountCents: 45000,
  schedule: 'monthly',
  paymentInProgress: false,
  nextChargeAboveLimit: false,
  ...over,
});

/** Quem paga com Pix: o servidor manda o cartão nulo. */
const paying = (
  pix: Partial<PixAutomatic> = {},
  over: Partial<BillingSummary> = {},
): BillingSummary =>
  summary({
    paymentMethod: null,
    pixAutomatic: offered({ current: true, state: 'ACTIVE', maxAmountCents: 40000, ...pix }),
    ...over,
  });

const OWING: Partial<BillingSummary> = {
  state: 'PAST_DUE',
  nextChargeAmountCents: null,
  amountDueCents: 14990,
  pastDueSince: '2026-12-22T12:00:00',
  graceEndsAt: '2026-12-29T12:00:00',
  lastFailure: {
    at: '2026-12-22T12:00:00',
    code: 'x',
    message: 'Saldo insuficiente',
  } as BillingSummary['lastFailure'],
  openInvoice: {
    payUrl: 'https://stripe.example/pay',
    createdAt: '2026-12-22T12:00:00',
    amountCents: 14990,
  } as BillingSummary['openInvoice'],
  actions: ['PAY_NOW', 'UPDATE_CARD'],
  payWith: ['CARD', 'PIX'],
};

const squash = (value: string | null | undefined): string =>
  (value ?? '').replace(/\s+/g, ' ').trim();

const refused = (status: number, code?: string): HttpErrorResponse =>
  new HttpErrorResponse({ status, error: code ? { code, message: 'x' } : { message: 'x' } });

describe('Assinatura: Pix Automático', () => {
  let current: ReturnType<typeof signal<BillingSummary | null>>;
  let query: Record<string, string>;
  let nextLook: ReturnType<typeof signal<boolean>>;
  let assign: ReturnType<typeof vi.fn>;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let notices: Record<'success' | 'info' | 'error' | 'warning', ReturnType<typeof vi.fn>>;
  let fixture: ComponentFixture<Billing> | null;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-25T12:00:00Z'));
    fixture = null;
    query = {};
    nextLook = signal(true);
    assign = vi.fn();
    current = signal<BillingSummary | null>(null);
    notices = { success: vi.fn(), info: vi.fn(), error: vi.fn(), warning: vi.fn() };
    api = {
      loadPlans: vi.fn(() => of([PLAN])),
      loadSubscription: vi.fn(() => of(SUBSCRIPTION)),
      loadSummary: vi.fn(() => of(current())),
      cardUpdateUrl: vi.fn(() => NEVER),
      syncCardAfterUpdate: vi.fn(() => of('UPDATED')),
      pixAutomaticUrl: vi.fn(() => NEVER),
      createInvoicePix: vi.fn(() => NEVER),
      clearError: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: UiNext, useFactory: () => ({ on: nextLook }) },
        {
          provide: BillingService,
          useValue: {
            plans: signal([PLAN]).asReadonly(),
            subscription: signal(SUBSCRIPTION).asReadonly(),
            loading: signal(false).asReadonly(),
            error: signal(null).asReadonly(),
            summary: current.asReadonly(),
            ...api,
          },
        },
        {
          provide: BillingAccessService,
          useValue: { invalidate: vi.fn(), load: vi.fn(() => of(null)), status: () => null },
        },
        { provide: ExternalNavigationService, useValue: { openExternal: vi.fn() } },
        { provide: NotificationService, useValue: notices },
        {
          provide: SessionService,
          useValue: {
            isPlatformAdmin: () => false,
            getItem: () => null,
            setItem: vi.fn(),
            removeItem: vi.fn(),
          },
        },
        {
          provide: ActivatedRoute,
          useFactory: () => ({ snapshot: { queryParamMap: convertToParamMap(query) } }),
        },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const render = (sum: BillingSummary) => {
    current.set(sum);
    const page = TestBed.createComponent(Billing);
    fixture = page;
    const desk = page.debugElement.injector.get(PixAutomaticDesk);
    // A navegação do jsdom não pode ser espiada: a folha recebe um documento só com `assign`.
    (desk as unknown as { document: unknown }).document = { location: { assign } };
    page.detectChanges();
    const el = page.nativeElement as HTMLElement;
    const q = (id: string): HTMLElement | null => el.querySelector(`[data-testid="${id}"]`);
    const text = (id: string): string => squash(q(id)?.textContent);
    const click = (id: string): void => {
      q(id)!.click();
      page.detectChanges();
    };
    const tick = (ms: number): void => {
      vi.advanceTimersByTime(ms);
      page.detectChanges();
    };
    return { page, el, q, text, click, tick };
  };

  describe('sem o campo no resumo', () => {
    it.each([true, false])('visual novo = %s: a página não menciona o Pix Automático', (look) => {
      nextLook.set(look);
      const { el, text } = render(summary());
      expect(el.querySelector('[data-testid^="pix-auto"]')).toBeNull();
      expect(el.textContent).not.toContain('Pix Automático');
      expect(text('row-card')).toContain('Trocar');
      expect(text('row-card')).not.toContain('Trocar para cartão');
    });

    it('devendo, o texto do cartão recusado continua o mesmo', () => {
      const { text } = render(summary(OWING));
      expect(text('stage-title')).toBe('O cartão foi recusado.');
      expect(text('billing-failure')).toBe(
        'Visa final 4242 recusado em 22/12: saldo insuficiente.',
      );
    });

    it('voltar do banco só limpa o endereço e não fica consultando', () => {
      query = { 'pix-automatico': 'autorizado' };
      const { el, tick } = render(summary());
      const reads = api['loadSummary'].mock.calls.length;
      tick(PIX_RETURN_LIMIT_MS);
      expect(api['loadSummary']).toHaveBeenCalledTimes(reads);
      expect(el.querySelector('[data-testid^="pix-auto"]')).toBeNull();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledTimes(1);
    });
  });

  describe('a oferta e a folha', () => {
    it.each([true, false])('visual novo = %s: oferece ao lado do cartão', (look) => {
      nextLook.set(look);
      const { text } = render(summary({ pixAutomatic: offered() }));
      expect(text('pix-auto-open')).toContain('Pagar com Pix Automático');
      expect(text('pix-auto-open')).toContain('Depois a mensalidade sai sozinha, sem cartão.');
    });

    it('quem não é o dono, o suporte e a opção indisponível não veem a ação', () => {
      const noManage = render(summary({ canManage: false, pixAutomatic: offered() }));
      expect(noManage.q('pix-auto-open')).toBeNull();
      noManage.page.destroy();
      const off = render(summary({ pixAutomatic: offered({ available: false }) }));
      expect(off.q('pix-auto-open')).toBeNull();
    });

    it('mostra o teto, que nada é cobrado agora, o aviso do banco e o prazo', () => {
      const { text, click, q } = render(summary({ pixAutomatic: offered() }));
      click('pix-auto-open');
      expect(text('pix-auto-max')).toBe('R$ 450,00');
      const sheet = text('pix-auto-sheet');
      expect(sheet).toContain('É só o teto: cobramos o valor da sua fatura.');
      expect(sheet).toContain('Nada é cobrado agora');
      expect(sheet).toContain('Seu banco avisa antes');
      expect(sheet).toContain('O débito sai uns 3 dias depois da fatura');
      expect(q('pix-auto-open-invoice')).toBeNull();
    });

    it('sem o máximo no resumo, explica o teto sem inventar número; no anual, fala anuidade', () => {
      const { text, click } = render(
        summary({ pixAutomatic: offered({ offerMaxAmountCents: null, schedule: 'yearly' }) }),
      );
      expect(text('pix-auto-open')).toContain('a anuidade sai sozinha');
      click('pix-auto-open');
      expect(text('pix-auto-max')).toContain('É só o teto');
      expect(text('pix-auto-sheet')).not.toContain('R$');
    });

    it('"Autorizar no banco" vai para a página da Stripe uma vez só', () => {
      const answer = new Subject<string>();
      api['pixAutomaticUrl'].mockReturnValue(answer);
      const { click } = render(summary({ pixAutomatic: offered() }));
      click('pix-auto-open');
      click('pix-auto-authorize');
      click('pix-auto-authorize');
      expect(api['pixAutomaticUrl']).toHaveBeenCalledTimes(1);
      expect(api['pixAutomaticUrl']).toHaveBeenCalledWith();
      answer.next('https://checkout.stripe.example/s');
      expect(assign).toHaveBeenCalledExactlyOnceWith('https://checkout.stripe.example/s');
    });

    it.each([
      [400, undefined, 'Não encontramos a assinatura', false],
      [403, undefined, 'Só o dono da empresa', false],
      [404, undefined, 'não está disponível agora', false],
      [409, 'PIX_AUTOMATIC_NOT_AVAILABLE', 'não está disponível para esta assinatura', false],
      [409, 'CANCELLATION_SCHEDULED', 'Reative a assinatura', false],
      [409, 'PLAN_CHANGE_SCHEDULED', 'Há uma mudança de plano marcada', false],
      [409, 'OUTRO', 'não está disponível para esta assinatura', false],
      [429, undefined, 'Espere alguns minutos', true],
      [503, undefined, 'A Stripe não abriu a autorização agora', true],
      [500, undefined, 'Não conseguimos abrir a autorização', true],
      [0, undefined, 'Não conseguimos abrir a autorização', true],
    ])('erro %s %s: diz o que fazer', (status, code, said, retry) => {
      api['pixAutomaticUrl'].mockReturnValue(throwError(() => refused(status, code)));
      const { click, text, q } = render(summary({ pixAutomatic: offered() }));
      click('pix-auto-open');
      click('pix-auto-authorize');
      expect(text('pix-auto-error')).toContain(said);
      expect(q('pix-auto-authorize') !== null).toBe(retry);
      expect(q('pix-auto-close') !== null).toBe(!retry);
      expect(assign).not.toHaveBeenCalled();
    });

    it('depois de uma recusa, fechar relê o resumo', () => {
      api['pixAutomaticUrl'].mockReturnValue(throwError(() => refused(404)));
      const { click } = render(summary({ pixAutomatic: offered() }));
      click('pix-auto-open');
      click('pix-auto-authorize');
      const reads = api['loadSummary'].mock.calls.length;
      click('pix-auto-close');
      expect(api['loadSummary']).toHaveBeenCalledTimes(reads + 1);
    });

    it('com fatura em aberto, a folha diz que ela não é paga aqui e leva ao "Pagar agora"', () => {
      const { click, text, q } = render(summary({ ...OWING, pixAutomatic: offered() }));
      click('pix-auto-open');
      expect(text('pix-auto-open-invoice')).toContain(
        'A fatura em aberto, de R$ 149,90, não é paga por esta autorização.',
      );
      click('pix-auto-pay-open');
      expect(q('pix-auto-sheet')).toBeNull();
      expect((fixture!.componentInstance as unknown as { sheet(): string }).sheet()).toBe('choose');
    });
  });

  describe('quem já paga com Pix Automático', () => {
    it.each([true, false])('visual novo = %s: método e máximo, sem cartão vazio', (look) => {
      nextLook.set(look);
      const { text, q, click } = render(paying());
      expect(text('row-card')).toContain('Pix Automático');
      expect(text('row-card')).toContain('Até R$ 400,00 por cobrança.');
      expect(text('row-card')).toContain('Trocar para cartão');
      expect(text('row-card')).not.toContain('Nenhum');
      expect(q('pix-auto-open')).toBeNull();
      expect(q('pix-auto-notice')).toBeNull();
      click('row-card');
      expect(api['cardUpdateUrl']).toHaveBeenCalledTimes(1);
    });

    it('o topo diz por onde sai a próxima cobrança', () => {
      expect(render(paying()).text('stage-text')).toBe(
        'Próxima cobrança em 10/01, no Pix Automático.',
      );
    });

    it.each([
      ['REVOKED', { state: 'REVOKED' }, 'cancelado no seu banco'],
      ['REAUTHORIZE', { state: 'REAUTHORIZE' }, 'mudou entre mensal e anual'],
      ['acima do limite', { nextChargeAboveLimit: true }, 'de R$ 149,90, passa do máximo'],
    ] as [string, Partial<PixAutomatic>, string][])(
      '%s: uma mensagem, autorizar de novo ou cartão',
      (_name, pix, said) => {
        const { text, click } = render(paying(pix));
        expect(text('pix-auto-notice')).toContain(said);
        expect(text('pix-auto-notice')).toContain('Autorize de novo ou troque para cartão.');
        expect(text('stage-text')).not.toContain('no Pix Automático');
        click('pix-auto-open');
        expect(text('pix-auto-max')).toBe('R$ 450,00');
      },
    );

    it('cancelado no banco e sem poder autorizar: sobra o cartão', () => {
      const { text, q } = render(paying({ state: 'REVOKED', available: false }));
      expect(text('pix-auto-notice')).toMatch(/Troque para cartão\.$/);
      expect(q('pix-auto-open')).toBeNull();
    });

    it('UNKNOWN: não afirma nada sobre a autorização', () => {
      const { text, q } = render(paying({ state: 'UNKNOWN', maxAmountCents: null }));
      expect(text('pix-method')).toContain('Não conseguimos ler a autorização agora.');
      expect(q('pix-auto-notice')).toBeNull();
      expect(q('pix-auto-open')).toBeNull();
      expect(text('stage-text')).not.toContain('Pix');
    });

    it('renovação em confirmação: calma, sem atraso e sem data da próxima cobrança', () => {
      const { text } = render(paying({ paymentInProgress: true }));
      expect(text('stage-text')).toBe('Seu banco está confirmando a renovação.');
      expect(text('pix-auto-notice')).toContain('Leva de 3 a 7 dias e não é atraso.');
    });

    it('devendo com Pix em uso: não culpa um cartão e aponta o "Pagar agora"', () => {
      const { text, el } = render(paying({}, OWING));
      expect(text('stage-title')).toBe('A fatura não foi paga.');
      expect(text('hero-card')).toBe('Trocar para cartão');
      expect(text('pix-auto-notice')).toBe(
        'Cobrança não paga em 22/12: saldo insuficiente. A fatura em aberto não sai pelo Pix Automático. Pague em “Pagar agora”.',
      );
      expect(el.textContent).not.toContain('Cartão recusado');
    });

    it('devendo com pagamento em confirmação: pede para esperar antes de pagar de novo', () => {
      const { text } = render(paying({ paymentInProgress: true }, OWING));
      expect(text('stage-title')).toBe('Pagamento em confirmação.');
      expect(text('pix-auto-notice')).toContain('Espere o resultado antes de pagar de novo.');
    });
  });

  describe('a volta do banco', () => {
    beforeEach(() => (query = { 'pix-automatico': 'autorizado' }));

    it('espera o servidor, e só então comemora', () => {
      const { q, tick } = render(summary({ pixAutomatic: offered() }));
      expect(q('pix-auto-waiting')).not.toBeNull();
      expect(q('pix-auto-open')).toBeNull();
      expect(q('pix-auto-done')).toBeNull();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledExactlyOnceWith([], {
        queryParams: { 'pix-automatico': null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      current.set(paying());
      tick(PIX_RETURN_POLL_MS);
      expect(q('pix-auto-waiting')).toBeNull();
      expect(q('pix-auto-done')).not.toBeNull();
      const reads = api['loadSummary'].mock.calls.length;
      tick(PIX_RETURN_POLL_MS * 5);
      expect(api['loadSummary']).toHaveBeenCalledTimes(reads);
    });

    it.each([
      ['autorização antiga cancelada', { state: 'REVOKED' }],
      ['sem leitura do Stripe', { state: 'UNKNOWN' }],
      ['ainda no limite antigo', { nextChargeAboveLimit: true }],
    ] as [string, Partial<PixAutomatic>][])('%s: current=true não basta', (_name, pix) => {
      const { q } = render(paying(pix));
      expect(q('pix-auto-done')).toBeNull();
      expect(q('pix-auto-waiting')).not.toBeNull();
    });

    it('demorou: diz a verdade, para de consultar e deixa verificar de novo', () => {
      const { q, text, tick, click } = render(summary({ pixAutomatic: offered() }));
      tick(PIX_RETURN_LIMIT_MS);
      expect(text('pix-auto-late')).toContain('Seu banco ainda não confirmou.');
      const reads = api['loadSummary'].mock.calls.length;
      tick(PIX_RETURN_LIMIT_MS);
      expect(api['loadSummary']).toHaveBeenCalledTimes(reads);
      current.set(paying());
      click('pix-auto-check');
      expect(q('pix-auto-done')).not.toBeNull();
    });

    it('sair da página para a consulta', () => {
      const { page, tick } = render(summary({ pixAutomatic: offered() }));
      tick(PIX_RETURN_POLL_MS);
      const reads = api['loadSummary'].mock.calls.length;
      page.destroy();
      vi.advanceTimersByTime(PIX_RETURN_LIMIT_MS);
      expect(api['loadSummary']).toHaveBeenCalledTimes(reads);
    });

    it('cancelado: nada mudou, e não consulta', () => {
      query = { 'pix-automatico': 'cancelado' };
      const { text, q, tick } = render(summary({ pixAutomatic: offered() }));
      expect(text('pix-auto-cancelled')).toContain('Nada mudou e nada foi cobrado.');
      expect(q('pix-auto-open')).not.toBeNull();
      const reads = api['loadSummary'].mock.calls.length;
      tick(PIX_RETURN_LIMIT_MS);
      expect(api['loadSummary']).toHaveBeenCalledTimes(reads);
    });
  });

  describe('a volta de "Trocar para cartão"', () => {
    beforeEach(() => (query = { cartao: 'atualizado' }));

    it.each(['ALREADY_IN_SYNC', 'NO_CUSTOMER_DEFAULT'])(
      '%s com Pix em uso: nenhum cartão novo, o Pix continua',
      (outcome) => {
        api['syncCardAfterUpdate'].mockReturnValue(of(outcome));
        render(paying());
        expect(notices.info).toHaveBeenCalledExactlyOnceWith(
          'Nenhum cartão novo foi salvo. O Pix Automático continua.',
        );
        expect(notices.success).not.toHaveBeenCalled();
      },
    );

    it('UPDATED com Pix em uso: o cartão vale e o Pix foi encerrado', () => {
      render(paying());
      expect(notices.success).toHaveBeenCalledExactlyOnceWith(
        'Cartão atualizado. As próximas cobranças usam o cartão novo. O Pix Automático foi encerrado.',
      );
    });

    it('sem Pix, a mensagem é a de sempre em qualquer resposta', () => {
      api['syncCardAfterUpdate'].mockReturnValue(of('ALREADY_IN_SYNC'));
      render(summary());
      expect(notices.success).toHaveBeenCalledExactlyOnceWith(
        'Cartão atualizado. As próximas cobranças usam o cartão novo.',
      );
    });
  });

  describe('o texto do checkout do plano', () => {
    const trial = (pixAutomatic?: PixAutomatic): BillingSummary =>
      summary({ state: 'TRIALING', trialEndsAt: '2027-01-02T12:00:00', pixAutomatic });

    it.each([true, false])('visual novo = %s: "cartão ou Pix" só com a opção ligada', (look) => {
      nextLook.set(look);
      const on = render(trial(offered({ available: false })));
      expect(squash(on.el.textContent)).toContain(
        'Pague com cartão ou Pix. Cancele quando quiser.',
      );
      on.page.destroy();
      const off = render(trial());
      expect(squash(off.el.textContent)).toContain('Pague com cartão. Cancele quando quiser.');
    });
  });
});
