import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Billing } from './billing';
import { BillingAccessService } from '../../services/billing-access.service';
import { BillingService } from '../../services/billing.service';
import { ExternalNavigationService } from '../../services/external-navigation.service';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { BillingSummary, PlanResponse, SubscriptionResponse } from '../../types/billing.types';
import type { AccessStatus } from '../../types/billing-access.types';
import { discountedPrice, partnerPlanOf, referralApplies, referralDiscountOf, referralNote } from './partner-billing';

const row = (over: Partial<PlanResponse>): PlanResponse => ({
  id: 'id-trial',
  code: 'TRIAL_MONTHLY_STRIPE',
  name: 'TRIAL',
  period: 'MONTHLY',
  price: 0,
  vehicleLimit: 3,
  trialDays: 14,
  productExternalId: null,
  gateway: 'stripe',
  purchasable: true,
  ...over,
});

const TRIAL = row({});
const STARTER = row({ id: 'id-st', code: 'STARTER_MONTHLY_STRIPE', name: 'STARTER', price: 79.9, vehicleLimit: 15, trialDays: 0 });
const PRO = row({ id: 'id-pro', code: 'PRO_MONTHLY_STRIPE', name: 'PRO', price: 149.9, vehicleLimit: 25, trialDays: 0 });
const PRO_YEARLY = row({ id: 'id-pro-y', code: 'PRO_YEARLY_STRIPE', name: 'PRO', period: 'YEARLY', price: 1499, vehicleLimit: 25, trialDays: 0 });
const PLANS = [TRIAL, STARTER, PRO, PRO_YEARLY];

const serverTime = (msFromNow: number): string => new Date(Date.now() + msFromNow).toISOString().slice(0, 19);
const IN_40_DAYS = serverTime(40 * 86_400_000);

const subscription = (over: Partial<SubscriptionResponse> = {}): SubscriptionResponse => ({
  id: 'sub-1',
  planCode: 'PRO_MONTHLY_STRIPE',
  planName: 'PRO',
  status: 'ACTIVE',
  billingCycle: 'MONTHLY',
  trialEndsAt: null,
  currentPeriodStart: serverTime(-86_400_000),
  currentPeriodEnd: IN_40_DAYS,
  cancelAtPeriodEnd: false,
  externalId: 'sub_1',
  pendingPlanCode: null,
  scheduledDowngradePlanCode: null,
  scheduledDowngradeAt: null,
  ...over,
});

const summary = (usage: Partial<BillingSummary['usage']> = {}, over: Partial<BillingSummary> = {}): BillingSummary => ({
  state: 'ACTIVE',
  canManage: true,
  plan: { code: 'PRO_MONTHLY_STRIPE', name: 'PRO', period: 'MONTHLY', price: 149.9, vehicleLimit: 25, contactOnly: false },
  usage: { vehicles: 25, vehicleLimit: 25, ...usage },
  trialEndsAt: null,
  currentPeriodEnd: IN_40_DAYS,
  cancelAtPeriodEnd: false,
  pendingPlanCode: null,
  scheduledDowngradePlanCode: null,
  scheduledDowngradeAt: null,
  pastDueSince: null,
  graceEndsAt: null,
  amountDueCents: null,
  openInvoice: null,
  paymentMethod: { brand: 'visa', last4: '4242', expMonth: 8, expYear: 2027 },
  lastFailure: null,
  invoices: [],
  actions: ['UPDATE_CARD', 'CHANGE_PLAN'],
  payWith: ['CARD'],
  providerDetailsAvailable: true,
  ...over,
});


const REFERRAL = { percent: 30, partnerName: 'FKM Veiculos', monthlyOnly: true, firstMonthOnly: true };

