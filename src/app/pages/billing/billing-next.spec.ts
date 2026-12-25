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
const pays = (lines: ChargeLine[], totalCents: number | null): BillingSummary['whatYouPay'] => ({
  lines,
  totalCents,
  paidExtras: { available: true, unavailableReason: null },
});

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
    whatYouPay: pays([PLAN_LINE, FINES], null),
    ...over,
  });

const squash = (value: string | null | undefined): string =>
  (value ?? '').replace(/\s+/g, ' ').trim();

/** Compara o texto sem os espaços: quem separa os pedaços na tela é o layout. */
const tight = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, '');

describe('Billing: visual novo', () => {
  let current: ReturnType<typeof signal<BillingSummary | null>>;
  let sub: ReturnType<typeof signal<SubscriptionResponse | null>>;
  let openExternal: ReturnType<typeof vi.fn>;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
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
            plans: signal(PLANS).asReadonly(),
            subscription: sub.asReadonly(),
            loading: signal(false).asReadonly(),
            error: signal<string | null>(null).asReadonly(),
            summary: current.asReadonly(),
            ...api,
          },
        },
        {
          provide: BillingAccessService,
          useValue: { invalidate: vi.fn(), load: vi.fn(() => of(null)), status: () => null },
        },
        { provide: ExternalNavigationService, useValue: { openExternal, openPendingTab: vi.fn() } },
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

  const render = (sum: BillingSummary, subOver: Partial<SubscriptionResponse> = {}) => {
    current.set(sum);
    sub.set(subscription(subOver));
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
      expect(text('billing-chip')).toBe('Em diadesde 10/12/2026');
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
      expect(render(summary()).el.querySelector('app-billing-what-you-pay')).toBeNull();
      const bonus: ChargeLine = {
        kind: 'VEHICLE_BONUS',
        label: 'Bônus',
        quantity: 5,
        unitCents: 0,
        amountCents: 0,
      };
      const { el } = render(summary({ whatYouPay: pays([PLAN_LINE, bonus], 14990) }));
      expect(el.querySelector('app-billing-what-you-pay')).not.toBeNull();
    });

    it('sem total do servidor e com extra na conta: "A confirmar"', () => {
      const { text } = render(
        summary({ nextChargeAmountCents: null, whatYouPay: pays([PLAN_LINE, FINES], null) }),
      );
      expect(text('hero-pending')).toBe('A confirmar');
      expect(text('fact-fines')).toContain('cobradas à parte');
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
      const discount: ChargeLine = {
        kind: 'DISCOUNT',
        label: 'Desconto',
        quantity: null,
        unitCents: null,
        amountCents: -7495,
        discount: {
          couponCode: 'EXEMPLO50',
          percentOff: 50,
          amountOffCents: null,
          durationInMonths: 1,
          monthsRemaining: 1,
        },
      };
      const { text } = render(
        summary({ nextChargeAmountCents: 7495, whatYouPay: pays([PLAN_LINE, discount], 7495) }),
      );
      expect(text('billing-chip')).toBe('EXEMPLO5050% de desconto');
      expect(text('stage-title')).toBe('Metade na próxima cobrança.');
      expect(text('stage-amount')).toBe('R$ 74,95');
      expect(text('stage-text')).toBe(
        'Cobrança em 10/01, no Visa final 4242. Depois, R$ 149,90 por mês.',
      );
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
        }),
        { planName: 'ENTERPRISE', planCode: 'ENTERPRISE_MONTHLY_STRIPE' },
      );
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
    const { text, q, click } = render(
      summary({ cancelAtPeriodEnd: true, nextChargeAmountCents: null }),
      { cancelAtPeriodEnd: true },
    );
    expect(text('stage-title')).toBe('Termina em 10/01.');
    expect(text('billing-chip')).toBe('Acesso até10/01/2027');
    expect(q('fact-charge')).toBeNull();
    expect(q('row-cancel')).toBeNull();
    click('hero-reactivate');
    expect(api['reactivate']).toHaveBeenCalledTimes(1);
  });

  describe('devendo', () => {
    it('cartão recusado: valor, prazo, motivo no cartão e Pagar abre a fatura da Stripe', () => {
      const { text, q, click } = render(owing(), { status: 'PAST_DUE' });
      expect(q('billing-hero')?.dataset['tone']).toBe('owe');
      expect(text('stage-title')).toBe('O cartão foi recusado.');
      expect(text('stage-amount')).toBe('R$ 149,90');
      expect(text('stage-text')).toBe(
        'O acesso continua até 29/12. Depois disso, pausa até o pagamento.',
      );
      expect(text('billing-failure')).toBe(
        'Visa final 4242 recusado em 22/12: saldo insuficiente.',
      );
      expect(q('fact-charge')).toBeNull();
      expect(text('fact-fines')).toContain('cobradas à parte');
      click('hero-pay');
      expect(openExternal).toHaveBeenCalledWith('https://stripe.example/pay');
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
      expect(text('billing-chip')).toBe('Pausadodesde 22/12/2026');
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

    it('pago com a página aberta: confirma no topo, com o recibo', () => {
      const { fixture, text, click } = render(owing(), { status: 'PAST_DUE' });
      current.set(summary());
      (fixture.componentInstance as unknown as { refreshSummary(): void }).refreshSummary();
      fixture.detectChanges();
      expect(text('stage-title')).toBe('Pagamento confirmado.');
      expect(text('stage-amount')).toBe('R$ 149,90');
      click('hero-receipt');
      expect(openExternal).toHaveBeenCalledWith('https://stripe.example/in_1');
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
      });

    it('grátis, sem pagar nem trocar: só o uso e o contato', () => {
      const { text, q } = render(partner(null));
      expect(text('stage-plan')).toBe('Scale');
      expect(text('stage-title')).toBe('Grátis, sem cobrança.');
      expect(text('stage-seats')).toBe('34 de 90 carros56 vagas livres');
      expect(q('partner-contact-link')).not.toBeNull();
      expect(q('billing-plans')).toBeNull();
      expect(q('row-card')).toBeNull();
    });

    it('com data de fim: avisa e libera a escolha de plano', () => {
      const { text, q } = render(partner('2026-12-31'));
      expect(text('stage-title')).toBe('Sua parceria termina em 31/12.');
      expect(q('billing-plans')).not.toBeNull();
      expect(q('partner-contact-link')).toBeNull();
    });
  });
});
