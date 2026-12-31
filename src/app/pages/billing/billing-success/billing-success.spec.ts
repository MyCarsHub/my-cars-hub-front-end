import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { signal } from '@angular/core';
import { EMPTY, NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BillingSuccess } from './billing-success';
import { BillingService } from '../../../services/billing.service';
import { BillingAccessService } from '../../../services/billing-access.service';
import { SessionService } from '../../../services/session.service';
import { CompanySelectionService } from '../../../services/company-selection.service';
import { LayoutStore } from '../../../components/core/layouts/layout.store';
import { UiNext } from '../../../services/ui-next.service';
import { SubscriptionResponse } from '../../../types/billing.types';

const sub = (over: Partial<SubscriptionResponse>): SubscriptionResponse => ({
  id: 'sub-1',
  planCode: 'PRO_MONTHLY_STRIPE',
  planName: 'PRO',
  status: 'ACTIVE',
  billingCycle: 'MONTHLY',
  trialEndsAt: null,
  currentPeriodStart: '2026-07-01T00:00:00Z',
  currentPeriodEnd: '2026-08-01T00:00:00Z',
  cancelAtPeriodEnd: false,
  externalId: null,
  pendingPlanCode: null,
  scheduledDowngradePlanCode: null,
  scheduledDowngradeAt: null,
  ...over,
});

/** Exposes the component's protected surface without widening it. */
type Probe = {
  state(): string;
  checkAgain(): void;
  ngOnInit(): void;
  ngOnDestroy(): void;
};

