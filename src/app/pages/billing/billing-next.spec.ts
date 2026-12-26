import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BillingAccessService } from '../../services/billing-access.service';
import { BillingService } from '../../services/billing.service';
import { ExternalNavigationService } from '../../services/external-navigation.service';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import {
  BillingInvoice,
  BillingSummary,
  ChargeLine,
  PlanResponse,
  SubscriptionResponse,
} from '../../types/billing.types';
import { Billing } from './billing';

/** Prancha AssinaturaTela, aprovada em 25/12/2026: uma página para todas as situações. */

const plan = (
  name: string,
  price: number,
  vehicleLimit: number,
  period: 'MONTHLY' | 'YEARLY' = 'MONTHLY',
): PlanResponse => ({
  id: `${name}-${period}`,
  code: `${name}_${period}_STRIPE`,
  name,
  period,
  price,
  vehicleLimit,
  trialDays: name === 'TRIAL' ? 14 : 0,
  productExternalId: null,
  gateway: 'stripe',
  purchasable: true,
});
const PLANS = [
  plan('TRIAL', 0, 3),
  plan('STARTER', 79.9, 15),
  plan('PRO', 149.9, 25),
  plan('SCALE', 299, 90),
  plan('PRO', 1499, 25, 'YEARLY'),
];

const subscription = (over: Partial<SubscriptionResponse> = {}): SubscriptionResponse => ({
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
  ...over,
});

const invoice = (over: Partial<BillingInvoice> = {}): BillingInvoice => ({
  ref: 'in_1',
  number: 'A1',
  createdAt: '2026-12-11T13:00:00',
  amountCents: 14990,
  status: 'PAID',
  cardBrand: 'visa',
  cardLast4: '4242',
  pdfUrl: 'https://stripe.example/in_1.pdf',
  hostedUrl: 'https://stripe.example/in_1',
  serviceInvoiceAvailable: true,
  lines: [],
  ...over,
});

const PLAN_LINE: ChargeLine = {
  kind: 'PLAN',
  label: 'PRO',
  quantity: 1,
  unitCents: 14990,
  amountCents: 14990,
};
const FINES: ChargeLine = {
  kind: 'FINES_MANUAL_LOOKUP',
  label: 'x',
  quantity: 3,
  unitCents: 536,
  amountCents: 1608,
};
const discountOf = (
  amountCents: number,
  over: Partial<NonNullable<ChargeLine['discount']>> = {},
): ChargeLine => ({
  kind: 'DISCOUNT',
  label: 'Desconto',
  quantity: null,
  unitCents: null,
  amountCents,
  discount: {
    couponCode: 'EXEMPLO50',
    percentOff: 50,
    amountOffCents: null,
    durationInMonths: 1,
    monthsRemaining: 1,
    ...over,
  },
});
type Pays = NonNullable<BillingSummary['whatYouPay']>;
const pays = (
  lines: ChargeLine[],
  totalCents: number | null,
  totalReason: Pays['totalReason'] = null,
): Pays => ({
  lines,
  totalCents,
  totalReason,
  paidExtras: { available: true, unavailableReason: null },
});
/** Devendo, cancelando ou sem cobrança, o servidor manda só o plano: as buscas não vêm. */
const NO_CHARGE = pays([PLAN_LINE], null, 'NO_NEXT_CHARGE');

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
  invoices: [invoice()],
  actions: ['UPDATE_CARD', 'CHANGE_PLAN', 'CANCEL'],
  payWith: ['CARD'],
  providerDetailsAvailable: true,
  whatYouPay: pays([PLAN_LINE], 14990),
  ...over,
});

const owing = (over: Partial<BillingSummary> = {}): BillingSummary =>
  summary({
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
    whatYouPay: NO_CHARGE,
    ...over,
  });
const ending = (): BillingSummary =>
  summary({ cancelAtPeriodEnd: true, nextChargeAmountCents: null, whatYouPay: NO_CHARGE });

const squash = (value: string | null | undefined): string =>
  (value ?? '').replace(/\s+/g, ' ').trim();

/** Compara o texto sem os espaços: quem separa os pedaços na tela é o layout. */
const tight = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, '');

