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
import {
  BillingInvoice,
  BillingSummary,
  PlanResponse,
  SubscriptionResponse,
} from '../../types/billing.types';
import { DocumentPreviewService } from '../../components/document-preview/document-preview.service';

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
const PRO = row({
  id: 'id-pro',
  code: 'PRO_MONTHLY_STRIPE',
  name: 'PRO',
  price: 149.9,
  vehicleLimit: 25,
  trialDays: 0,
});
const PLANS = [TRIAL, PRO];

const serverTime = (msFromNow: number): string =>
  new Date(Date.now() + msFromNow).toISOString().slice(0, 19);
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

const summary = (
  usage: Partial<BillingSummary['usage']> = {},
  over: Partial<BillingSummary> = {},
): BillingSummary => ({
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

const invoice = (over: Partial<BillingInvoice>): BillingInvoice => ({
  ref: 'in_1',
  number: 'A1-0001',
  createdAt: '2026-11-10T13:00:00',
  amountCents: 14990,
  status: 'PAID',
  cardBrand: 'visa',
  cardLast4: '4242',
  pdfUrl: 'https://stripe.example/in_1.pdf',
  hostedUrl: 'https://stripe.example/in_1',
  ...over,
});

describe('Billing: botão "Nota" nas Faturas', () => {
  let summarySignal: ReturnType<typeof signal<BillingSummary | null>>;
  let serviceInvoiceUrl: ReturnType<typeof vi.fn>;
  let preview: { open: ReturnType<typeof vi.fn> };
  let externalNav: {
    openExternal: ReturnType<typeof vi.fn>;
    openPendingTab: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    summarySignal = signal<BillingSummary | null>(summary());
    const subscriptionSignal = signal<SubscriptionResponse | null>(subscription());
    serviceInvoiceUrl = vi.fn(() => of({ url: 'https://signed.example/nf.pdf' }));
    preview = { open: vi.fn() };
    externalNav = {
      openExternal: vi.fn(),
      openPendingTab: vi.fn(() => ({ blocked: false, navigate: vi.fn(), close: vi.fn() })),
    };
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
      serviceInvoiceUrl,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: BillingService, useValue: billing },
        {
          provide: BillingAccessService,
          useValue: { invalidate: vi.fn(), load: vi.fn(() => of(null)), status: () => null },
        },
        { provide: ExternalNavigationService, useValue: externalNav },
        { provide: DocumentPreviewService, useValue: preview },
        {
          provide: NotificationService,
          useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
        },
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
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
  });

  const render = (): { fixture: ComponentFixture<Billing>; el: HTMLElement } => {
    const fixture = TestBed.createComponent(Billing);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const all = (el: HTMLElement, id: string): HTMLElement[] =>
    Array.from(el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));

  it('aparece só na fatura com serviceInvoiceAvailable, no celular e no desktop', () => {
    summarySignal.set(
      summary(
        {},
        {
          invoices: [
            invoice({ ref: 'in_1', serviceInvoiceAvailable: true }),
            invoice({
              ref: 'in_2',
              createdAt: '2026-10-10T13:00:00',
              serviceInvoiceAvailable: false,
            }),
            invoice({ ref: 'in_3', createdAt: '2026-09-10T13:00:00' }),
          ],
        },
      ),
    );
    const { el, fixture } = render();
    // Desktop: o botão "Nota" fica na linha da tabela, só na fatura com nota.
    expect(all(el, 'inv-note-desk')).toHaveLength(1);
    expect(all(el, 'inv-note-desk')[0].getAttribute('aria-label')).toBe(
      'Baixar nota fiscal de 10/11/2026',
    );
    // Celular (FEAT-0598): a linha abre a folha da fatura, e a "Nota fiscal" mora nela.
    expect(all(el, 'inv-note')).toHaveLength(0);
    all(el, 'inv-row')[0].click();
    fixture.detectChanges();
    expect(all(el, 'inv-note')).toHaveLength(1);
    expect(all(el, 'inv-note')[0].textContent?.trim()).toBe('Nota fiscal');
    all(el, 'inv-row')[1].click();
    fixture.detectChanges();
    expect(all(el, 'inv-note')).toHaveLength(0);
  });

  it('sem o campo (servidor antigo) nenhuma fatura mostra "Nota"', () => {
    summarySignal.set(summary({}, { invoices: [invoice({})] }));
    const { el, fixture } = render();
    all(el, 'inv-row')[0].click();
    fixture.detectChanges();
    expect(all(el, 'inv-note')).toHaveLength(0);
    expect(all(el, 'inv-note-desk')).toHaveLength(0);
  });

  it('"Nota" abre o PDF da nota no visualizador, sem abrir a fatura junto', () => {
    summarySignal.set(
      summary({}, { invoices: [invoice({ ref: 'in_9', serviceInvoiceAvailable: true })] }),
    );
    const { el, fixture } = render();
    all(el, 'inv-row')[0].click();
    fixture.detectChanges();
    all(el, 'inv-note')[0].click();
    expect(preview.open).toHaveBeenCalledTimes(1);
    expect(externalNav.openExternal).not.toHaveBeenCalled();
    const request = preview.open.mock.calls[0][0] as { source: () => unknown; fileName: string };
    expect(request.fileName).toBe('nota-fiscal-10-11-2026.pdf');
    request.source();
    expect(serviceInvoiceUrl).toHaveBeenCalledWith('in_9');
  });
  it('sem endereço no cadastro a página avisa e leva à tela de Contato', () => {
    summarySignal.set(summary({}, { companyAddressMissing: true }));
    const { el } = render();
    const notice = el.querySelector<HTMLElement>('[data-testid="billing-address-missing"]');
    expect(notice?.textContent).toContain(
      'Complete o endereço da empresa para receber a nota fiscal das suas faturas.',
    );
    const link = notice!.querySelector<HTMLAnchorElement>('[data-testid="billing-address-link"]');
    expect(link?.getAttribute('href')).toBe('/configuracoes/contato');
  });

  it('com endereço (ou servidor antigo, sem o campo) não há aviso', () => {
    summarySignal.set(summary({}, { companyAddressMissing: false }));
    const { el, fixture } = render();
    expect(el.querySelector('[data-testid="billing-address-missing"]')).toBeNull();
    summarySignal.set(summary());
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="billing-address-missing"]')).toBeNull();
  });
});
