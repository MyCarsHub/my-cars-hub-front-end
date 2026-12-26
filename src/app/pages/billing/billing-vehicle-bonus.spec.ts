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
import { vehicleUsageBar } from '../../utils/vehicle-bonus';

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
const PRO = row({ id: 'id-pro', code: 'PRO_MONTHLY_STRIPE', name: 'PRO', price: 149.9, vehicleLimit: 25, trialDays: 0 });
const PLANS = [TRIAL, PRO];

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

describe('Billing: veículos bônus', () => {
  let summarySignal: ReturnType<typeof signal<BillingSummary | null>>;
  let subscriptionSignal: ReturnType<typeof signal<SubscriptionResponse | null>>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    summarySignal = signal<BillingSummary | null>(summary());
    subscriptionSignal = signal<SubscriptionResponse | null>(subscription());
    const billing = {
      plans: signal<PlanResponse[]>(PLANS).asReadonly(),
      subscription: subscriptionSignal.asReadonly(),
      loading: signal(false).asReadonly(),
      error: signal<string | null>(null).asReadonly(),
      summary: summarySignal.asReadonly(),
      loadPlans: vi.fn(() => of(PLANS)),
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
        { provide: BillingAccessService, useValue: { invalidate: vi.fn(), load: vi.fn(() => of(null)), status: () => null } },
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

  const byTest = (el: HTMLElement, id: string): HTMLElement | null =>
    document.querySelector(`[data-testid="${id}"]`) ?? el.querySelector(`[data-testid="${id}"]`);

  const squash = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim();

  /** A largura (%) de cada segmento da barra, na ordem. */
  const widths = (bar: HTMLElement | null): number[] =>
    Array.from(bar?.querySelectorAll('i') ?? []).map((i) => Math.round(parseFloat((i as HTMLElement).style.width)));

  /** Rótulo da parada "Hoje" da linha do tempo do cartão da assinatura paga. */
  const todayStop = (el: HTMLElement): string =>
    squash(el.querySelector('[data-testid="billing-hero"] li[data-s="now"] span:last-child')?.textContent);

  describe('sem bônus', () => {
    it('linha do tempo e Plano dizem "25 de 25", medidor numa peça só, sem bônus', () => {
      const { el } = render();
      expect(todayStop(el)).toBe('25 de 25 veículos');
      expect(squash(byTest(el, 'plan-usage')?.textContent)).toBe('25 de 25 veículos');
      expect(byTest(el, 'plan-usage-meter')).toBeNull();
      expect(byTest(el, 'plan-bonus-until')).toBeNull();
      expect(squash(el.textContent)).not.toContain('bônus');
    });

    it('bônus zero ou nulo é o mesmo que sem bônus', () => {
      summarySignal.set(summary({ bonusVehicles: 0, bonusEndsAt: '2027-03-31' }));
      const { el } = render();
      expect(squash(byTest(el, 'plan-usage')?.textContent)).toBe('25 de 25 veículos');
      expect(squash(el.textContent)).not.toContain('Bônus até');
    });
  });

  describe('com bônus, sem data de fim', () => {
    beforeEach(() => summarySignal.set(summary({ bonusVehicles: 5, bonusEndsAt: null })));

    it('linha do tempo diz "25 de 25 + 5 bônus veículos"', () => {
      const { el } = render();
      expect(todayStop(el)).toBe('25 de 25 + 5 bônus veículos');
    });

    it('Plano diz "25 de 25 + 5 bônus veículos", medidor sobre 30 com a faixa do bônus, sem "Bônus até"', () => {
      const { el } = render();
      expect(squash(byTest(el, 'plan-usage')?.textContent)).toBe('25 de 25 + 5 bônus veículos');
      const meter = byTest(el, 'plan-usage-meter');
      expect(meter?.getAttribute('aria-valuemax')).toBe('30');
      expect(meter?.getAttribute('aria-valuenow')).toBe('25');
      expect(widths(meter)).toEqual([83, 17]);
      expect(byTest(el, 'plan-bonus-until')).toBeNull();
    });

    it('o subtítulo de "Mudar de plano" soma o bônus', () => {
      const { fixture } = render();
      const probe = fixture.componentInstance as unknown as { plansSubtitle(): string | null };
      expect(probe.plansSubtitle()).toBe('Você usa 25 de 25 veículos do Pro + 5 bônus.');
    });
  });

  describe('com bônus e data de fim', () => {
    beforeEach(() => summarySignal.set(summary({ vehicles: 28, bonusVehicles: 5, bonusEndsAt: '2027-03-31' })));

    it('Plano mostra "Bônus até 31/03/2027" e o medidor passa do plano', () => {
      const { el } = render();
      expect(squash(byTest(el, 'plan-usage')?.textContent)).toBe('28 de 25 + 5 bônus veículos');
      expect(squash(byTest(el, 'plan-bonus-until')?.textContent)).toBe('Bônus até 31/03/2027');
      expect(widths(byTest(el, 'plan-usage-meter'))).toEqual([93, 7]);
      expect(todayStop(el)).toBe('28 de 25 + 5 bônus veículos');
    });
  });

  describe('no teste', () => {
    it('a linha do hero e o "Limite no teste" somam o bônus, com a data', () => {
      const trialEnd = serverTime(10 * 86_400_000);
      subscriptionSignal.set(subscription({ status: 'TRIALING', planCode: 'TRIAL_MONTHLY_STRIPE', planName: 'TRIAL', trialEndsAt: trialEnd }));
      summarySignal.set(
        summary(
          { vehicles: 3, vehicleLimit: 3, bonusVehicles: 2, bonusEndsAt: '2026-12-20' },
          {
            state: 'TRIALING',
            plan: { code: 'TRIAL_MONTHLY_STRIPE', name: 'TRIAL', period: 'MONTHLY', price: 0, vehicleLimit: 3, contactOnly: false },
            trialEndsAt: trialEnd,
            actions: ['SUBSCRIBE'],
            paymentMethod: null,
          },
        ),
      );
      const { el } = render();
      expect(squash(byTest(el, 'trial-usage')?.textContent)).toBe('3 de 3 + 2 bônus veículos');
      expect(squash(byTest(el, 'trial-bonus-until')?.textContent)).toBe('Bônus até 20/12/2026');
      expect(squash(el.textContent)).toContain('3 veículos + 2 bônus');
    });
  });
});

describe('vehicleUsageBar', () => {
  it('sem bônus, mede sobre o plano', () => {
    expect(vehicleUsageBar(8, 15, 0)).toEqual({ total: 15, usedPct: (8 / 15) * 100, bonusPct: 0 });
  });

  it('abaixo do plano, a faixa do bônus é o bônus inteiro', () => {
    const bar = vehicleUsageBar(10, 25, 5);
    expect(bar.total).toBe(30);
    expect(Math.round(bar.bonusPct)).toBe(17);
  });

  it('acima do teto total, uso cheio e nenhuma faixa livre', () => {
    expect(vehicleUsageBar(40, 25, 5)).toEqual({ total: 30, usedPct: 100, bonusPct: 0 });
  });
});