describe('Billing: visual novo', () => {
  let current: ReturnType<typeof signal<BillingSummary | null>>;
  let sub: ReturnType<typeof signal<SubscriptionResponse | null>>;
  let plans: ReturnType<typeof signal<PlanResponse[]>>;
  let openExternal: ReturnType<typeof vi.fn>;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  let loadError: ReturnType<typeof signal<string | null>>;

  beforeEach(() => {
    loadError = signal<string | null>(null);
    plans = signal(PLANS);
    // O `timeout()` dos pedidos sem resposta vive num setInterval: falso, ele morre com o teste.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-25T12:00:00Z'));
    current = signal<BillingSummary | null>(summary());
    sub = signal<SubscriptionResponse | null>(subscription());
    openExternal = vi.fn();
    api = {
      loadPlans: vi.fn(() => of(PLANS)),
      loadSubscription: vi.fn(() => of(sub())),
      loadSummary: vi.fn(() => of(current())),
      startCheckout: vi.fn(() => NEVER),
      downgrade: vi.fn(() => NEVER),
      clearError: vi.fn(),
      planChangePreview: vi.fn(() => NEVER),
      upgrade: vi.fn(() => NEVER),
      schedulePlanChange: vi.fn(() => NEVER),
      undoPlanChange: vi.fn(() => NEVER),
      cancel: vi.fn(() => NEVER),
      reactivate: vi.fn(() => NEVER),
      cardUpdateUrl: vi.fn(() => NEVER),
    };
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: BillingService,
          useValue: {
            plans: plans.asReadonly(),
            subscription: sub.asReadonly(),
            loading: signal(false).asReadonly(),
            error: loadError.asReadonly(),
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
            openExternal,
            openPendingTab: vi.fn(() => ({ blocked: false, navigate: vi.fn(), close: vi.fn() })),
          },
        },
        {
          provide: NotificationService,
          useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
        },
        {
          provide: SessionService,
          useValue: {
            isPlatformAdmin: () => false,
            getItem: (key: string) => (key === 'selectedCompanyName' ? 'Locadora Exemplo' : null),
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
  afterEach(() => vi.useRealTimers());

  const render = (
    sum: BillingSummary | null,
    subOver: Partial<SubscriptionResponse> | null = {},
  ) => {
    current.set(sum);
    sub.set(subOver && subscription(subOver));
    const fixture: ComponentFixture<Billing> = TestBed.createComponent(Billing);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const q = (id: string): HTMLElement | null => el.querySelector(`[data-testid="${id}"]`);
    const text = (id: string): string => squash(q(id)?.textContent);
    const click = (id: string): void => {
      q(id)!.click();
      fixture.detectChanges();
    };
    return { fixture, el, q, text, click };
  };

  describe('em dia', () => {
    it('o topo junta o cartão do plano, a próxima cobrança, as vagas e as ações', () => {
      const { q, text, el } = render(summary());
      expect(text('stage-plan')).toBe('Pro');
      expect(text('billing-chip')).toBe('Em diaaté 10/01/2027');
      expect(text('stage-title')).toBe('Tudo em dia.');
      expect(text('stage-text')).toBe('Próxima cobrança em 10/01, no Visa final 4242.');
      expect(text('stage-seats')).toBe('12 de 25 carros13 vagas livres');
      expect(el.querySelectorAll('.dots i')).toHaveLength(25);
      expect(el.querySelectorAll('.dots .on')).toHaveLength(12);
      expect(text('hero-plans')).toBe('Mudar de plano');
      expect(q('billing-v2')).toBeNull();
    });

    it('"Ver última fatura" abre a fatura e "Mudar de plano" leva aos planos, sem folha', () => {
      const { click, el } = render(summary());
      click('hero-last-invoice');
      expect(openExternal).toHaveBeenCalledWith('https://stripe.example/in_1');
      click('hero-plans');
      expect(el.querySelector('app-bottom-sheet')).toBeNull();
      expect(squash(document.activeElement?.textContent)).toBe('Planos');
    });

    it('a data, o cartão e as buscas de multas vêm do servidor; a conta aparece quando há extra', () => {
      const { text, q } = render(
        summary({ nextChargeAmountCents: 16598, whatYouPay: pays([PLAN_LINE, FINES], 16598) }),
      );
      expect(tight(text('fact-charge'))).toBe(
        tight(
          'Próxima cobrança 10 jan R$ 165,98 Todo dia 10, cobrança mensal Plano R$ 149,90 + extras R$ 16,08',
        ),
      );
      expect(tight(text('row-card'))).toBe(
        tight('Cartão final 4242 Visa, vence em 08/2029. Trocar'),
      );
      expect(tight(text('fact-fines'))).toBe(
        tight('Buscas de multas R$ 16,08 3 buscas de R$ 5,36, já na próxima cobrança'),
      );
      expect(q('fact-fines')?.getAttribute('href')).toBe('/multas');
    });

    it('a lista "O que você paga" só aparece quando conta algo que os cartões não contam', () => {
      expect(render(summary()).q('what-you-pay')).toBeNull();
      const bonus: ChargeLine = {
        kind: 'VEHICLE_BONUS',
        label: 'Bônus',
        quantity: 5,
        unitCents: 0,
        amountCents: 0,
      };
      const { q, el } = render(
        summary({
          nextChargeAmountCents: 16598,
          whatYouPay: pays([PLAN_LINE, bonus, FINES], 16598),
        }),
      );
      expect(squash(q('what-you-pay')?.querySelector('h2')?.textContent)).toBe('O que você paga');
      const rows = Array.from(el.querySelectorAll<HTMLElement>('[data-testid="wyp-line"]'));
      expect(rows.map((row) => tight(row.textContent))).toEqual(
        [
          'Plano Pro 25 carros · mensal R$ 149,90',
          'Bônus de 5 carros Grátis',
          'Buscas de multas 3 buscas × R$ 5,36 R$ 16,08',
        ].map(tight),
      );
      expect(rows[2].getAttribute('href')).toBe('/multas');
    });

    it('com a lista na tela, o total não se repete: nem na conta do cartão, nem no pé da lista', () => {
      const { q, el } = render(
        summary({
          nextChargeAmountCents: 11992,
          whatYouPay: pays([PLAN_LINE, discountOf(-2998, { percentOff: 20 })], 11992),
        }),
      );
      expect(q('hero-breakdown')).toBeNull();
      expect(q('wyp-total')).toBeNull();
      const facts = tight(el.querySelector('app-billing-facts')?.textContent);
      expect(facts.split('R$119,92')).toHaveLength(2);
    });

    it('a prévia falhou com buscas na conta: o total e as buscas ficam a confirmar', () => {
      const { text } = render(
        summary({
          nextChargeAmountCents: null,
          whatYouPay: pays([PLAN_LINE, FINES], null, 'PREVIEW_FAILED'),
        }),
      );
      expect(text('hero-pending')).toBe('A confirmar');
      expect(tight(text('fact-fines'))).toBe(
        tight('Buscas de multas R$ 16,08 3 buscas de R$ 5,36, a confirmar'),
      );
    });

    it('sem busca nenhuma e com total: zero é um fato e aparece', () => {
      expect(tight(render(summary()).text('fact-fines'))).toBe(
        tight('Buscas de multas R$ 0,00 Nenhuma busca para cobrar'),
      );
    });

    it('sem próxima cobrança: não anuncia data nem valor', () => {
      const { text, q } = render(summary({ nextChargeAmountCents: null, whatYouPay: NO_CHARGE }));
      expect(text('stage-title')).toBe('Tudo em dia.');
      expect(text('stage-text')).toBe('Seu plano está ativo.');
      expect(q('fact-charge')).toBeNull();
      expect(q('fact-fines')).toBeNull();
    });

    it('os planos ficam na página: o atual marcado, os outros com "Mudar", Enterprise sob consulta', () => {
      const { el, text, q } = render(summary());
      const cards = Array.from(
        el.querySelectorAll<HTMLElement>('[data-testid="billing-plans"] li'),
      );
      expect(cards.map((li) => li.dataset['tier'])).toEqual([
        'STARTER',
        'PRO',
        'SCALE',
        'ENTERPRISE',
      ]);
      expect(cards.map((card) => tight(card.textContent))).toEqual(
        [
          'Starter R$ 79,90 por mês, até 15 carros Mudar',
          'Pro R$ 149,90 por mês, até 25 carros Seu plano',
          'Scale R$ 299,00 por mês, até 90 carros Mudar',
          'Enterprise Sob consulta mais de 90 carros Falar com a gente',
        ].map(tight),
      );
      expect(q('plan-cta-SCALE')?.getAttribute('aria-label')).toBe('Mudar, plano Scale');
      expect(text('billing-plans')).toContain('O valor novo entra na próxima cobrança.');
    });

    it('escolher um plano pede a prévia da mudança, como na página de hoje', () => {
      const { click } = render(summary());
      click('plan-cta-SCALE');
      expect(api['planChangePreview']).toHaveBeenCalled();
      expect(api['startCheckout']).not.toHaveBeenCalled();
    });

    it('Conta: dados, ajuda e cancelar, que só abre a confirmação', () => {
      const { click, text, el } = render(summary());
      expect(text('billing-account')).toContain('Dados de cobrança');
      click('row-cancel');
      expect(el.ownerDocument.querySelector('[data-testid="cancel-confirm"]')).not.toBeNull();
      const sheet = squash(
        el.ownerDocument.querySelector('[data-testid="bottom-sheet"]')?.textContent,
      );
      expect(sheet).toContain(
        'O plano não renova. Buscas de multas já feitas ainda podem ser cobradas.',
      );
      expect(sheet).not.toMatch(/sem novas cobranças/i);
      expect(api['cancel']).not.toHaveBeenCalled();
    });

    it('a falha ao abrir a troca de cartão aparece logo abaixo do topo', () => {
      api['cardUpdateUrl'].mockReturnValue(throwError(() => new Error('x')));
      const { click, el } = render(summary());
      click('row-card');
      expect(squash(el.querySelector('app-alert-banner')?.textContent)).toContain(
        'Não foi possível abrir a troca de cartão',
      );
    });

    it('mudança agendada: diz quando e para qual plano, e troca Cancelar por Desfazer', () => {
      const scheduled = {
        scheduledChangePlanCode: 'STARTER_MONTHLY_STRIPE',
        scheduledChangeAt: '2027-01-10T12:00:00',
      };
      const { text, q, click } = render(
        summary({ ...scheduled, actions: ['CHANGE_PLAN', 'UNDO_PLAN_CHANGE'] }),
        scheduled,
      );
      expect(text('stage-text')).toBe('Em 10/01 você passa para o Starter mensal.');
      expect(text('scheduled-change')).toBe('Muda para Starter mensal em 10/01/2027');
      expect(q('row-cancel')).toBeNull();
      click('row-undo-plan-change');
      expect(api['undoPlanChange']).toHaveBeenCalledTimes(1);
    });

    it('com cupom na assinatura: mostra o cupom dela, o valor da próxima e o preço depois', () => {
      const { text } = render(
        summary({
          nextChargeAmountCents: 7495,
          whatYouPay: pays([PLAN_LINE, discountOf(-7495)], 7495),
        }),
      );
      expect(text('billing-chip')).toBe('EXEMPLO5050% de desconto');
      expect(text('stage-title')).toBe('Metade na próxima cobrança.');
      expect(tight(text('stage-amount'))).toBe('R$74,95');
      expect(text('stage-text')).toBe(
        'Cobrança em 10/01, no Visa final 4242. Depois, R$ 149,90 por mês.',
      );
    });

    it('cupom de 50% com buscas na conta: a cobrança não é a metade, então não diz que é', () => {
      const { text } = render(
        summary({
          nextChargeAmountCents: 9103,
          whatYouPay: pays([PLAN_LINE, FINES, discountOf(-7495)], 9103),
        }),
      );
      expect(text('stage-title')).toBe('50% no plano.');
      expect(tight(text('stage-amount'))).toBe('R$91,03');
    });

    it('cupom já gasto: a linha ainda vem com ele, mas a próxima cobrança não', () => {
      const { text } = render(
        summary({
          whatYouPay: pays([PLAN_LINE, discountOf(-7495, { monthsRemaining: 0 })], 14990),
        }),
      );
      expect(text('stage-title')).toBe('Tudo em dia.');
      expect(text('billing-chip')).not.toContain('EXEMPLO50');
    });

    it('bônus de carros: soma às vagas e diz até quando', () => {
      const { text, el } = render(
        summary({
          usage: { vehicles: 24, vehicleLimit: 25, bonusVehicles: 5, bonusEndsAt: '2027-03-31' },
        }),
      );
      expect(text('stage-seats')).toBe(
        '24 de 25 carros + 5 bônus6 vagas livresBônus até 31/03/2027',
      );
      expect(el.querySelectorAll('.dots .bonus')).toHaveLength(5);
    });

    it('Enterprise nunca mostra o teto interno', () => {
      const { text, el } = render(
        summary({
          plan: {
            code: 'ENTERPRISE_MONTHLY_STRIPE',
            name: 'ENTERPRISE',
            period: 'MONTHLY',
            price: 1899,
            vehicleLimit: 5000,
            contactOnly: true,
          },
          usage: { vehicles: 212, vehicleLimit: 5000 },
          nextChargeAmountCents: 170910,
          whatYouPay: pays(
            [
              { ...PLAN_LINE, label: 'ENTERPRISE', unitCents: 189900, amountCents: 189900 },
              discountOf(-18990, { percentOff: 10 }),
            ],
            170910,
          ),
        }),
        { planName: 'ENTERPRISE', planCode: 'ENTERPRISE_MONTHLY_STRIPE' },
      );
      expect(tight(text('what-you-pay'))).toContain(tight('Plano Enterprise Mensal R$ 1.899,00'));
      expect(text('stage-seats')).toBe('212 carros');
      expect(el.textContent).not.toMatch(/5\.?000/);
      expect(el.querySelector('.dots')).toBeNull();
    });
  });

  it('sem o endereço da empresa, o aviso da nota fiscal vem antes do topo', () => {
    const { q, el } = render(summary({ companyAddressMissing: true }));
    const notice = q('billing-address-missing')!;
    const stage = el.querySelector('[data-testid="billing-hero"]')!;
    expect(notice.compareDocumentPosition(stage)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(q('billing-address-link')?.getAttribute('href')).toBe('/configuracoes/contato');
  });

  it('desconto de indicação: o cartão do parceiro aparece junto dos planos', () => {
    const { text, el } = render(
      summary({
        referralDiscount: {
          partnerName: 'Parceiro Exemplo',
          percent: 10,
          monthlyOnly: true,
          firstMonthOnly: false,
        },
      }),
    );
    expect(text('referral-card')).toContain('Indicação Parceiro Exemplo');
    expect(
      squash(el.querySelector('[data-tier="SCALE"] [data-testid="plan-was-price"]')?.textContent),
    ).toContain('299,00');
  });

  it('cancelamento marcado: diz o fim, sem próxima cobrança, e deixa reativar', () => {
    const { text, q, click } = render(ending(), { cancelAtPeriodEnd: true });
    expect(text('stage-title')).toBe('Termina em 10/01.');
    expect(text('billing-chip')).toBe('Acesso até10/01/2027');
    expect(text('stage-text')).toBe(
      'O plano não renova. Buscas de multas já feitas ainda podem ser cobradas. Seus dados ficam guardados.',
    );
    expect(q('fact-charge')).toBeNull();
    expect(q('fact-fines')).toBeNull();
    expect(q('row-cancel')).toBeNull();
    click('hero-reactivate');
    expect(api['reactivate']).toHaveBeenCalledTimes(1);
  });

  describe('a mudança ficou sem resposta', () => {
    const NOT_CONFIRMED =
      'Não conseguimos confirmar agora. Veja como está sua assinatura e tente de novo.';
    const failing = (status: number) => () =>
      throwError(() => new HttpErrorResponse({ status, error: { code: status, message: 'x' } }));
    const inPlace = {
      mode: 'IN_PLACE',
      reasonCode: null,
      message: null,
      currentPlanCode: 'PRO_MONTHLY_STRIPE',
      planCode: 'SCALE_MONTHLY_STRIPE',
      planName: 'SCALE',
      amountTodayCents: 0,
      listAmountCents: 29990,
      nextChargeAt: '2027-01-10T12:00:00',
      nextAmountCents: 29990,
      discountAfterChange: null,
      vehicleCount: 12,
      targetVehicleLimit: 90,
      fleetOverLimit: false,
    };
    const reads = (): number => api['loadSummary'].mock.calls.length;

    it.each([503, 500])('%i ao subir de plano: não diz que nada mudou, e relê', (status) => {
      api['planChangePreview'].mockImplementation(() => of(inPlace));
      api['upgrade'].mockImplementation(failing(status));
      const { click, text } = render(summary());
      click('plan-cta-SCALE');
      const before = reads();
      click('upgrade-confirm');
      expect(text('upgrade-error')).toBe(NOT_CONFIRMED);
      expect(reads()).toBeGreaterThan(before);
    });

    it('503 ao desfazer a mudança: o mesmo, e relê', () => {
      api['undoPlanChange'].mockImplementation(failing(503));
      const scheduled = {
        scheduledChangePlanCode: 'STARTER_MONTHLY_STRIPE',
        scheduledChangeAt: '2027-01-10T12:00:00',
      };
      const { click, el } = render(
        summary({ ...scheduled, actions: ['CHANGE_PLAN', 'UNDO_PLAN_CHANGE'] }),
        scheduled,
      );
      const before = reads();
      click('row-undo-plan-change');
      expect(squash(el.textContent)).toContain(NOT_CONFIRMED);
      expect(squash(el.textContent)).not.toMatch(/nada mudou/i);
      expect(reads()).toBeGreaterThan(before);
    });

    it('voltar ao gratuito que nunca responde: solta o botão, avisa e relê', () => {
      const { click, text, fixture, q, el } = render(owing(), { status: 'PAST_DUE' });
      click('row-plan');
      click('plan-cta-TRIAL');
      const confirm = [...el.querySelectorAll<HTMLButtonElement>('app-confirm-dialog button')].find(
        (b) => b.textContent?.includes('Confirmar mudança'),
      );
      confirm!.click();
      fixture.detectChanges();
      expect(api['downgrade']).toHaveBeenCalledTimes(1);
      const before = reads();
      vi.advanceTimersByTime(20_001);
      fixture.detectChanges();
      expect(text('plan-notice-message')).toBe(
        'Não conseguimos confirmar a volta ao plano gratuito. Atualize a página para ver como ficou sua assinatura.',
      );
      expect(reads()).toBeGreaterThan(before);
      click('plan-notice-close');
      click('row-plan');
      expect((q('plan-cta-TRIAL') as HTMLButtonElement).disabled).toBe(false);
    });
  });

  describe('devendo', () => {
    it('cartão recusado: valor, prazo, motivo no cartão e Pagar abre a fatura da Stripe', () => {
      const { text, q, click } = render(owing(), { status: 'PAST_DUE' });
      expect(q('billing-hero')?.dataset['tone']).toBe('owe');
      expect(text('stage-title')).toBe('O cartão foi recusado.');
      expect(tight(text('stage-amount'))).toBe('R$149,90');
      expect(text('stage-text')).toBe(
        'O acesso continua até 29/12 às 09:00. Depois disso, pausa até o pagamento.',
      );
      expect(text('billing-failure')).toBe(
        'Visa final 4242 recusado em 22/12: saldo insuficiente.',
      );
      expect(q('fact-charge')).toBeNull();
      expect(q('fact-fines')).toBeNull();
      click('hero-pay');
      expect(openExternal).toHaveBeenCalledWith('https://stripe.example/pay');
    });

    it('sem o cartão legível, o motivo da recusa continua na tela', () => {
      const { text } = render(owing({ paymentMethod: null }), { status: 'PAST_DUE' });
      expect(text('billing-failure')).toBe('Cartão recusado em 22/12: saldo insuficiente.');
      expect(text('row-card')).not.toContain('Nenhum');
    });

    it('com Pix ligado, Pagar abre a escolha entre Pix e cartão', () => {
      const { click, el } = render(
        owing({ payWith: ['CARD', 'PIX'] as BillingSummary['payWith'] }),
        { status: 'PAST_DUE' },
      );
      click('hero-pay');
      expect(el.ownerDocument.querySelector('[data-testid="choose-pix"]')).not.toBeNull();
    });

    it('os planos saem da página e abrem por "Mudar de plano", em Conta', () => {
      const { q, click, el } = render(owing(), { status: 'PAST_DUE' });
      expect(q('billing-plans')).toBeNull();
      click('row-plan');
      expect(
        el.ownerDocument.querySelector('app-bottom-sheet [data-testid="billing-plans"]'),
      ).not.toBeNull();
      expect(squash(el.ownerDocument.querySelector('app-bottom-sheet')?.textContent)).toContain(
        'Você usa 12 de 25 carros do Pro.',
      );
      expect(render(summary()).q('row-plan')).toBeNull();
    });

    it('"Trocar cartão" pede o portal do cartão uma vez só', () => {
      const { click } = render(owing(), { status: 'PAST_DUE' });
      click('hero-card');
      expect(api['cardUpdateUrl']).toHaveBeenCalledTimes(1);
    });

    it('acesso pausado: tom cinza, desde quando e o que continua salvo', () => {
      const { text, q } = render(owing({ state: 'BLOCKED', graceEndsAt: '2026-12-22T12:00:00' }), {
        status: 'UNPAID',
      });
      expect(q('billing-hero')?.dataset['tone']).toBe('paused');
      expect(text('billing-chip')).toBe('Pausadodesde 22/12 às 09:00');
      expect(text('stage-text')).toContain('Pague e liberamos na hora.');
    });

    it('suporte (somente leitura): os mesmos botões, desligados, e o porquê', () => {
      const { text, q } = render(owing({ canManage: false, actions: [] }), { status: 'PAST_DUE' });
      expect((q('hero-pay') as HTMLButtonElement).disabled).toBe(true);
      expect((q('hero-card') as HTMLButtonElement).disabled).toBe(true);
      expect((q('row-card') as HTMLButtonElement).disabled).toBe(true);
      expect(text('billing-readonly')).toBe('Só o dono da empresa pode pagar.');
      expect(q('row-cancel')).toBeNull();
    });

    it('cancelar devendo: avisa que a fatura em aberto ainda pode ser cobrada', () => {
      const { click, el } = render(owing(), { status: 'PAST_DUE' });
      click('row-cancel');
      expect(squash(el.querySelector('[data-testid="bottom-sheet"]')?.textContent)).toContain(
        'O plano não renova. A fatura em aberto e as buscas de multas já feitas ainda podem ser cobradas.',
      );
      expect(api['cancel']).not.toHaveBeenCalled();
    });

    it('voltar ao gratuito devendo: o mesmo aviso antes de confirmar', () => {
      const { click, el } = render(owing(), { status: 'PAST_DUE' });
      click('row-plan');
      click('plan-cta-TRIAL');
      expect(squash(el.querySelector('app-confirm-dialog')?.textContent)).toContain(
        'A fatura em aberto e as buscas de multas já feitas ainda podem ser cobradas.',
      );
      expect(api['downgrade']).not.toHaveBeenCalled();
    });

    it('pago com a página aberta: confirma no topo, com o recibo', () => {
      const { fixture, text, click } = render(owing(), { status: 'PAST_DUE' });
      current.set(summary());
      (fixture.componentInstance as unknown as { refreshSummary(): void }).refreshSummary();
      fixture.detectChanges();
      expect(text('stage-title')).toBe('Pagamento confirmado.');
      expect(tight(text('stage-amount'))).toBe('R$149,90');
      click('hero-receipt');
      expect(openExternal).toHaveBeenCalledWith('https://stripe.example/in_1');
    });

    it('pago por Pix: o topo diz a forma, como na página de antes', () => {
      const { fixture, text } = render(owing(), { status: 'PAST_DUE' });
      current.set(summary());
      const page = fixture.componentInstance as unknown as {
        refreshSummary(): void;
        paidReceipt: { update(fn: (r: object) => object): void };
      };
      page.refreshSummary();
      page.paidReceipt.update((r) => ({ ...r, viaPix: true }));
      fixture.detectChanges();
      expect(text('billing-chip')).toMatch(/^Pago via Pixem 25\/12/);
    });

    it('pagou e depois cancelou na mesma visita: o fim vence, com Reativar', () => {
      const { fixture, text, q } = render(owing(), { status: 'PAST_DUE' });
      const page = fixture.componentInstance as unknown as { refreshSummary(): void };
      current.set(summary());
      page.refreshSummary();
      current.set(ending());
      sub.set(subscription({ cancelAtPeriodEnd: true }));
      page.refreshSummary();
      fixture.detectChanges();
      expect(text('stage-title')).toBe('Termina em 10/01.');
      expect(q('hero-reactivate')).not.toBeNull();
    });
  });

  describe('o que não foi lido não vira ausência', () => {
    const ABSENCE =
      /Sem plano|Escolha um plano|Nenhum cartão salvo|Nenhuma fatura ainda|Nenhum\b|Grátis/;
    const fails = () => throwError(() => new Error('x'));

    it('sem resumo nem assinatura: diz que não leu e tenta de novo', () => {
      api['loadSummary'].mockImplementation(fails);
      api['loadSubscription'].mockImplementation(fails);
      const { text, q, el, click, fixture } = render(null, null);
      expect(text('stage-title')).toBe('Não conseguimos ler sua assinatura.');
      expect(el.textContent).not.toMatch(ABSENCE);
      expect(q('billing-facts')).toBeNull();
      expect(q('invoices')).toBeNull();
      expect(q('billing-plans')).toBeNull();

      api['loadSummary'].mockImplementation(() => of(current()));
      api['loadSubscription'].mockImplementation(() => of(sub()));
      current.set(summary());
      sub.set(subscription());
      click('hero-retry');
      fixture.detectChanges();
      expect(text('stage-title')).toBe('Tudo em dia.');
    });

    it('a falha de leitura aparece uma vez só: a faixa do topo não repete o que a página já diz', () => {
      loadError.set('Não foi possível carregar sua assinatura. Tente novamente.');
      api['loadSummary'].mockImplementation(fails);
      api['loadSubscription'].mockImplementation(fails);
      const { el, q } = render(null, null);
      expect(q('hero-retry')).not.toBeNull();
      expect(el.textContent).not.toContain('Não foi possível carregar');
    });

    it('devendo, os planos não estão na página: a faixa do topo continua dizendo que falharam', () => {
      loadError.set('Não foi possível carregar os planos. Tente novamente.');
      api['loadPlans'].mockImplementation(fails);
      const { el } = render(owing());
      expect(el.textContent).toContain('Não foi possível carregar os planos');
    });

    it('só o resumo falhou: o preço de tabela não vira a próxima cobrança', () => {
      api['loadSummary'].mockImplementation(fails);
      const { text, q, el } = render(null);
      expect(text('stage-title')).toBe('Não conseguimos ler sua assinatura.');
      expect(text('stage-plan')).toBe('Pro');
      expect(q('fact-charge')).toBeNull();
      expect(q('stage-amount')).toBeNull();
      expect(el.textContent).not.toMatch(ABSENCE);
      expect(q('row-cancel')).not.toBeNull();
    });

    it('enquanto o resumo não chega, a página carrega: nem preço, nem "em dia"', () => {
      api['loadSummary'].mockImplementation(() => NEVER);
      const { q, el } = render(null);
      expect(q('billing-next')).toBeNull();
      expect(el.querySelector('[aria-busy="true"]')).not.toBeNull();
    });

    it('a Stripe não respondeu: cartão e faturas não são dados como inexistentes', () => {
      const { text, el } = render(
        summary({
          providerDetailsAvailable: false,
          paymentMethod: null,
          invoices: [],
          nextChargeAmountCents: null,
          whatYouPay: pays([PLAN_LINE], null, 'PREVIEW_FAILED'),
        }),
      );
      expect(text('row-card')).toContain('Não conseguimos ler o cartão agora.');
      expect(text('invoices-list')).toBe('Não conseguimos ler as faturas agora.');
      expect(el.textContent).not.toMatch(ABSENCE);
    });

    it('nem a Stripe nem a assinatura responderam: cartão e faturas também não foram lidos', () => {
      api['loadSubscription'].mockImplementation(fails);
      const { text, el } = render(
        summary({
          providerDetailsAvailable: false,
          paymentMethod: null,
          invoices: [],
          nextChargeAmountCents: null,
          whatYouPay: pays([PLAN_LINE], null, 'PREVIEW_FAILED'),
        }),
        null,
      );
      expect(text('row-card')).toContain('Não conseguimos ler o cartão agora.');
      expect(text('invoices-list')).toBe('Não conseguimos ler as faturas agora.');
      expect(el.textContent).not.toMatch(ABSENCE);
    });

    it('os planos carregando: nenhum preço, nenhum "Grátis"', () => {
      plans.set([]);
      api['loadPlans'].mockReturnValue(NEVER);
      const { q, el } = render(summary());
      expect(q('plans-loading')).not.toBeNull();
      expect(q('billing-plans')?.querySelector('li')).toBeNull();
      expect(el.textContent).not.toMatch(ABSENCE);
    });

    it('os planos falharam: diz isso e tenta de novo', () => {
      plans.set([]);
      api['loadPlans'].mockImplementation(fails);
      const { text, q, el, click } = render(summary());
      expect(text('plans-failed')).toContain('Não conseguimos carregar os planos.');
      expect(q('plan-data-retry')).toBeNull();
      expect(el.textContent).not.toMatch(ABSENCE);
      api['loadPlans'].mockImplementation(() => {
        plans.set(PLANS);
        return of(PLANS);
      });
      click('plans-retry');
      expect(q('plan-cta-SCALE')).not.toBeNull();
    });

    it('o aviso de leitura não fala de cobrança e some enquanto o pagamento é aguardado', () => {
      api['loadSubscription'].mockImplementation(fails);
      const { text, q, fixture, click } = render(summary(), null);
      expect(text('plan-data-retry')).toContain('Não conseguimos ler sua assinatura agora');
      expect(text('plan-data-retry')).not.toContain('cobrado');
      // A mesma caixa dos planos que falharam, dentro da seção dos planos.
      expect(q('billing-plans')?.contains(q('plan-data-retry'))).toBe(true);
      expect(q('plan-data-retry')?.classList.contains('failed')).toBe(true);
      const reads = api['loadSubscription'].mock.calls.length;
      click('plan-data-retry-button');
      expect(api['loadSubscription'].mock.calls.length).toBeGreaterThan(reads);
      (
        fixture.componentInstance as unknown as { awaitingPayment: { set(v: boolean): void } }
      ).awaitingPayment.set(true);
      fixture.detectChanges();
      expect(q('plan-data-retry')).toBeNull();
    });
  });

  describe('a frase embaixo dos planos vale para o caso de quem lê', () => {
    const note = (view: ReturnType<typeof render>): string => view.text('plans-note');

    it('em dia, no mesmo ciclo: sobe na hora e paga na próxima', () => {
      expect(note(render(summary()))).toContain('Subir de plano libera as vagas na hora.');
    });

    it('do mensal para o anual: só muda na próxima cobrança', () => {
      const view = render(summary());
      Array.from(view.el.querySelectorAll<HTMLElement>('[data-testid="billing-plans"] button'))
        .find((button) => squash(button.textContent) === 'Anual')!
        .click();
      view.fixture.detectChanges();
      expect(note(view)).toBe(
        'A mudança para o anual começa na próxima cobrança. Até lá, seu plano continua igual.',
      );
    });

    /** O que o servidor recusa fica desligado; o contato do Enterprise não muda nada e continua. */
    const expectBlocked = (view: ReturnType<typeof render>, tiers: string[]): void => {
      for (const tier of tiers) {
        expect((view.q(`plan-cta-${tier}`) as HTMLButtonElement).disabled).toBe(true);
      }
      expect((view.q('plan-cta-ENTERPRISE') as HTMLButtonElement).disabled).toBe(false);
    };

    it('cancelamento marcado: antes de mudar, reativar; os outros planos ficam desligados', () => {
      const view = render(ending(), { cancelAtPeriodEnd: true });
      expect(note(view)).toBe('Para mudar de plano, reative a assinatura primeiro.');
      expectBlocked(view, ['STARTER', 'SCALE']);
    });

    it('mudança já marcada: antes de escolher outro, desfazer; os outros planos ficam desligados', () => {
      const scheduled = {
        scheduledChangePlanCode: 'STARTER_MONTHLY_STRIPE',
        scheduledChangeAt: '2027-01-10T12:00:00',
      };
      const view = render(summary({ ...scheduled, actions: ['UNDO_PLAN_CHANGE'] }), scheduled);
      expect(note(view)).toBe('Para escolher outro plano, desfaça antes a mudança marcada.');
      expectBlocked(view, ['STARTER', 'SCALE']);
    });

    it('volta ao gratuito marcada: vem com o fim marcado, e quem desfaz os dois é o Reativar', () => {
      const back = {
        cancelAtPeriodEnd: true,
        scheduledDowngradePlanCode: 'TRIAL_MONTHLY_STRIPE',
        scheduledDowngradeAt: '2027-01-10T12:00:00',
      };
      expect(note(render({ ...ending(), ...back }, back))).toBe(
        'Para mudar de plano, reative a assinatura primeiro.',
      );
    });

    it('parceria marcada: o servidor recusa reativar, então nada na tela pede isso', () => {
      const partnership = summary({
        cancelAtPeriodEnd: true,
        nextChargeAmountCents: null,
        whatYouPay: NO_CHARGE,
        partner: {
          planName: 'Scale',
          vehicleLimit: 90,
          startsAt: '2027-01-10T12:00:00',
          endsAt: null,
        },
        actions: ['UPDATE_CARD'],
      });
      const view = render(partnership, { cancelAtPeriodEnd: true });
      expect(note(view)).toBe(
        'Sua assinatura vira plano de parceiro no fim do período pago. Para mudar isso, fale com a gente.',
      );
      expect(view.q('hero-reactivate')).toBeNull();
      expectBlocked(view, ['STARTER', 'SCALE']);
      expect(view.text('stage-title')).toBe('Tudo em dia.');
      expect(view.text('stage-text')).toBe('Em 10/01 você passa para o Scale parceiro.');
      const top = view.text('billing-hero');
      expect(top).not.toContain('Acesso até');
      expect(top).not.toContain('Termina');
      expect(top).not.toContain('dados ficam guardados');
    });

    it('todos os planos pagos desligados: o desconto do anual não aparece', () => {
      const saves = 'No anual, você economiza';
      expect(note(render(summary()))).toContain(saves);
      api['loadSubscription'].mockReturnValue(throwError(() => new Error('x')));
      const view = render(summary(), null);
      expectBlocked(view, ['STARTER', 'PRO', 'SCALE']);
      expect(view.text('billing-plans')).not.toContain(saves);
    });

    it('encerrada com o fim que estava marcado: já não trava, os planos ficam livres', () => {
      const over = { cancelAtPeriodEnd: true, status: 'CANCELED' as const };
      const view = render({ ...ending(), state: 'CANCELED' }, over);
      expect((view.q('plan-cta-SCALE') as HTMLButtonElement).disabled).toBe(false);
      expect(note(view)).toContain('Pague com cartão.');
    });

    it('plano grátis ativo: a mudança é uma assinatura nova, paga agora', () => {
      const free = summary({
        plan: {
          code: 'TRIAL_MONTHLY_STRIPE',
          name: 'TRIAL',
          period: 'MONTHLY',
          price: 0,
          vehicleLimit: 3,
          contactOnly: false,
        },
        currentPeriodEnd: null,
        nextChargeAmountCents: null,
        whatYouPay: NO_CHARGE,
      });
      const text = note(
        render(free, {
          planName: 'TRIAL',
          planCode: 'TRIAL_MONTHLY_STRIPE',
          currentPeriodEnd: null,
        }),
      );
      expect(text).toContain('Pague com cartão. Cancele quando quiser.');
      expect(text).not.toContain('próxima cobrança');
    });

    it('suporte (somente leitura): os botões dos planos ficam desligados, e a frase diz por quê', () => {
      const view = render(summary({ canManage: false, actions: [] }));
      expect((view.q('plan-cta-SCALE') as HTMLButtonElement).disabled).toBe(true);
      expect((view.q('plan-cta-STARTER') as HTMLButtonElement).disabled).toBe(true);
      expect(note(view)).toBe('Só o dono da empresa pode mudar de plano.');
      view.click('plan-cta-SCALE');
      expect(api['planChangePreview']).not.toHaveBeenCalled();
      const page = view.fixture.componentInstance as unknown as {
        onPlanCta(target: PlanResponse): void;
      };
      page.onPlanCta(PLANS[3]);
      expect(api['planChangePreview']).not.toHaveBeenCalled();
    });
  });

  describe('escolher um plano', () => {
    const trial = (trialEndsAt: string): BillingSummary =>
      summary({
        state: 'TRIALING',
        plan: {
          code: 'TRIAL_MONTHLY_STRIPE',
          name: 'TRIAL',
          period: 'MONTHLY',
          price: 0,
          vehicleLimit: 3,
          contactOnly: false,
        },
        usage: { vehicles: 2, vehicleLimit: 3 },
        trialEndsAt,
        currentPeriodEnd: null,
        paymentMethod: null,
        invoices: [],
        whatYouPay: null,
      });
    const onTrial = {
      planName: 'TRIAL',
      planCode: 'TRIAL_MONTHLY_STRIPE',
      status: 'TRIALING' as const,
      currentPeriodEnd: null,
    };

    it('teste: conta os dias, as vagas do teste e abre os planos com "Assinar"', () => {
      const { text, q, click } = render(trial('2026-12-30T12:00:00'), onTrial);
      expect(text('stage-plan')).toBe('Teste');
      expect(text('stage-title')).toBe('Faltam 5 dias de teste.');
      expect(text('stage-text')).toBe('Escolha um plano para continuar depois do dia 30/12.');
      expect(text('stage-seats')).toBe('2 de 3 carros1 vaga livre');
      expect(text('billing-plans')).toContain('Escolha seu plano');
      expect(text('plan-cta-PRO')).toBe('Assinar');
      expect(q('billing-facts')).toBeNull();
      expect(q('billing-help-wa')).not.toBeNull();
      click('plan-cta-PRO');
      expect(api['startCheckout']).toHaveBeenCalled();
    });

    it('teste no último dia e teste de um dia', () => {
      expect(render(trial('2026-12-26T11:00:00'), onTrial).text('stage-title')).toBe(
        'Falta 1 dia de teste.',
      );
      expect(render(trial('2026-12-25T11:00:00'), onTrial).text('stage-title')).toBe(
        'Seu teste termina hoje.',
      );
    });

    it('teste sem data de fim: não diz que termina hoje', () => {
      const { text } = render({ ...trial(''), trialEndsAt: null }, onTrial);
      expect(text('stage-title')).toBe('Você está no período de teste.');
      expect(text('billing-chip')).not.toContain('Termina');
    });

    it('teste encerrado e assinatura encerrada: dados salvos e os planos', () => {
      const expired = render(
        { ...trial('2026-12-20T12:00:00'), state: 'TRIAL_EXPIRED' },
        { ...onTrial, status: 'EXPIRED' },
      );
      expect(expired.text('stage-title')).toBe('Seu teste terminou.');
      const canceled = render(summary({ state: 'CANCELED' }), { status: 'CANCELED' });
      expect(canceled.text('stage-title')).toBe('A assinatura foi encerrada.');
      expect(canceled.q('billing-plans')).not.toBeNull();
    });
  });

  describe('plano parceiro', () => {
    const partner = (endsAt: string | null): BillingSummary =>
      summary({
        state: 'PARTNER' as BillingSummary['state'],
        partner: {
          planCode: 'SCALE',
          planName: 'Scale',
          vehicleLimit: 90,
          endsAt,
          startsAt: null,
        } as BillingSummary['partner'],
        usage: { vehicles: 34, vehicleLimit: 90 },
        invoices: [],
        whatYouPay: null,
      });
    const onPartner = {
      planName: 'SCALE',
      planCode: 'SCALE_MONTHLY_STRIPE',
      status: 'PARTNER',
      externalId: null,
    };

    it('grátis, sem pagar nem trocar: só o uso e o contato', () => {
      const { text, q } = render(partner(null), onPartner);
      expect(text('stage-plan')).toBe('Scale');
      expect(text('stage-title')).toBe('Grátis, sem cobrança.');
      expect(text('stage-seats')).toBe('34 de 90 carros56 vagas livres');
      expect(q('partner-contact-link')).not.toBeNull();
      expect(q('billing-plans')).toBeNull();
      expect(q('row-card')).toBeNull();
    });

    it('com data de fim: avisa e libera a escolha de plano', () => {
      const { text, q } = render(partner('2026-12-31'), onPartner);
      expect(text('stage-title')).toBe('Sua parceria termina em 31/12.');
      expect(text('plan-cta-SCALE')).toBe('Assinar');
      expect(text('billing-plans')).not.toContain('Seu plano');
      expect(q('partner-contact-link')).toBeNull();
    });
  });
});