describe('BillingSuccess', () => {
  let store: Record<string, string>;
  let subscriptionSignal: ReturnType<typeof signal<SubscriptionResponse | null>>;
  let billing: {
    subscription: unknown;
    loadSubscription: ReturnType<typeof vi.fn>;
    loadSummary?: ReturnType<typeof vi.fn>;
  };
  let access: {
    invalidate: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    isBlocked: () => boolean;
  };
  let router: { navigate: ReturnType<typeof vi.fn> };
  /** Mutable per test — read lazily by the ActivatedRoute stub below. */
  let queryParams: Record<string, string>;
  let selection: { select: ReturnType<typeof vi.fn>; refreshCompaniesFromMe: ReturnType<typeof vi.fn> };
  let layout: {
    refreshTenants: ReturnType<typeof vi.fn>;
    tenants: () => { id: string; name: string; role: string; initial: string }[];
    enterCreatedCompany: ReturnType<typeof vi.fn>;
  };

  const build = (): Probe =>
    TestBed.createComponent(BillingSuccess).componentInstance as unknown as Probe;

  beforeEach(() => {
    vi.useFakeTimers();
    store = {};
    queryParams = {};
    subscriptionSignal = signal<SubscriptionResponse | null>(null);
    billing = {
      subscription: subscriptionSignal.asReadonly(),
      loadSubscription: vi.fn(() => of(subscriptionSignal())),
    };
    access = { invalidate: vi.fn(), refresh: vi.fn(() => of(null)), isBlocked: () => false };
    selection = {
      select: vi.fn(() => {
        store['selectedCompanyId'] = 'co-new';
        return of('tok');
      }),
      refreshCompaniesFromMe: vi.fn(() => of(null)),
    };
    layout = {
      refreshTenants: vi.fn(),
      tenants: () => [{ id: 'co-new', name: 'Locadora Rota Sul', role: 'MANAGER', initial: 'L' }],
      enterCreatedCompany: vi.fn(),
    };
    // `events` / `createUrlTree` / `serializeUrl` are what `routerLink` in the
    // success template needs when the view actually renders.
    router = {
      navigate: vi.fn(),
      events: NEVER,
      createUrlTree: vi.fn(() => ({})),
      serializeUrl: vi.fn(() => '/dashboard'),
    } as unknown as { navigate: ReturnType<typeof vi.fn> };

    TestBed.configureTestingModule({
      providers: [
        { provide: BillingService, useValue: billing },
        { provide: BillingAccessService, useValue: access },
        { provide: CompanySelectionService, useValue: selection },
        { provide: LayoutStore, useValue: layout },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap(queryParams);
              },
            },
          },
        },
        {
          provide: SessionService,
          useValue: {
            getItem: vi.fn((k: string) => store[k] ?? null),
            setItem: vi.fn((k: string, v: string) => void (store[k] = v)),
            removeItem: vi.fn((k: string) => void delete store[k]),
            getCompanyRoleFromToken: vi.fn(() => 'MANAGER'),
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('back from an added company checkout (company=<id>)', () => {
    it('in another company: switches to the paid one first, then reads ITS subscription', () => {
      store['selectedCompanyId'] = 'co-old';
      queryParams = { plan: 'PRO_MONTHLY_STRIPE', company: 'co-new' };
      subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE' }));

      const c = build();
      c.ngOnInit();

      expect(selection.select).toHaveBeenCalledWith('co-new');
      expect(layout.enterCreatedCompany).toHaveBeenCalledWith(
        { id: 'co-new', name: 'Locadora Rota Sul', role: 'MANAGER', initial: 'L' },
        false,
      );
      expect(selection.select.mock.invocationCallOrder[0]).toBeLessThan(
        billing.loadSubscription.mock.invocationCallOrder[0],
      );
      expect(c.state()).toBe('active');
      c.ngOnDestroy();
    });

    it('a failed switch never polls: the other company could look paid', () => {
      store['selectedCompanyId'] = 'co-old';
      queryParams = { plan: 'PRO_MONTHLY_STRIPE', company: 'co-new' };
      selection.select.mockReturnValue(throwError(() => new Error('403')));
      subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE' }));

      const c = build();
      c.ngOnInit();

      expect(billing.loadSubscription).not.toHaveBeenCalled();
      expect(c.state()).toBe('unknown');
      c.ngOnDestroy();
    });

    it('the session changed during the switch: leaves the wait, and never polls either', () => {
      store['selectedCompanyId'] = 'co-old';
      queryParams = { plan: 'PRO_MONTHLY_STRIPE', company: 'co-new' };
      selection.refreshCompaniesFromMe.mockReturnValue(EMPTY);
      subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE' }));

      const c = build();
      c.ngOnInit();

      expect(c.state()).toBe('unknown');
      expect(billing.loadSubscription).not.toHaveBeenCalled();
      expect(layout.enterCreatedCompany).not.toHaveBeenCalled();
      c.ngOnDestroy();
    });

    it('already in the paid company: no switch', () => {
      store['selectedCompanyId'] = 'co-new';
      queryParams = { plan: 'PRO_MONTHLY_STRIPE', company: 'co-new' };
      subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE' }));

      const c = build();
      c.ngOnInit();

      expect(selection.select).not.toHaveBeenCalled();
      expect(billing.loadSubscription).toHaveBeenCalled();
      c.ngOnDestroy();
    });
  });

  // ---------------------------------------------------------------------------
  // H1 — Stripe returns to THIS url for success AND for cancel
  // ---------------------------------------------------------------------------

  it('never declares success for a checkout the user did not complete', () => {
    // Already ACTIVE on PRO, opened a BUSINESS checkout, never completed it.
    store['billingCheckoutPending'] = 'true';
    store['billingCheckoutPlanCode'] = 'BUSINESS_MONTHLY_STRIPE';
    subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE' }));

    const c = build();
    c.ngOnInit();

    expect(c.state()).not.toBe('active');
    expect(router.navigate).not.toHaveBeenCalled();

    // Money is involved: a verdict at ~4s would have been reached while a real
    // Stripe payment was still settling.
    vi.advanceTimersByTime(6000);
    expect(c.state()).toBe('polling');

    vi.advanceTimersByTime(10000);
    expect(c.state()).toBe('unconfirmed');

    c.ngOnDestroy();
  });

  it('keeps the unconfirmed verdict recoverable — the marker survives', () => {
    store['billingCheckoutPending'] = 'true';
    store['billingCheckoutPlanCode'] = 'BUSINESS_MONTHLY_STRIPE';
    subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE' }));

    const c = build();
    c.ngOnInit();
    vi.advanceTimersByTime(16000);
    expect(c.state()).toBe('unconfirmed');

    // The plan code must NOT have been thrown away: a late webhook has to be
    // recognisable on "verificar novamente" and on a plain reload.
    expect(store['billingCheckoutPlanCode']).toBe('BUSINESS_MONTHLY_STRIPE');

    // Payment lands late → checking again turns the page into a success.
    subscriptionSignal.set(
      sub({ status: 'ACTIVE', planCode: 'BUSINESS_MONTHLY_STRIPE', planName: 'BUSINESS' }),
    );
    c.checkAgain();

    expect(c.state()).toBe('active');
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);

    c.ngOnDestroy();
  });

  // ---------------------------------------------------------------------------
  // Adicionar locadora (canvas 08/12, artboard 6b): back from the card checkout, the session
  // is already in the new company and the page says so instead of bouncing to the dashboard.
  // ---------------------------------------------------------------------------

  it('back from the checkout of an ADDED company: "Agora você está na …", no auto-redirect', () => {
    queryParams['plan'] = 'PRO_MONTHLY_STRIPE';
    store['selectedCompanyId'] = 'co-new';
    store['addCompanyReturn'] = JSON.stringify({
      companyId: 'co-new',
      companyName: 'Locadora Rota Sul',
      previousCompanyName: 'Locadora Exemplo',
      ownerEmail: null,
    });
    subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE', planName: 'Pro' }));

    const fixture = TestBed.createComponent(BillingSuccess);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('Seu plano Pro está ativo na Locadora Rota Sul.');
    expect(el.querySelector('[data-testid="added-company-now-in"]')?.textContent).toContain(
      'Agora você está na Locadora Rota Sul',
    );
    expect(el.textContent).toContain('Para voltar à Locadora Exemplo, abra Suas empresas no menu.');
    expect(router.navigate).not.toHaveBeenCalledWith(['/dashboard']);
    expect(store['addCompanyReturn']).toBeUndefined();
    fixture.destroy();
  });

  it('a note of ANOTHER company does not change the page', () => {
    queryParams['plan'] = 'PRO_MONTHLY_STRIPE';
    store['selectedCompanyId'] = 'co-a';
    store['addCompanyReturn'] = JSON.stringify({ companyId: 'co-new', companyName: 'X', previousCompanyName: '' });
    subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE', planName: 'Pro' }));

    const fixture = TestBed.createComponent(BillingSuccess);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="added-company-now-in"]')).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
    fixture.destroy();
  });

  it('recovers from the timeout state through the same escape hatch', () => {
    store['billingCheckoutPlanCode'] = 'BUSINESS_MONTHLY_STRIPE';
    // Nothing ACTIVE yet: neither confirmed nor "unconfirmed" — just slow.
    subscriptionSignal.set(sub({ status: 'PENDING', planCode: 'BUSINESS_MONTHLY_STRIPE' }));

    const c = build();
    c.ngOnInit();
    vi.advanceTimersByTime(31000);
    expect(c.state()).toBe('timeout');

    subscriptionSignal.set(
      sub({ status: 'ACTIVE', planCode: 'BUSINESS_MONTHLY_STRIPE', planName: 'BUSINESS' }),
    );
    c.checkAgain();
    expect(c.state()).toBe('active');

    c.ngOnDestroy();
  });

  describe('Pix: the bank confirms after the return', () => {
    const PIX = { pixAutomatic: { available: false, current: false, state: 'OFF' } };
    const page = () => {
      store['billingCheckoutPlanCode'] = 'PRO_MONTHLY_STRIPE';
      const fixture = TestBed.createComponent(BillingSuccess);
      fixture.detectChanges();
      const tick = (ms: number): string => {
        vi.advanceTimersByTime(ms);
        fixture.detectChanges();
        return (fixture.nativeElement as HTMLElement).textContent ?? '';
      };
      return { fixture, tick, c: fixture.componentInstance as unknown as Probe };
    };

    it('keeps reading slowly and only says it is active when the server does', () => {
      billing.loadSummary = vi.fn(() => of(PIX));
      subscriptionSignal.set(sub({ status: 'PENDING' }));
      const { fixture, tick, c } = page();
      const text = tick(31_000);
      expect(c.state()).toBe('timeout');
      expect(text).toContain('Pagou com Pix?');
      expect(tick(5 * 60_000)).not.toContain('ativada');
      expect(c.state()).toBe('timeout');
      subscriptionSignal.set(sub({}));
      tick(10_000);
      expect(c.state()).toBe('active');
      const reads = billing.loadSubscription.mock.calls.length;
      tick(60_000);
      expect(billing.loadSubscription).toHaveBeenCalledTimes(reads);
      fixture.destroy();
    });

    it('from "could not confirm" too: the verdict stays until the payment lands', () => {
      billing.loadSummary = vi.fn(() => of(PIX));
      subscriptionSignal.set(sub({ planCode: 'STARTER_MONTHLY_STRIPE' }));
      const { fixture, tick, c } = page();
      expect(tick(20_000)).toContain('confira o extrato do seu banco');
      expect(c.state()).toBe('unconfirmed');
      tick(60_000);
      expect(c.state()).toBe('unconfirmed');
      subscriptionSignal.set(sub({}));
      tick(10_000);
      expect(c.state()).toBe('active');
      fixture.destroy();
    });

    it('gives up after the limit, and leaving the page stops it', () => {
      billing.loadSummary = vi.fn(() => of(PIX));
      subscriptionSignal.set(sub({ status: 'PENDING' }));
      const { fixture, tick } = page();
      tick(31_000);
      expect(tick(31 * 60_000)).not.toContain('Pagou com Pix?');
      const reads = billing.loadSubscription.mock.calls.length;
      tick(60_000);
      expect(billing.loadSubscription).toHaveBeenCalledTimes(reads);
      fixture.destroy();

      const other = page();
      other.tick(41_000);
      const before = billing.loadSubscription.mock.calls.length;
      other.fixture.destroy();
      vi.advanceTimersByTime(60_000);
      expect(billing.loadSubscription).toHaveBeenCalledTimes(before);
    });

    it.each([
      ['no field', () => of({})],
      ['summary refused', () => throwError(() => new Error('403'))],
    ])('%s: stops as before, without a word about Pix', (_name, answer) => {
      billing.loadSummary = vi.fn(answer);
      subscriptionSignal.set(sub({ status: 'PENDING' }));
      const { fixture, tick } = page();
      expect(tick(31_000)).not.toContain('Pix');
      const reads = billing.loadSubscription.mock.calls.length;
      tick(60_000);
      expect(billing.loadSubscription).toHaveBeenCalledTimes(reads);
      fixture.destroy();
    });
  });

  // ---------------------------------------------------------------------------
  // R4/H2 — sessionStorage is PER TAB, and mobile Stripe often returns in
  // another tab / an external browser. `?plan=` is what reaches that cohort.
  // ---------------------------------------------------------------------------

  it('uses ?plan= as the primary proof-of-target, with no sessionStorage at all', () => {
    queryParams['plan'] = 'BUSINESS_MONTHLY_STRIPE';
    subscriptionSignal.set(
      sub({ status: 'ACTIVE', planCode: 'BUSINESS_MONTHLY_STRIPE', planName: 'BUSINESS' }),
    );

    const c = build();
    c.ngOnInit();

    expect(c.state()).toBe('active');
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);

    c.ngOnDestroy();
  });

  it('prefers ?plan= over a stale per-tab marker', () => {
    // A previous, abandoned checkout left PRO behind; this round-trip is for
    // BUSINESS. The query string is the newer, authoritative hint.
    store['billingCheckoutPlanCode'] = 'PRO_MONTHLY_STRIPE';
    queryParams['plan'] = 'BUSINESS_MONTHLY_STRIPE';
    subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE' }));

    const c = build();
    c.ngOnInit();

    // Would have been a false "active" had the stale marker won.
    expect(c.state()).not.toBe('active');
    expect(router.navigate).not.toHaveBeenCalled();

    c.ngOnDestroy();
  });

  it('falls back to the sessionStorage marker when ?plan= is absent', () => {
    // Checkout started before the backend appended the parameter.
    store['billingCheckoutPlanCode'] = 'BUSINESS_MONTHLY_STRIPE';
    subscriptionSignal.set(
      sub({ status: 'ACTIVE', planCode: 'BUSINESS_MONTHLY_STRIPE', planName: 'BUSINESS' }),
    );

    const c = build();
    c.ngOnInit();

    expect(c.state()).toBe('active');

    c.ngOnDestroy();
  });

  it('says "unknown" — not success, not cancel — with neither ?plan= nor marker', () => {
    subscriptionSignal.set(sub({ status: 'ACTIVE', planCode: 'PRO_MONTHLY_STRIPE' }));

    const c = build();
    c.ngOnInit();

    expect(c.state()).toBe('unknown');
    expect(router.navigate).not.toHaveBeenCalled();
    // No point spinning: it never hardens into a claim about the money either.
    vi.advanceTimersByTime(31000);
    expect(c.state()).toBe('unknown');

    c.ngOnDestroy();
  });

  it('does NOT congratulate a recent renewer who abandoned an upgrade', () => {
    // THE case the 15-minute `currentPeriodStart` heuristic got wrong: renewed
    // moments ago on PRO, opened a BUSINESS checkout, backed out. Stripe's
    // cancel_url returns HERE, without `?plan=`.
    subscriptionSignal.set(
      sub({
        status: 'ACTIVE',
        planCode: 'PRO_MONTHLY_STRIPE',
        planName: 'PRO',
        currentPeriodStart: new Date().toISOString(),
      }),
    );

    const c = build();
    c.ngOnInit();

    expect(c.state()).toBe('unknown');
    expect(c.state()).not.toBe('active');
    expect(router.navigate).not.toHaveBeenCalled();

    c.ngOnDestroy();
  });

  it('never claims success from ?plan= alone when the plan in force differs', () => {
    // `?plan=` is client-supplied and forgeable — it selects what to COMPARE,
    // it never grants anything.
    queryParams['plan'] = 'BUSINESS_MONTHLY_STRIPE';
    subscriptionSignal.set(
      sub({ status: 'ACTIVE', planCode: 'FREE_STRIPE', planName: 'FREE' }),
    );

    const c = build();
    c.ngOnInit();

    expect(c.state()).not.toBe('active');
    vi.advanceTimersByTime(16000);
    expect(c.state()).toBe('unconfirmed');

    c.ngOnDestroy();
  });

  it('declares success only when the checkout plan is the plan in force', () => {
    store['billingCheckoutPending'] = 'true';
    store['billingCheckoutPlanCode'] = 'BUSINESS_MONTHLY_STRIPE';
    subscriptionSignal.set(
      sub({ status: 'ACTIVE', planCode: 'BUSINESS_MONTHLY_STRIPE', planName: 'BUSINESS' }),
    );

    const c = build();
    c.ngOnInit();

    expect(c.state()).toBe('active');
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);

    c.ngOnDestroy();
  });

  it('keeps waiting while the backend still reports a pending checkout', () => {
    store['billingCheckoutPending'] = 'true';
    store['billingCheckoutPlanCode'] = 'BUSINESS_MONTHLY_STRIPE';
    subscriptionSignal.set(
      sub({ status: 'ACTIVE', pendingPlanCode: 'BUSINESS_MONTHLY_STRIPE' }),
    );

    const c = build();
    c.ngOnInit();

    vi.advanceTimersByTime(6000);
    expect(c.state()).toBe('polling');

    // Webhook lands mid-flight → success, without a page reload.
    subscriptionSignal.set(
      sub({ status: 'ACTIVE', planCode: 'BUSINESS_MONTHLY_STRIPE', pendingPlanCode: null }),
    );
    vi.advanceTimersByTime(2000);
    expect(c.state()).toBe('active');

    c.ngOnDestroy();
  });

  // ---------------------------------------------------------------------------
  // M1 — the gateway always returns here, so the marker dies here
  // ---------------------------------------------------------------------------

  it('clears the same-tab checkout marker on entry', () => {
    store['billingCheckoutPending'] = 'true';
    store['billingCheckoutPlanCode'] = 'PRO_MONTHLY_STRIPE';
    subscriptionSignal.set(sub({ status: 'ACTIVE' }));

    const c = build();
    c.ngOnInit();

    expect(store['billingCheckoutPending']).toBeUndefined();

    c.ngOnDestroy();
  });

  describe('visual novo', () => {
    beforeEach(() => {
      billing.loadSummary = vi.fn(() => NEVER);
      TestBed.overrideProvider(UiNext, { useValue: { on: signal(true) } });
      store['billingCheckoutPlanCode'] = 'PRO_MONTHLY_STRIPE';
    });

    it('pago: a tela cheia fica até a pessoa sair por ela', () => {
      subscriptionSignal.set(sub({}));
      const fixture = TestBed.createComponent(BillingSuccess);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-subscription-moment')).not.toBeNull();
      expect(access.refresh).toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      fixture.destroy();
    });

    it('ainda não confirmado, demorou ou sem plano: nunca aparece', () => {
      subscriptionSignal.set(sub({ pendingPlanCode: 'PRO_MONTHLY_STRIPE' }));
      const fixture = TestBed.createComponent(BillingSuccess);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('app-subscription-moment')).toBeNull();
      vi.advanceTimersByTime(31000);
      fixture.detectChanges();
      expect(el.textContent).toContain('Ainda processando');
      expect(el.querySelector('app-subscription-moment')).toBeNull();
      fixture.destroy();
    });
  });
});
