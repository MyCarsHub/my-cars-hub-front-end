import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { AdminBilling, formatBillingDate, formatBillingDateTime, issueWindowRange } from './admin-billing';
import { AdminBillingService } from '../admin-billing.service';
import { NotificationService } from '../../../services/notification.service';
import { ApiErrorService } from '../../../services/api-error.service';
import type {
  AdminBillingIssue,
  AdminMrrBreakdown,
  AdminSubscriptionListItem,
  BillingIssueWindow,
} from '../../../types/admin-billing.types';

const SUBSCRIPTION: AdminSubscriptionListItem = {
  id: 'sub-1',
  companyId: 'cmp-1',
  companyName: 'Locadora Alfa',
  companyStatus: 'ACTIVE',
  planCode: 'PRO_MONTHLY_STRIPE',
  planName: 'PRO',
  planPeriod: 'MONTHLY',
  status: 'PAST_DUE',
  billingCycle: 'MONTHLY',
  // MAIÚSCULO aqui, minúsculo em byPlan — a divergência que a tela normaliza.
  gateway: 'STRIPE',
  externalIdMasked: 'sub_****9F2',
  trialEndsAt: null,
  currentPeriodStart: '2026-07-01',
  currentPeriodEnd: '2026-07-31',
  nextBillingAt: '2026-08-01',
  cancelAtPeriodEnd: false,
  pastDueSince: '2026-07-02',
  monthlyPriceCents: 19900,
  createdAt: '2026-01-10T09:00:00',
};

const MRR: AdminMrrBreakdown = {
  totalMrrCents: 59700,
  activeOnlyMrrCents: 39800,
  totalSubscriptions: 3,
  byPlan: [
    {
      planId: 'plan-1',
      planCode: 'PRO_MONTHLY_STRIPE',
      planName: 'PRO',
      planPeriod: 'MONTHLY',
      gateway: 'stripe',
      planPriceCents: 19900,
      subscriptionsTotal: 3,
      activeTotal: 2,
      trialingTotal: 1,
      pastDueTotal: 1,
      canceledTotal: 0,
      mrrCents: 59700,
      activeOnlyMrrCents: 39800,
    },
  ],
};

/** Provedor não informou o valor: `amountCents` nulo. */
const ISSUE_NO_AMOUNT: AdminBillingIssue = {
  kind: 'RECONCILIATION_PENDING',
  reason: 'PLAN_MISMATCH',
  subscriptionId: '11111111-2222-3333-4444-555566667777',
  companyId: 'cmp-2',
  companyName: 'Locadora Beta',
  planCode: 'PRO_MONTHLY_STRIPE',
  planName: 'PRO',
  gateway: 'stripe',
  externalIdMasked: 'sub_****1A0',
  amountCents: null,
  occurredAt: '2026-06-15T10:30:00',
};

const ISSUE_PAST_DUE: AdminBillingIssue = {
  kind: 'SUBSCRIPTION_PAST_DUE',
  reason: null,
  subscriptionId: 'sub-1',
  companyId: 'cmp-1',
  companyName: 'Locadora Alfa',
  planCode: 'PRO_MONTHLY_STRIPE',
  planName: 'PRO',
  gateway: 'STRIPE',
  externalIdMasked: 'sub_****9F2',
  amountCents: 19900,
  occurredAt: '2026-07-02T08:00:00',
};

interface BillingHarness {
  setStatusFilter: (v: string) => void;
  setIssueWindow: (d: BillingIssueWindow) => void;
  nextSubscriptions: () => void;
}

/** As pílulas de situação da lista de assinaturas (o último grupo da página). */
function statusPills(root: HTMLElement): HTMLButtonElement[] {
  const groups = root.querySelectorAll('[data-testid="subscriptions-card"] [role="radiogroup"]');
  return Array.from(groups[groups.length - 1]?.querySelectorAll('button') ?? []) as HTMLButtonElement[];
}

