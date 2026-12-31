import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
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
  PlanChangePreview,
  PlanResponse,
  SubscriptionResponse,
} from '../../../types/billing.types';
import { Billing } from '../billing';
import { PIX_RETURN_LIMIT_MS, PIX_RETURN_POLL_MS, PixAutomaticDesk } from './pix-automatic-desk';

/**
 * O pagamento que o banco ainda confirma, ou que não deu para ler: ninguém é chamado a pagar a mesma
 * fatura de novo, por nenhum caminho da página, no visual novo e no de antes.
 */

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
const SCALE: PlanResponse = {
  ...PLAN,
  id: 'scale',
  code: 'SCALE_MONTHLY_STRIPE',
  name: 'SCALE',
  price: 299.9,
};

const SUBSCRIPTION: SubscriptionResponse = {
  id: 'sub-1',
  planCode: PLAN.code,
  planName: 'PRO',
  status: 'PAST_DUE',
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

const active = (over: Partial<BillingSummary> = {}): BillingSummary => ({
  state: 'ACTIVE',
  canManage: true,
  plan: {
    code: PLAN.code,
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
  payWith: [],
  providerDetailsAvailable: true,
  ...over,
});

const owing = (over: Partial<BillingSummary> = {}): BillingSummary =>
  active({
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
    ...over,
  });

const block = (over: Partial<PixAutomatic> = {}): PixAutomatic => ({
  available: false,
  current: true,
  state: 'ACTIVE',
  maxAmountCents: 45000,
  offerMaxAmountCents: null,
  schedule: null,
  authorizedSchedule: 'monthly',
  paymentInProgress: false,
  unavailableReason: 'OPEN_INVOICE',
  scheduledPlanNotCovered: false,
  nextChargeAboveLimit: false,
  ...over,
});

const CARD_BACK: Partial<PixAutomatic> = {
  current: false,
  state: 'OFF',
  maxAmountCents: null,
  authorizedSchedule: null,
};
/** O servidor novo diz a confirmação; o de antes, só `paymentInProgress` e o estado `UNKNOWN`. */
const CONFIRMING: [string, Partial<PixAutomatic>][] = [
  ['servidor novo', { paymentInProgress: true, paymentConfirmation: 'IN_PROGRESS' }],
  ['servidor de antes', { paymentInProgress: true }],
];
const UNREAD: [string, Partial<PixAutomatic>][] = [
  ['servidor novo', { state: 'UNKNOWN', maxAmountCents: null, paymentConfirmation: 'UNKNOWN' }],
  ['servidor de antes', { state: 'UNKNOWN', maxAmountCents: null }],
];
const HELD = [
  ...CONFIRMING,
  ...UNREAD.map(([n, p]) => [`não lido, ${n}`, p] as (typeof UNREAD)[0]),
];

const squash = (value: string | null | undefined): string =>
  (value ?? '').replace(/\s+/g, ' ').trim();

interface Page {
  sheet: { (): string | null; set(v: string | null): void };
  onPlanCta(plan: PlanResponse): void;
  periodSwitchTarget: { (): PlanResponse | null; set(v: PlanResponse | null): void };
  confirmPeriodSwitch(): void;
  refreshSummary(): void;
}

describe('Assinatura: o pagamento que o banco está confirmando', () => {
  let current: ReturnType<typeof signal<BillingSummary | null>>;
  let subscription: ReturnType<typeof signal<SubscriptionResponse | null>>;
  let query: Record<string, string>;
  let nextLook: ReturnType<typeof signal<boolean>>;
  let stored: Map<string, string>;
  let assign: ReturnType<typeof vi.fn>;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let notices: Record<'success' | 'info' | 'error' | 'warning', ReturnType<typeof vi.fn>>;
  let fixture: ComponentFixture<Billing> | null;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-25T12:00:00Z'));
    fixture = null;
    query = {};
    stored = new Map();
    nextLook = signal(true);
    assign = vi.fn();
    current = signal<BillingSummary | null>(null);
    subscription = signal<SubscriptionResponse | null>(SUBSCRIPTION);
    notices = { success: vi.fn(), info: vi.fn(), error: vi.fn(), warning: vi.fn() };
    api = {
      loadPlans: vi.fn(() => of([PLAN, SCALE])),
      loadSubscription: vi.fn(() => of(subscription())),
      loadSummary: vi.fn(() => of(current())),
      cardUpdateUrl: vi.fn(() => NEVER),
      syncCardAfterUpdate: vi.fn(() => of('UPDATED')),
      pixAutomaticUrl: vi.fn(() => NEVER),
      createInvoicePix: vi.fn(() => NEVER),
      planChangePreview: vi.fn(() => NEVER),
      schedulePlanChange: vi.fn(() => NEVER),
      upgrade: vi.fn(() => NEVER),
      startCheckout: vi.fn(() => NEVER),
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
            plans: signal([PLAN, SCALE]).asReadonly(),
            subscription: subscription.asReadonly(),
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
        {
          provide: ExternalNavigationService,
          useValue: {
            openExternal: vi.fn(),
            openPendingTab: () => ({ blocked: false, navigate: vi.fn(), close: vi.fn() }),
          },
        },
        { provide: NotificationService, useValue: notices },
        {
          provide: SessionService,
          useValue: {
            isPlatformAdmin: () => false,
            getItem: (key: string) => stored.get(key) ?? null,
            setItem: (key: string, value: string) => stored.set(key, value),
            removeItem: (key: string) => stored.delete(key),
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
    const view = TestBed.createComponent(Billing);
    fixture = view;
    const desk = view.debugElement.injector.get(PixAutomaticDesk);
    // A navegação do jsdom não pode ser espiada: a folha recebe um documento só com `assign`.
    (desk as unknown as { document: unknown }).document = { location: { assign } };
    view.detectChanges();
    const el = view.nativeElement as HTMLElement;
    const page = view.componentInstance as unknown as Page;
    const q = (id: string): HTMLButtonElement | null => el.querySelector(`[data-testid="${id}"]`);
    const text = (id: string): string => squash(q(id)?.textContent);
    return {
      el,
      page,
      q,
      text,
      all: () => squash(el.textContent),
      update: () => view.detectChanges(),
      click: (id: string) => {
        q(id)!.click();
        view.detectChanges();
      },
      tick: (ms: number) => {
        vi.advanceTimersByTime(ms);
        view.detectChanges();
      },
      /** A página relê o resumo sozinha (foco da aba, consulta). */
      reread: (next: BillingSummary) => {
        current.set(next);
        page.refreshSummary();
        view.detectChanges();
      },
    };
  };

  const looks = [true, false];

  describe('1. mudar de plano não paga a fatura pela segunda vez', () => {
    it.each(looks.flatMap((look) => HELD.map(([name, pix]) => [look, name, pix] as const)))(
      'visual novo = %s, %s: planos travados, com o motivo, e nenhum checkout',
      (look, _name, pix) => {
        nextLook.set(look);
        const view = render(owing({ pixAutomatic: block(pix) }));
        view.page.sheet.set('plans');
        view.update();
        expect(view.all()).not.toContain('é pago agora');
        expect(view.all()).toMatch(
          /(Espere o resultado|Tente de novo).*mudar de plano|mudar de plano.*(resultado|de novo)/i,
        );
        const cta = view.q('plan-cta-SCALE');
        expect(cta?.disabled).toBe(true);
        view.page.onPlanCta(SCALE);
        view.update();
        expect(api['startCheckout']).not.toHaveBeenCalled();
        expect(view.page.periodSwitchTarget()).toBeNull();
      },
    );

    it('a confirmação chegou com o aviso da troca aberto: confirmar não abre o checkout', () => {
      const view = render(owing({ pixAutomatic: block({ paymentConfirmation: 'NONE' }) }));
      view.page.periodSwitchTarget.set(SCALE);
      view.reread(owing({ pixAutomatic: block(CONFIRMING[0][1]) }));
      expect(view.page.periodSwitchTarget()).toBeNull();
      view.page.confirmPeriodSwitch();
      expect(api['startCheckout']).not.toHaveBeenCalled();
    });

    it('sem confirmação, quem deve continua podendo escolher', () => {
      const view = render(owing({ pixAutomatic: block({ paymentConfirmation: 'NONE' }) }));
      view.page.sheet.set('plans');
      view.update();
      expect(view.all()).toContain('O plano que você escolher é pago agora, com cartão.');
      expect(view.q('plan-cta-SCALE')?.disabled).toBe(false);
    });

    const CODE = 'PLAN_CHANGE_PAYMENT_CONFIRMING';
    const SAID = 'Seu banco ainda está confirmando o Pix da sua fatura.';
    const preview = (over: Partial<PlanChangePreview>): PlanChangePreview => ({
      mode: 'IN_PLACE',
      reasonCode: 'UPGRADE' as PlanChangePreview['reasonCode'],
      message: null,
      currentPlanCode: PLAN.code,
      planCode: SCALE.code,
      planName: 'SCALE',
      amountTodayCents: 0,
      listAmountCents: 29990,
      nextChargeAt: '2027-01-10T12:00:00',
      nextAmountCents: 29990,
      discountAfterChange: null,
      vehicleCount: 12,
      targetVehicleLimit: 90,
      fleetOverLimit: false,
      ...over,
    });
    const refusal = () =>
      throwError(
        () => new HttpErrorResponse({ status: 409, error: { code: CODE, message: SAID } }),
      );

    it('a prévia BLOCKED mostra a frase do servidor', () => {
      subscription.set({ ...SUBSCRIPTION, status: 'ACTIVE' });
      api['planChangePreview'].mockReturnValue(
        of(preview({ mode: 'BLOCKED', reasonCode: CODE, message: SAID })),
      );
      const view = render(active());
      view.page.onPlanCta(SCALE);
      view.update();
      expect(view.text('plan-notice-message')).toBe(SAID);
      expect(view.all()).toContain('Espere o banco confirmar');
    });

    it.each([
      ['no upgrade', 'IN_PLACE', 'upgrade'],
      ['ao agendar', 'SCHEDULED', 'schedulePlanChange'],
    ] as const)('409 %s: a frase do servidor, sem repetir', (_name, mode, call) => {
      subscription.set({ ...SUBSCRIPTION, status: 'ACTIVE' });
      api['planChangePreview'].mockReturnValue(of(preview({ mode })));
      api[call].mockImplementation(refusal);
      const view = render(active());
      view.page.onPlanCta(SCALE);
      view.update();
      view.click('upgrade-confirm');
      expect(view.text('upgrade-error')).toContain(SAID);
      expect(view.q('upgrade-confirm')?.disabled).toBe(true);
    });

    it('409 no checkout: a frase do servidor num aviso', () => {
      api['startCheckout'].mockImplementation(refusal);
      const view = render(owing());
      view.page.periodSwitchTarget.set(SCALE);
      view.page.confirmPeriodSwitch();
      view.update();
      expect(view.text('plan-notice-message')).toBe(SAID);
    });
  });

  describe('2. a volta da troca de cartão', () => {
    it.each(HELD)('devendo, %s: manda esperar, não pagar', (_name, pix) => {
      query = { cartao: 'atualizado' };
      render(owing({ pixAutomatic: block(pix) }));
      const said = String(notices.success.mock.calls[0]?.[0]);
      expect(said).toContain('Cartão atualizado.');
      expect(said).toMatch(/Espere/);
      expect(said).not.toContain('Pague a fatura');
    });

    it('devendo, sem confirmação: pede o pagamento, como sempre', () => {
      query = { cartao: 'atualizado' };
      render(owing({ pixAutomatic: block({ paymentConfirmation: 'NONE' }) }));
      expect(notices.success.mock.calls[0][0]).toContain('Pague a fatura em aberto');
    });
  });

  describe('3. não deu para ler o pagamento', () => {
    it.each(looks.flatMap((look) => UNREAD.map(([name, pix]) => [look, name, pix] as const)))(
      'visual novo = %s, %s: neutro, sem pagar, e com "Tentar de novo"',
      (look, _name, pix) => {
        nextLook.set(look);
        const view = render(owing({ pixAutomatic: block(pix) }));
        expect(view.q('hero-pay')).toBeNull();
        expect(view.q('pix-auto-pay')).toBeNull();
        expect(view.all()).not.toMatch(
          /Pagar agora|Pagar R\$|Primeiro a fatura|está confirmando o|foi recusado|Pagamento recusado/,
        );
        expect(view.text('pix-auto-notice')).toContain('Não conseguimos ler');
        const reads = api['loadSummary'].mock.calls.length;
        view.click('pix-auto-reread');
        expect(api['loadSummary']).toHaveBeenCalledTimes(reads + 1);
      },
    );

    it('em dia: não afirma a próxima cobrança nem a confirmação', () => {
      const view = render(
        active({
          paymentMethod: null,
          pixAutomatic: block({ ...UNREAD[0][1], unavailableReason: null }),
        }),
      );
      expect(view.text('stage-text')).toBe('Seu plano está ativo.');
      expect(view.q('pix-auto-reread')).not.toBeNull();
    });

    it('só a autorização não foi lida: o pagamento foi, e pagar continua possível', () => {
      const view = render(
        owing({
          pixAutomatic: block({
            state: 'UNKNOWN',
            maxAmountCents: null,
            paymentConfirmation: 'NONE',
          }),
        }),
      );
      expect(view.q('hero-pay')).not.toBeNull();
      expect(view.page.sheet()).toBeNull();
    });

    it('devendo sem nada para pagar na página: não cita um botão que não existe', () => {
      const view = render(
        owing({
          actions: ['UPDATE_CARD'],
          payWith: [],
          openInvoice: null,
          pixAutomatic: block({ paymentConfirmation: 'NONE' }),
        }),
      );
      expect(view.q('hero-pay')).toBeNull();
      expect(view.all()).not.toMatch(/Pagar agora|Pague essa fatura/);
    });
  });

  describe('4. o visual de antes', () => {
    beforeEach(() => nextLook.set(false));

    it.each(HELD)('em dia, %s: não marca a renovação como paga', (_name, pix) => {
      const view = render(active({ paymentMethod: null, pixAutomatic: block(pix) }));
      const hero = view.text('billing-hero');
      expect(hero).not.toMatch(/Pago|Renova em|Próxima cobrança em|cobrança automática/);
    });

    it.each(HELD)('devendo, %s: não diz recusado nem "Pague hoje"', (_name, pix) => {
      const view = render(owing({ graceEndsAt: null, pixAutomatic: block(pix) }));
      const hero = view.text('billing-hero');
      expect(hero).not.toMatch(/recusad|Pague/i);
      expect(view.text('billing-chip')).toBe(
        pix.paymentInProgress ? 'Em confirmação' : 'Em aberto',
      );
    });

    it.each(HELD)('pausado, %s: não promete liberar pagando', (_name, pix) => {
      const view = render(owing({ state: 'BLOCKED', pixAutomatic: block(pix) }));
      const hero = view.text('billing-hero');
      expect(hero).not.toMatch(/recusad|Pague|não foi paga/i);
      expect(view.q('hero-pay')).toBeNull();
    });
  });

  describe('5. de volta ao cartão no meio da confirmação', () => {
    it.each(looks)('visual novo = %s: o cartão novo não leva a culpa', (look) => {
      nextLook.set(look);
      const view = render(owing({ pixAutomatic: block({ ...CARD_BACK, ...CONFIRMING[0][1] }) }));
      expect(view.text('row-card')).toContain('4242');
      expect(view.all()).not.toMatch(/recusad/i);
    });
  });

  describe('6. o máximo que não cobre a próxima cobrança', () => {
    const above = (offer: number): BillingSummary =>
      active({
        paymentMethod: null,
        nextChargeAmountCents: 60000,
        pixAutomatic: block({
          available: true,
          unavailableReason: null,
          nextChargeAboveLimit: true,
          offerMaxAmountCents: offer,
          schedule: 'monthly',
        }),
      });

    it('outra autorização teria o mesmo problema: só o cartão', () => {
      const view = render(above(45000));
      expect(view.q('pix-auto-open')).toBeNull();
      expect(view.text('pix-auto-notice')).toMatch(/Troque para cartão\.$/);
      expect(view.text('pix-auto-notice')).not.toContain('Autorize de novo');
    });

    it('outra autorização resolveria: as duas saídas', () => {
      const view = render(above(65000));
      expect(view.q('pix-auto-open')).not.toBeNull();
      expect(view.text('pix-auto-notice')).toContain('Autorize de novo ou troque para cartão.');
    });

    it('quem paga com cartão não recebe uma oferta que falharia na próxima cobrança', () => {
      const sum = above(45000);
      const view = render({
        ...sum,
        pixAutomatic: { ...sum.pixAutomatic!, ...CARD_BACK, nextChargeAboveLimit: false },
      });
      expect(view.q('pix-auto-open')).toBeNull();
    });

    it('voltou do banco com a autorização valendo, mas curta: diz isso, e não "ainda não confirmou"', () => {
      query = { 'pix-automatico': 'autorizado' };
      stored.set('pixAutomaticAsked', '1');
      const view = render(
        active({
          pixAutomatic: {
            ...above(65000).pixAutomatic!,
            ...CARD_BACK,
            nextChargeAboveLimit: false,
          },
        }),
      );
      expect(view.q('pix-auto-waiting')).not.toBeNull();
      current.set(above(45000));
      view.tick(PIX_RETURN_POLL_MS);
      expect(view.text('pix-auto-short')).toContain('não cobre a próxima cobrança');
      expect(view.q('pix-auto-waiting')).toBeNull();
      const reads = api['loadSummary'].mock.calls.length;
      view.tick(PIX_RETURN_LIMIT_MS);
      expect(api['loadSummary']).toHaveBeenCalledTimes(reads);
      expect(view.q('pix-auto-late')).toBeNull();
    });
  });

  describe('7. a folha de pagar já aberta quando a confirmação chega', () => {
    it.each(
      ['pay', 'choose'].flatMap((sheet) => HELD.map(([name, pix]) => [sheet, name, pix] as const)),
    )('folha %s, %s: fecha', (sheet, _name, pix) => {
      const view = render(owing({ pixAutomatic: block({ paymentConfirmation: 'NONE' }) }));
      view.page.sheet.set(sheet);
      view.update();
      view.reread(owing({ pixAutomatic: block(pix) }));
      expect(view.page.sheet()).toBeNull();
      expect(notices.info).toHaveBeenCalledTimes(1);
    });
  });

  describe('8. o endereço da volta, digitado ou reaberto', () => {
    const offer = (over: Partial<PixAutomatic> = {}): BillingSummary =>
      active({
        pixAutomatic: block({
          ...CARD_BACK,
          available: true,
          unavailableReason: null,
          offerMaxAmountCents: 45000,
          schedule: 'monthly',
          ...over,
        }),
      });
    const working = active({
      paymentMethod: null,
      pixAutomatic: block({ unavailableReason: null }),
    });

    it('sem ter pedido autorização: não diz que espera, mas percebe se ela chegar de outra aba', () => {
      query = { 'pix-automatico': 'autorizado' };
      const view = render(offer());
      expect(view.q('pix-auto-waiting')).toBeNull();
      expect(view.q('pix-auto-open')).not.toBeNull();
      current.set(working);
      view.tick(PIX_RETURN_POLL_MS);
      expect(view.q('pix-auto-done')).not.toBeNull();
    });

    it('sem ter pedido e sem chegar nada: some em silêncio', () => {
      query = { 'pix-automatico': 'autorizado' };
      const view = render(offer());
      view.tick(PIX_RETURN_LIMIT_MS);
      expect(view.q('pix-auto-late')).toBeNull();
      const reads = api['loadSummary'].mock.calls.length;
      view.tick(PIX_RETURN_LIMIT_MS);
      expect(api['loadSummary']).toHaveBeenCalledTimes(reads);
    });

    it('já com o Pix valendo há tempos: não comemora de novo', () => {
      query = { 'pix-automatico': 'autorizado' };
      expect(render(working).q('pix-auto-done')).toBeNull();
    });

    it('"cancelado" com o Pix valendo, ou sem ter pedido: não diz que nada mudou', () => {
      query = { 'pix-automatico': 'cancelado' };
      const typed = render(offer());
      expect(typed.q('pix-auto-cancelled')).toBeNull();
      fixture!.destroy();
      stored.set('pixAutomaticAsked', '1');
      expect(render(working).q('pix-auto-cancelled')).toBeNull();
    });

    it('ir ao banco deixa a marca, e a volta a consome', () => {
      api['pixAutomaticUrl'].mockReturnValue(of('https://checkout.stripe.example/s'));
      const view = render(offer());
      view.click('pix-auto-open');
      view.click('pix-auto-authorize');
      expect(stored.has('pixAutomaticAsked')).toBe(true);
      fixture!.destroy();
      query['pix-automatico'] = 'autorizado';
      expect(render(offer()).q('pix-auto-waiting')).not.toBeNull();
      expect(stored.has('pixAutomaticAsked')).toBe(false);
    });
  });
});