describe('Billing: programa de parceiros', () => {
  let summarySignal: ReturnType<typeof signal<BillingSummary | null>>;
  let subscriptionSignal: ReturnType<typeof signal<SubscriptionResponse | null>>;
  let plansSignal: ReturnType<typeof signal<PlanResponse[]>>;
  let accessStatus: ReturnType<typeof signal<AccessStatus | null>>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    summarySignal = signal<BillingSummary | null>(summary());
    subscriptionSignal = signal<SubscriptionResponse | null>(subscription());
    plansSignal = signal<PlanResponse[]>(PLANS);
    accessStatus = signal<AccessStatus | null>(null);
    const billing = {
      plans: plansSignal.asReadonly(),
      subscription: subscriptionSignal.asReadonly(),
      loading: signal(false).asReadonly(),
      error: signal<string | null>(null).asReadonly(),
      summary: summarySignal.asReadonly(),
      loadPlans: vi.fn(() => of(plansSignal())),
      loadSubscription: vi.fn(() => of(subscriptionSignal())),
      loadSummary: vi.fn(() => of(summarySignal())),
      startCheckout: vi.fn(() => NEVER),
      downgrade: vi.fn(() => NEVER),
      clearError: vi.fn(),
      planChangePreview: vi.fn(() => NEVER),
      upgrade: vi.fn(() => NEVER),
      schedulePlanChange: vi.fn(() => NEVER),
      undoPlanChange: vi.fn(() => NEVER),
      cancel: vi.fn(() => NEVER),
      reactivate: vi.fn(() => NEVER),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: BillingService, useValue: billing },
        {
          provide: BillingAccessService,
          useValue: { invalidate: vi.fn(), load: vi.fn(() => of(null)), status: accessStatus.asReadonly() },
        },
        { provide: ExternalNavigationService, useValue: { openExternal: vi.fn(), openPendingTab: vi.fn() } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } },
        {
          provide: SessionService,
          useValue: { isPlatformAdmin: () => false, getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
      ],
    });
  });

  const render = (): { fixture: ComponentFixture<Billing>; el: HTMLElement } => {
    const fixture = TestBed.createComponent(Billing);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const byTest = (el: HTMLElement, id: string): HTMLElement | null => el.querySelector(`[data-testid="${id}"]`);
  const squash = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim();

  const partnerSummary = (): BillingSummary =>
    summary(
      { vehicles: 9, vehicleLimit: 15 },
      {
        plan: { code: 'STARTER_MONTHLY_STRIPE', name: 'STARTER', period: 'MONTHLY', price: 79.9, vehicleLimit: 15, contactOnly: false },
        partner: { planName: 'Starter', vehicleLimit: 15 },
        actions: ['CHANGE_PLAN', 'UPDATE_CARD', 'CANCEL'],
        paymentMethod: null,
      },
    );

  describe('Assinatura do parceiro (canvas 8)', () => {
    it('mostra "Plano parceiro" e "Starter · 15 veículos", grátis, com o uso', () => {
      summarySignal.set(partnerSummary());
      const { el } = render();
      const hero = byTest(el, 'partner-hero');
      expect(hero).not.toBeNull();
      expect(squash(hero?.textContent)).toContain('Plano parceiro');
      expect(squash(byTest(el, 'partner-plan-line')?.textContent)).toBe('Starter · 15 veículos');
      expect(squash(hero?.textContent)).toContain('Grátis, sem cobrança.');
      expect(squash(byTest(el, 'partner-usage')?.textContent)).toBe('9 de 15');
      expect(squash(byTest(el, 'partner-row-billing')?.textContent)).toContain('Sem cobrança');
    });

    it('sem botão de pagar, trocar cartão, mudar de plano ou cancelar', () => {
      summarySignal.set(partnerSummary());
      const { el } = render();
      for (const id of ['hero-pay', 'hero-card', 'hero-plans', 'row-plan', 'row-cycle', 'row-cancel', 'billing-v2']) {
        expect(byTest(el, id), id).toBeNull();
      }
      expect(squash(el.textContent)).not.toContain('Mudar de plano');
    });

    it('a saída é "fale com o MyCarsHub para mudar"', () => {
      summarySignal.set(partnerSummary());
      const { el } = render();
      expect(squash(byTest(el, 'partner-contact')?.textContent)).toBe('Para mudar de plano, fale com o MyCarsHub.');
      expect(byTest(el, 'partner-contact-link')?.tagName).toBe('BUTTON');
    });

    it('também vale quando o plano parceiro vem só na decisão de acesso', () => {
      accessStatus.set({
        status: 'ACTIVE',
        trialEndsAt: null,
        graceEndsAt: null,
        plan: null,
        blocked: false,
        reason: null,
        partner: { planName: 'Pro', vehicleLimit: 25 },
      });
      const { el } = render();
      expect(squash(byTest(el, 'partner-plan-line')?.textContent)).toBe('Pro · 25 veículos');
    });

    it('sem partner, a página de sempre', () => {
      const { el } = render();
      expect(byTest(el, 'partner-hero')).toBeNull();
      expect(byTest(el, 'billing-v2')).not.toBeNull();
    });
  });

  describe('indicação: 30% no 1º mês, só no mensal (canvas 9)', () => {
    const trialing = (): void => {
      const trialEnd = serverTime(9 * 86_400_000);
      subscriptionSignal.set(subscription({ status: 'TRIALING', planCode: 'TRIAL_MONTHLY_STRIPE', planName: 'TRIAL', trialEndsAt: trialEnd }));
      summarySignal.set(
        summary(
          { vehicles: 1, vehicleLimit: 3 },
          {
            state: 'TRIALING',
            plan: { code: 'TRIAL_MONTHLY_STRIPE', name: 'TRIAL', period: 'MONTHLY', price: 0, vehicleLimit: 3, contactOnly: false },
            trialEndsAt: trialEnd,
            actions: ['SUBSCRIBE'],
            paymentMethod: null,
            referralDiscount: REFERRAL,
          },
        ),
      );
    };

    it('o cartão pintado e o preço do 1º mês com o cheio riscado', () => {
      trialing();
      const { el } = render();
      expect(squash(byTest(el, 'referral-card')?.textContent)).toContain('Indicação FKM Veiculos');
      expect(squash(byTest(el, 'referral-card')?.textContent)).toContain('30% de desconto no 1º mês');
      const starter = el.querySelector('article[data-tier="STARTER"]') as HTMLElement;
      expect(squash(starter.querySelector('.r-price b')?.textContent)).toBe('R$55,93');
      expect(squash(starter.querySelector('[data-testid="plan-was-price"]')?.textContent)).toBe('de R$ 79,90');
      expect(squash(starter.querySelector('.r-sub')?.textContent)).toBe('no 1º mês · depois R$ 79,90');
      expect(squash(starter.querySelector('.r-note')?.textContent)).toBe('30% de desconto no 1º mês — indicação FKM Veiculos');
      const pro = el.querySelector('article[data-tier="PRO"]') as HTMLElement;
      expect(squash(pro.querySelector('.r-price b')?.textContent)).toBe('R$104,93');
    });

    it('no anual, nada de desconto nem cartão', () => {
      trialing();
      const { fixture, el } = render();
      (el.querySelector('[data-testid="cycle-yearly"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(byTest(el, 'referral-card')).toBeNull();
      expect(el.querySelector('[data-testid="plan-was-price"]')).toBeNull();
      expect(squash(el.textContent)).not.toContain('indicação FKM Veiculos');
    });

    it('o teste grátis e o Enterprise não ganham desconto', () => {
      trialing();
      const { el } = render();
      for (const tier of ['TRIAL', 'ENTERPRISE']) {
        const card = el.querySelector(`article[data-tier="${tier}"]`) as HTMLElement;
        expect(card.querySelector('[data-testid="plan-was-price"]'), tier).toBeNull();
      }
    });

    it('sem desconto, os preços de sempre', () => {
      trialing();
      summarySignal.update((s) => (s ? { ...s, referralDiscount: null } : s));
      const { el } = render();
      expect(byTest(el, 'referral-card')).toBeNull();
      const starter = el.querySelector('article[data-tier="STARTER"]') as HTMLElement;
      expect(squash(starter.querySelector('.r-price b')?.textContent)).toBe('R$79,90');
    });
  });
});

describe('partner-billing', () => {
  it('desconto arredondado ao centavo', () => {
    expect(discountedPrice(79.9, 30)).toBe(55.93);
    expect(discountedPrice(149.9, 30)).toBe(104.93);
    expect(discountedPrice(299, 30)).toBe(209.3);
  });

  it('só no mensal, em plano pago, fora do sob consulta', () => {
    expect(referralApplies(REFERRAL, 'MONTHLY', 79.9, false)).toBe(true);
    expect(referralApplies(REFERRAL, 'YEARLY', 799, false)).toBe(false);
    expect(referralApplies(REFERRAL, 'MONTHLY', 0, false)).toBe(false);
    expect(referralApplies(REFERRAL, 'MONTHLY', 500, true)).toBe(false);
    expect(referralApplies(null, 'MONTHLY', 79.9, false)).toBe(false);
  });

  it('lê o desconto do resumo ou, sem ele, das linhas de /plans; percentual inválido não conta', () => {
    expect(referralDiscountOf(null, [{ ...STARTER, referralDiscount: REFERRAL }])).toEqual(REFERRAL);
    expect(referralDiscountOf(summary({}, { referralDiscount: { ...REFERRAL, percent: 0 } }), [])).toBeNull();
    expect(referralNote(REFERRAL)).toBe('30% de desconto no 1º mês — indicação FKM Veiculos');
  });

  it('plano parceiro: resumo primeiro, depois a decisão de acesso', () => {
    expect(partnerPlanOf(summary({}, { partner: { planName: 'Pro', vehicleLimit: 25 } }), null)).toEqual({
      planName: 'Pro',
      vehicleLimit: 25,
    });
    expect(partnerPlanOf(null, null)).toBeNull();
  });
});