describe('AdminBilling', () => {
  let loadSubscriptions: ReturnType<typeof vi.fn>;
  let loadStatuses: ReturnType<typeof vi.fn>;
  let loadMrr: ReturnType<typeof vi.fn>;
  let loadIssues: ReturnType<typeof vi.fn>;
  let notifyError: ReturnType<typeof vi.fn>;

  const subscriptions = signal<AdminSubscriptionListItem[]>([]);
  const subscriptionsTotal = signal(0);
  const statuses = signal<string[]>([]);
  const mrr = signal<AdminMrrBreakdown | null>(null);
  const issues = signal<AdminBillingIssue[]>([]);
  const issuesTotal = signal(0);

  function configure(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminBilling],
      providers: [
        provideRouter([]),
        ApiErrorService,
        {
          provide: AdminBillingService,
          useValue: {
            subscriptions,
            subscriptionsTotal,
            subscriptionsLoading: signal(false),
            statuses,
            mrr,
            mrrLoading: signal(false),
            issues,
            issuesTotal,
            issuesLoading: signal(false),
            loadSubscriptions,
            loadStatuses,
            loadMrr,
            loadIssues,
          },
        },
        {
          provide: NotificationService,
          useValue: {
            error: notifyError,
            success: vi.fn(),
            warning: vi.fn(),
            info: vi.fn(),
            push: vi.fn(),
          },
        },
      ],
    });
  }

  function harness(fixture: { componentInstance: unknown }): BillingHarness {
    return fixture.componentInstance as BillingHarness;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    subscriptions.set([]);
    subscriptionsTotal.set(0);
    statuses.set([]);
    // O serviço real popula o sinal no `tap`; o dublê precisa fazer o mesmo.
    mrr.set(MRR);
    issues.set([]);
    issuesTotal.set(0);
    loadSubscriptions = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 20, total: 0 }));
    loadStatuses = vi.fn().mockReturnValue(of([]));
    loadMrr = vi.fn().mockReturnValue(of(MRR));
    loadIssues = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 20, total: 0 }));
    notifyError = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lista assinaturas paginadas com empresa, plano, status e valor em BRL', () => {
    subscriptions.set([SUBSCRIPTION]);
    subscriptionsTotal.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Locadora Alfa');
    expect(text).toContain('Pro');
    expect(text).toContain('Mensal');
    // Nem o nome em caixa alta do banco nem o código do plano vazam (visual 18/11).
    expect(text).not.toContain('PRO_MONTHLY_STRIPE');
    expect(text).not.toMatch(/PRO/);
    // Centavos viram BRL; o enum cru não vaza na UI.
    expect(text).toContain('R$');
    expect(text).toContain('199,00');
    expect(text).toContain('Atrasada');
    expect(text).not.toContain('PAST_DUE');
    expect(loadSubscriptions).toHaveBeenCalled();
    expect(loadIssues).toHaveBeenCalled();
    expect(loadMrr).toHaveBeenCalled();
  });

  it('mostra o drilldown de MRR por plano com totais e valores em BRL', () => {
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('597,00');
    expect(text).toContain('398,00');
    expect(text).toContain('Composição por plano');
    const plans = (fixture.nativeElement.querySelector('[data-testid="mrr-plans"]')?.textContent ?? '').replace(/\s+/g, ' ');
    expect(plans).toContain('Pro Mensal');
    expect(plans).not.toContain('PRO_MONTHLY_STRIPE');
  });

  it('normaliza o casing divergente de gateway entre assinaturas e byPlan', () => {
    subscriptions.set([SUBSCRIPTION]);
    subscriptionsTotal.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    // A mesma marca não pode aparecer de dois jeitos na mesma tela.
    expect(text).toContain('Stripe');
    expect(text).not.toContain('STRIPE');
    expect(text).not.toContain('stripe');
  });

  it('popula o filtro de status a partir do endpoint, sem hardcode', () => {
    statuses.set(['ACTIVE', 'PAST_DUE']);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    expect(loadStatuses).toHaveBeenCalled();
    // Pílulas de situação (padrão de lista), não `<select>` nativo.
    expect(fixture.nativeElement.querySelector('select')).toBeNull();
    const labels = statusPills(fixture.nativeElement).map((b) => b.textContent?.trim());
    expect(labels).toEqual(['Todas', 'Ativa', 'Atrasada']);

    // O rótulo é pt-BR, mas a busca leva o enum cru.
    loadSubscriptions.mockClear();
    statusPills(fixture.nativeElement)
      .find((b) => b.textContent?.trim() === 'Atrasada')!
      .click();
    fixture.detectChanges();
    const args = loadSubscriptions.mock.calls[loadSubscriptions.mock.calls.length - 1][0];
    expect(args).toMatchObject({ status: 'PAST_DUE', page: 0 });
  });

  it('refaz a busca com o status cru e volta para a primeira página', () => {
    subscriptions.set([SUBSCRIPTION]);
    subscriptionsTotal.set(60);
    statuses.set(['PAST_DUE']);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();
    harness(fixture).nextSubscriptions();
    fixture.detectChanges();
    loadSubscriptions.mockClear();

    harness(fixture).setStatusFilter('PAST_DUE');
    fixture.detectChanges();

    const args = loadSubscriptions.mock.calls[loadSubscriptions.mock.calls.length - 1][0];
    // O filtro manda o nome do enum cru — traduzir aqui daria 400 no backend.
    expect(args).toMatchObject({ status: 'PAST_DUE', page: 0, size: 20 });
  });

  it('troca a janela de problemas e refaz a busca com os dias escolhidos', () => {
    issues.set([ISSUE_PAST_DUE]);
    issuesTotal.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();
    expect(loadIssues.mock.calls[0][0]).toMatchObject({ days: 30, page: 0 });
    loadIssues.mockClear();

    harness(fixture).setIssueWindow(90);
    fixture.detectChanges();
    expect(loadIssues.mock.calls[loadIssues.mock.calls.length - 1][0]).toMatchObject({ days: 90 });

    loadIssues.mockClear();
    harness(fixture).setIssueWindow(365);
    fixture.detectChanges();
    expect(loadIssues.mock.calls[loadIssues.mock.calls.length - 1][0]).toMatchObject({ days: 365 });

    // As três janelas precisam estar disponíveis: só 30 esconde problema antigo.
    const buttons: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ).map((b) => (b as HTMLButtonElement).textContent?.trim() ?? '');
    expect(buttons).toContain('30 dias');
    expect(buttons).toContain('90 dias');
    expect(buttons).toContain('365 dias');
  });

  it('avisa que a janela filtra pelo início do problema, não pela atividade', () => {
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('COMEÇOU');
    expect(text).toContain('amplie a janela');
  });

  it('não renderiza R$ 0,00 quando o provedor não informou o valor', () => {
    issues.set([ISSUE_NO_AMOUNT]);
    issuesTotal.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Valor não informado');
    expect(text).not.toContain('R$ 0,00');
    // Razão e orientação chegam traduzidas, não como enum cru.
    expect(text).toContain('Plano da assinatura diverge do plano cobrado');
    expect(text).not.toContain('PLAN_MISMATCH');
    expect(text).toContain('Reconciliação pendente');
  });

  it('mostra R$ 0,00 quando o valor é zero de verdade', () => {
    // `ZERO_AMOUNT_PAID_PLAN` é exatamente o caso em que zero é o dado real —
    // e a segunda razão que a V35 (`billing_reconciliations`) produz hoje.
    issues.set([{ ...ISSUE_NO_AMOUNT, reason: 'ZERO_AMOUNT_PAID_PLAN', amountCents: 0 }]);
    issuesTotal.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('0,00');
    expect(text).not.toContain('Valor não informado');
    expect(text).toContain('Pagamento registrado com valor zero em um plano pago');
    expect(text).not.toContain('ZERO_AMOUNT_PAID_PLAN');
  });

  it('fatura paga depois do fim da assinatura aparece em português', () => {
    issues.set([{ ...ISSUE_NO_AMOUNT, reason: 'PAID_AFTER_CANCEL', amountCents: 2490 }]);
    issuesTotal.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Fatura paga depois do fim da assinatura');
    expect(text).toContain('Escolha entre devolver o acesso e estornar o valor');
    expect(text).not.toMatch(/paid after cancel/i);
  });

  /** FIX-1107: every `REASON_*` of `BillingReconciliationRepository` and `StripeInvoicePix`, never the raw code. */
  it.each([
    ['SUPERSEDED_CANCEL_FAILED', 'Assinatura anterior não cancelada no gateway'],
    ['AMOUNT_MISMATCH', 'Valor pago diferente do preço do plano'],
    ['PERIOD_DID_NOT_ADVANCE', 'Pagamento confirmado, mas o período não avançou'],
    ['AMOUNT_UNVERIFIABLE', 'Não deu para conferir o valor pago'],
    ['PLAN_CHANGE_NOT_APPLIED', 'Troca de plano aceita no gateway e não registrada aqui'],
    ['PAID_CHECKOUT_WITHOUT_PENDING', 'Pagamento sem contratação em aberto'],
    ['PAID_PLAN_DIFFERS', 'Renovação paga por um plano diferente do registrado'],
    ['SCHEDULED_CHANGE_NOT_APPLIED', 'Renovação paga sem a troca de plano agendada'],
    ['REPLACED_INVOICE_VOID_FAILED', 'Fatura da assinatura substituída não foi anulada'],
    ['PROVIDER_CHANGE_FAILED', 'O gateway recusou a mudança na assinatura'],
    ['REPLACED_INVOICE_PAID', 'Fatura da assinatura substituída foi paga'],
    ['PIX_DOUBLE_PAYMENT_REFUNDED', 'O cliente pagou a mesma fatura duas vezes'],
    ['PIX_INVOICE_NOT_PAYABLE_REFUNDED', 'Pix pago em uma fatura que não estava mais em aberto'],
    ['PIX_AMOUNT_MISMATCH_REFUNDED', 'O valor da fatura mudou depois que o Pix foi gerado'],
    ['PIX_SETTLE_FAILED', 'Pix pago, mas a fatura ou a assinatura não foi atualizada'],
    ['PIX_REFUND_FAILED', 'A devolução do Pix falhou. Devolva o valor à mão'],
    ['PIX_DISPUTE', 'O cliente contestou o Pix no banco dele e não dá para recorrer'],
    ['PIX_LEGACY_ACCOUNT_NOT_SETTLED', 'Pix pago na conta antiga do Stripe'],
  ])('%s aparece em português', (reason, label) => {
    issues.set([{ ...ISSUE_NO_AMOUNT, reason }]);
    issuesTotal.set(1);
    configure();
    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain(label);
    expect(text).not.toContain(reason.charAt(0) + reason.slice(1).replace(/_/g, ' ').toLowerCase());
  });

  it('mostra o estado vazio de problemas sem sugerir que está tudo em dia', () => {
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Nenhum problema de cobrança iniciado nos últimos 30 dias.');
    expect(text).toContain('Isso não descarta problemas mais antigos ainda em aberto');
  });

  it('mostra o estado vazio de assinaturas e muda o texto quando há filtro', () => {
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Nenhuma assinatura cadastrada ainda.');

    harness(fixture).setStatusFilter('ACTIVE');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Nenhuma assinatura com esse status.');
  });

  it('padrão: título "Assinaturas", KPIs com centavos e listas sem linhas nem caixa alta', () => {
    subscriptions.set([SUBSCRIPTION]);
    subscriptionsTotal.set(1);
    issues.set([ISSUE_PAST_DUE]);
    issuesTotal.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const nbsp = (t: string | null | undefined) => (t ?? '').replace(/ /g, ' ');

    expect(el.textContent).toContain('Assinaturas');
    expect(el.textContent).not.toContain('Billing');
    expect(nbsp(el.querySelector('[data-testid="kpi-mrr-total"] [data-kpi-value]')?.textContent)).toContain(
      'R$ 597,00',
    );
    expect(nbsp(el.querySelector('[data-testid="kpi-mrr-active"] [data-kpi-value]')?.textContent)).toContain(
      'R$ 398,00',
    );
    for (const th of Array.from(el.querySelectorAll('th'))) {
      expect(th.className).not.toContain('uppercase');
    }
    expect(el.innerHTML).not.toMatch(/border-b|divide-/);
    // Situação no chip padrão, com o tom da marca (âmbar para atrasada).
    const chip = Array.from(el.querySelectorAll('[data-testid="subscriptions"] [data-card] app-status-chip')).find(
      (c) => c.textContent?.trim() === 'Atrasada',
    ) as HTMLElement;
    expect(chip.className).toContain('bg-amber-100');
  });

  it('problema de cobrança: início em Brasília e a razão em português', () => {
    // 01:30 UTC de 19/11 = 22:30 de 18/11 em Brasília (zona do servidor sem sufixo).
    issues.set([{ ...ISSUE_PAST_DUE, reason: 'PAST_DUE', occurredAt: '2026-11-19T01:30:00' }]);
    issuesTotal.set(1);
    configure();
    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const list: HTMLElement = fixture.nativeElement.querySelector('[data-testid="billing-issues"]');
    const text = (list.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('18/11/2026 às 22:30');
    expect(text).not.toContain('19/11/2026');
    expect(text).toContain('Pagamento do ciclo em atraso');
    expect(text).not.toContain('Past due');
  });

  it('a janela de problemas recalcula "hoje": tela aberta de um dia para o outro', () => {
    vi.setSystemTime(new Date('2026-11-18T15:00:00Z'));
    configure();
    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as { windowRangeText: () => string | null };
    expect(cmp.windowRangeText()).toBe('19/10/2026 a 18/11/2026');
    // 03:30 UTC de 19/11 = 00:30 de 19/11 em Brasília.
    vi.setSystemTime(new Date('2026-11-19T03:30:00Z'));
    expect(cmp.windowRangeText()).toBe('20/10/2026 a 19/11/2026');
  });

  it('a janela de problemas mostra o intervalo em datas', () => {
    configure();
    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();
    const text = fixture.nativeElement.querySelector('[data-testid="window-range"]')?.textContent ?? '';
    expect(text).toMatch(/Problemas iniciados de \d{2}\/\d{2}\/\d{4} a \d{2}\/\d{2}\/\d{4}/);
  });

  it('o vazio de problemas oferece ampliar a janela', () => {
    configure();
    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();
    loadIssues.mockClear();
    (fixture.nativeElement.querySelector('[data-testid="widen-window"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(loadIssues.mock.calls[loadIssues.mock.calls.length - 1][0]).toMatchObject({ days: 90, page: 0 });
  });

  it('mantém a tela viva quando o status inválido devolve 400', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: { message: 'Status de assinatura desconhecido: FOO.' },
    });
    loadSubscriptions.mockReturnValue(throwError(() => error));
    issues.set([ISSUE_PAST_DUE]);
    issuesTotal.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminBilling);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('app-alert-banner');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Status de assinatura desconhecido: FOO.');
    expect(banner?.querySelector('[role="alert"]')).not.toBeNull();

    // MRR e problemas seguem renderizados — o 400 é local ao bloco de assinaturas.
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Composição por plano');
    expect(text).toContain('Assinatura vencida');
    // O filtro continua utilizável para desfazer a escolha inválida.
    expect(statusPills(fixture.nativeElement).length).toBeGreaterThan(0);

    // Erro reivindicado pela tela: nada de toast por cima do banner.
    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
  });
});

