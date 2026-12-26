import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Billing } from './billing';
import { BillingAccessService } from '../../services/billing-access.service';
import { BillingService } from '../../services/billing.service';
import { ExternalNavigationService } from '../../services/external-navigation.service';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { BillingSummary, PlanResponse, SubscriptionResponse } from '../../types/billing.types';
import type { AccessStatus } from '../../types/billing-access.types';
import { HttpErrorResponse } from '@angular/common/http';
import {
  PARTNER_PLAN_MANAGED_MESSAGE,
  discountedPrice,
  isPartnerPlanManaged,
  partnerEndsLine,
  partnerPlanOf,
  partnerStartsLine,
  referralApplies,
  referralDiscountOf,
  referralNote,
  scheduledPartnerOf,
} from './partner-billing';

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
  let startCheckout: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    summarySignal = signal<BillingSummary | null>(summary());
    subscriptionSignal = signal<SubscriptionResponse | null>(subscription());
    plansSignal = signal<PlanResponse[]>(PLANS);
    accessStatus = signal<AccessStatus | null>(null);
    startCheckout = vi.fn(() => NEVER);
    const billing = {
      plans: plansSignal.asReadonly(),
      subscription: subscriptionSignal.asReadonly(),
      loading: signal(false).asReadonly(),
      error: signal<string | null>(null).asReadonly(),
      summary: summarySignal.asReadonly(),
      loadPlans: vi.fn(() => of(plansSignal())),
      loadSubscription: vi.fn(() => of(subscriptionSignal())),
      loadSummary: vi.fn(() => of(summarySignal())),
      startCheckout,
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
        {
          provide: ExternalNavigationService,
          useValue: {
            openExternal: vi.fn(),
            openPendingTab: vi.fn(() => ({ blocked: false, navigate: vi.fn(), close: vi.fn() })),
          },
        },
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
        state: 'PARTNER',
        partner: { planName: 'Starter', vehicleLimit: 15, startsAt: null, endsAt: null },
        actions: [],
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

    it('sem resumo, vale a decisão de acesso (status PARTNER)', () => {
      summarySignal.set(null);
      accessStatus.set({
        status: 'PARTNER',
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
      expect(byTest(el, 'partner-starts')).toBeNull();
    });

    it('removido (7 dias): "Sua parceria termina em dd/mm — escolha um plano" e o checkout liberado', () => {
      subscriptionSignal.set(subscription({ status: 'PARTNER', planCode: 'STARTER_MONTHLY_STRIPE', planName: 'STARTER', currentPeriodEnd: '2026-12-15T13:00:00', externalId: null }));
      const removed = partnerSummary();
      summarySignal.set({
        ...removed,
        partner: { planName: 'Starter', vehicleLimit: 15, startsAt: null, endsAt: '2026-12-15T13:00:00' },
        actions: ['SUBSCRIBE', 'CHANGE_PLAN'],
      });
      const { el } = render();
      expect(squash(byTest(el, 'partner-ends')?.textContent)).toContain('Sua parceria termina em 15/12 — escolha um plano');
      expect(byTest(el, 'partner-contact')).toBeNull();
      expect(byTest(el, 'partner-pick')).not.toBeNull();
      const cta = byTest(el, 'plan-cta-PRO') as HTMLButtonElement;
      expect(squash(cta.textContent)).toBe('Assinar Pro');
      expect(cta.disabled).toBe(false);
    });

    it('409 PARTNER_PLAN_MANAGED vira a frase amiga no card, mesmo sem mensagem do servidor', () => {
      subscriptionSignal.set(subscription({ status: 'PARTNER', planCode: 'STARTER_MONTHLY_STRIPE', planName: 'STARTER', currentPeriodEnd: '2026-12-15T13:00:00', externalId: null }));
      summarySignal.set({
        ...partnerSummary(),
        partner: { planName: 'Starter', vehicleLimit: 15, startsAt: null, endsAt: '2026-12-15T13:00:00' },
        actions: ['SUBSCRIBE', 'CHANGE_PLAN'],
      });
      startCheckout.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { code: 'PARTNER_PLAN_MANAGED' } })),
      );
      const { fixture, el } = render();
      (byTest(el, 'plan-cta-PRO') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(startCheckout).toHaveBeenCalled();
      expect(squash(el.querySelector('article[data-tier="PRO"] .r-err')?.textContent)).toBe(PARTNER_PLAN_MANAGED_MESSAGE);
    });

    it('agendada (ainda no cartão): a página de sempre com "Seu plano parceiro … começa em dd/mm"', () => {
      summarySignal.set(
        summary({}, { partner: { planName: 'Pro', vehicleLimit: 25, startsAt: '2026-12-18T15:00:00', endsAt: null }, actions: ['UPDATE_CARD'] }),
      );
      const { el } = render();
      expect(byTest(el, 'partner-hero')).toBeNull();
      expect(byTest(el, 'billing-v2')).not.toBeNull();
      expect(squash(byTest(el, 'partner-starts')?.textContent)).toContain('Seu plano parceiro Pro começa em 18/12.');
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

  it('plano parceiro: só com state PARTNER no resumo; sem resumo, status PARTNER no acesso', () => {
    const partner = { planName: 'Pro', vehicleLimit: 25, startsAt: null, endsAt: null };
    expect(partnerPlanOf(summary({}, { state: 'PARTNER', partner }), null)).toEqual(partner);
    // Agendada: o resumo traz partner com state ACTIVE, e a página não vira a do parceiro.
    const scheduled = summary({}, { partner: { ...partner, startsAt: '2026-12-18T15:00:00' } });
    expect(partnerPlanOf(scheduled, null)).toBeNull();
    expect(scheduledPartnerOf(scheduled)?.planName).toBe('Pro');
    const access = { status: 'PARTNER', trialEndsAt: null, graceEndsAt: null, plan: null, blocked: false, reason: null, partner } as const;
    expect(partnerPlanOf(null, access)).toEqual(partner);
    expect(partnerPlanOf(null, { ...access, status: 'ACTIVE' })).toBeNull();
    expect(partnerPlanOf(null, null)).toBeNull();
  });

  it('frases de fim e de início', () => {
    expect(partnerEndsLine({ planName: 'Pro', vehicleLimit: 25, endsAt: '2026-12-15T13:00:00' })).toBe(
      'Sua parceria termina em 15/12 — escolha um plano',
    );
    expect(partnerEndsLine({ planName: 'Pro', vehicleLimit: 25, endsAt: null })).toBeNull();
    expect(partnerStartsLine({ planName: 'Pro', vehicleLimit: 25, startsAt: '2026-12-18' })).toBe(
      'Seu plano parceiro Pro começa em 18/12. Até lá, segue o que você já pagou. O plano não renova. Buscas de multas já feitas ainda podem ser cobradas.',
    );
  });

  it('409 PARTNER_PLAN_MANAGED é reconhecido pelo código', () => {
    const managed = new HttpErrorResponse({ status: 409, error: { code: 'PARTNER_PLAN_MANAGED', message: 'x' } });
    expect(isPartnerPlanManaged(managed)).toBe(true);
    expect(isPartnerPlanManaged(new HttpErrorResponse({ status: 409, error: { code: 'OTHER' } }))).toBe(false);
    expect(PARTNER_PLAN_MANAGED_MESSAGE).toContain('fale com a gente');
  });
});