describe('datas de Assinaturas', () => {
  it('data pura não passa por fuso (meia-noite UTC não vira o dia anterior)', () => {
    expect(formatBillingDate('2026-08-01')).toBe('01/08/2026');
    expect(formatBillingDate(null)).toBe('—');
    expect(formatBillingDate('lixo')).toBe('—');
  });

  it('instante do servidor (UTC sem sufixo) sai no dia e na hora de Brasília', () => {
    // 02:00 UTC de 13/12 ainda é 12/12 em Brasília: a próxima cobrança não pula um dia.
    expect(formatBillingDate('2026-12-13T02:00:00')).toBe('12/12/2026');
    expect(formatBillingDate('2026-12-13T02:00:00Z')).toBe('12/12/2026');
    expect(formatBillingDateTime('2026-11-12T17:08:00')).toBe('12/11/2026 às 14:08');
    expect(formatBillingDateTime(null)).toBe('—');
    expect(formatBillingDateTime('lixo')).toBe('—');
  });

  it('a janela vai de hoje menos N dias até hoje, como o servidor', () => {
    expect(issueWindowRange(30, '2026-11-18')).toEqual({ from: '2026-10-19', to: '2026-11-18' });
    expect(issueWindowRange(365, '2026-11-18')).toEqual({ from: '2025-11-18', to: '2026-11-18' });
  });
});
