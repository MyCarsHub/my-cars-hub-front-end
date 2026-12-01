import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../../environments/environment';
import { NotificationService } from '../../../services/notification.service';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { API_INTERCEPTORS } from '../../../services/api-interceptors';
import { TenantResetRegistry } from '../../../services/tenant-reset.registry';
import { AsaasIntegration } from './asaas-integration';
import type { AsaasIntegrationStatus, AsaasOverview } from './asaas-integration.types';
import { checkAsaasKey } from './asaas-integration.view';
import { deriveAsaasViewer, isImpersonationToken } from './asaas-integration.viewer';

const BASE = `${environment.apiUrl}/companies/current/integrations/asaas`;
const OVERVIEW = `${BASE}/overview`;
const PROD_KEY = '$aact_prod_000000000000000000000000000000';
const TEST_KEY = '$aact_hmlg_000000000000000000000000000000';

/** JWT só com o payload que a tela lê (a assinatura não é conferida no navegador). */
function jwt(payload: Record<string, unknown>): string {
  const enc = (o: unknown) =>
    btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${enc({ alg: 'HS256' })}.${enc({ exp: Math.floor(Date.now() / 1000) + 3600, ...payload })}.sig`;
}
const OWNER_TOKEN = jwt({ system_role: 'USER', role: 'OWNER' });
const ADMIN_TOKEN = jwt({ system_role: 'PLATFORM_ADMIN' });
const SUPPORT_TOKEN = jwt({ system_role: 'USER', impersonation: true });

const CONNECTED: AsaasIntegrationStatus = {
  connected: true,
  environment: 'PRODUCTION',
  connectedAt: '2026-11-20T12:00:00',
  lastVerifiedAt: '2026-11-25T12:00:00',
  webhookAutoConfigured: true,
  webhookStatus: 'REGISTERED',
  webhookFailureReason: null,
};

const CONNECTED_ADMIN: AsaasIntegrationStatus = {
  ...CONNECTED,
  activeEnvironment: 'PRODUCTION',
  environments: [
    {
      environment: 'PRODUCTION',
      active: true,
      connectedAt: '2026-11-25T09:00:00',
      lastVerifiedAt: null,
      webhookAutoConfigured: true,
      webhookStatus: 'REGISTERED',
      webhookFailureReason: null,
    },
    {
      environment: 'SANDBOX',
      active: false,
      connectedAt: '2026-11-20T09:00:00',
      lastVerifiedAt: null,
      webhookAutoConfigured: true,
      webhookStatus: 'REGISTERED',
      webhookFailureReason: null,
    },
  ],
};

const BROKEN: AsaasIntegrationStatus = {
  ...CONNECTED,
  webhookAutoConfigured: false,
  webhookStatus: 'FAILED',
  webhookFailureReason: 'URL inválida',
};

const NOT_CONNECTED: AsaasIntegrationStatus = {
  connected: false,
  environment: null,
  connectedAt: null,
  lastVerifiedAt: null,
  webhookAutoConfigured: false,
  webhookStatus: 'NOT_CONNECTED',
  webhookFailureReason: null,
};

const FULL: AsaasOverview = {
  asaas: {
    accountName: 'Mycarshub Locações',
    cpfCnpjMasked: '••.•••.•••/0001-23',
    balanceCents: 128450,
    fees: { pixFixedCents: 199, boletoFixedCents: 199, cardPercent: 2.99, cardFixedCents: 49 },
  },
  asaasError: null,
  month: {
    sentCount: 12,
    sentCents: 580000,
    paidCount: 5,
    paidCents: 215000,
    overdueCount: 1,
    overdueCents: 65000,
    autoSettledCount: 5,
    // o backend não guarda o netValue do Asaas: sempre null hoje
    feesPaidCents: null,
  },
  lastPaymentNoticeAt: '2026-11-23T11:22:00',
  awaitingSettlementCount: 0,
  openCharges: { charges: 0, rentals: 0 },
  recentReceipts: [
    {
      paidAt: '2026-11-19',
      driverName: 'Rafael Souza',
      plate: 'TES2T02',
      chargeLabel: 'Semana 3',
      method: null, // nunca guardado
      amountCents: 65000,
      rentalId: '33333333-3333-3333-3333-333333333333',
    },
  ],
};

describe('AsaasIntegration', () => {
  let fixture: ComponentFixture<AsaasIntegration>;
  let http: HttpTestingController;

  async function open(
    token: string,
    status: AsaasIntegrationStatus,
    overview?: AsaasOverview,
    queryParams?: Record<string, string>,
  ): Promise<void> {
    sessionStorage.setItem('token', token);
    TestBed.configureTestingModule({
      imports: [AsaasIntegration],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        ...(queryParams
          ? [{ provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } } }]
          : []),
      ],
    });
    fixture = TestBed.createComponent(AsaasIntegration);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne({ method: 'GET', url: BASE }).flush(status);
    if (overview) http.expectOne(OVERVIEW).flush(overview);
    await settle();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends Element = HTMLElement>(testId: string): T | null =>
    host().querySelector<T>(`[data-testid="${testId}"]`);
  const text = (el: Element | null = host()): string =>
    (el?.textContent ?? '').replace(/\s+/g, ' ');
  const toasts = () =>
    TestBed.inject(NotificationService)
      .notifications()
      .map((n) => ({ kind: n.kind, message: n.message }));

  async function typeKey(value: string): Promise<void> {
    const input = q<HTMLInputElement>('asaas-key')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }

  /** A folha sai com animação (BOTTOM_SHEET_LEAVE_MS) e só então avisa que fechou. */
  async function sheetGone(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 260));
    await settle();
    expect(q('asaas-switch-confirm')).toBeNull();
  }

  beforeEach(() => sessionStorage.clear());

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  // ------------------------------------------------------------------ quatro estados
  describe('estados da página', () => {
    it('carregando: esqueleto enquanto o status não chega', () => {
      sessionStorage.setItem('token', OWNER_TOKEN);
      TestBed.configureTestingModule({
        imports: [AsaasIntegration],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      fixture = TestBed.createComponent(AsaasIntegration);
      http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      expect(q('asaas-loading')).not.toBeNull();
      http.expectOne(BASE).flush(NOT_CONNECTED);
    });

    it('erro: mostra a falha com "Tentar de novo", que pede o status outra vez', async () => {
      sessionStorage.setItem('token', OWNER_TOKEN);
      TestBed.configureTestingModule({
        imports: [AsaasIntegration],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      fixture = TestBed.createComponent(AsaasIntegration);
      http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      http.expectOne(BASE).flush('boom', { status: 500, statusText: 'Server Error' });
      await settle();
      expect(q('asaas-load-error')).not.toBeNull();

      q<HTMLButtonElement>('asaas-retry')!.click();
      await settle();
      http.expectOne(BASE).flush(CONNECTED);
      http.expectOne(OVERVIEW).flush(FULL);
      await settle();
      expect(q('asaas-load-error')).toBeNull();
      expect(q('asaas-flow')).not.toBeNull();
    });

    it('vazio (não ligado): a esteira de 4 passos com o campo, sem pedir o overview', async () => {
      await open(OWNER_TOKEN, NOT_CONNECTED);
      expect(text()).toContain('Ligar em 4 passos');
      expect(q('asaas-key')).not.toBeNull();
      expect(text(q('asaas-chip'))).toContain('Desligado');
      expect(q('asaas-menu')).toBeNull();
    });

    it('dados: saldo em mono, caminho do dinheiro, recebimentos e taxas', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      expect(text(q('asaas-chip'))).toContain('Ligado');
      expect(text(q('asaas-balance-amount'))).toContain('1.284');
      expect(text(q('asaas-balance-amount'))).toContain(',50');
      expect(text(q('asaas-account'))).toContain('Mycarshub Locações');
      const flow = text(q('asaas-flow'));
      expect(flow).toContain('Cobrança enviada');
      expect(flow).toContain('R$ 5.800,00');
      expect(flow).toContain('5 pagas · 1 atrasada');
      expect(flow).toContain('Asaas avisou');
      expect(flow).toContain('5 cobranças');
      expect(host().querySelectorAll('[data-testid="asaas-receipt"]').length).toBe(1);
      expect(text(q('asaas-fees'))).toContain('2,99% + R$ 0,49');
      // feesPaidCents null (sempre, hoje): a linha "Pagas em …" não aparece
      expect(q('asaas-fees-paid')).toBeNull();
      expect(text()).not.toContain('Pagas em');
    });

    it('recebimentos: sem forma de pagamento (nunca guardada) e o link leva ao aluguel pelo UUID', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      const headers = Array.from(host().querySelectorAll('.tbl th')).map((th) => text(th).trim());
      expect(headers).toEqual(['Carro', 'Motorista', 'Cobrança', 'Pago', 'Valor']);
      expect(text(q('asaas-receipts'))).not.toContain('Pix');
      expect(text()).not.toContain('Forma');
      const link = q<HTMLAnchorElement>('asaas-receipt')!;
      expect(link.getAttribute('href')).toBe('/alugueis/33333333-3333-3333-3333-333333333333');
    });

    it('sem acesso (402 no overview), pela cadeia REAL de interceptors: estado próprio, sem paywall, sem toast', async () => {
      // A cadeia de produção (auth, erro, impersonação…): é ela que poderia virar 402 em paywall.
      sessionStorage.setItem('token', OWNER_TOKEN);
      TestBed.configureTestingModule({
        imports: [AsaasIntegration],
        providers: [
          provideRouter([]),
          provideHttpClient(withInterceptors(API_INTERCEPTORS)),
          provideHttpClientTesting(),
        ],
      });
      const router = TestBed.inject(Router);
      const navigate = vi.spyOn(router, 'navigate');
      const navigateByUrl = vi.spyOn(router, 'navigateByUrl');
      fixture = TestBed.createComponent(AsaasIntegration);
      http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      // a cadeia real acrescenta `?ngsw-bypass=1`: casa pelo caminho
      const path = (u: string) => (r: { urlWithParams: string }) =>
        r.urlWithParams.split('?')[0] === u;
      http.expectOne(path(BASE)).flush(CONNECTED);
      await settle();
      const req = http.expectOne(path(OVERVIEW));
      expect(req.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
      req.flush({ message: 'Sem acesso' }, { status: 402, statusText: 'Payment Required' });
      await settle();
      // além da rede de segurança de 4xx (250 ms) do ApiErrorService
      await new Promise((resolve) => setTimeout(resolve, 300));
      await settle();
      expect(q('asaas-denied')).not.toBeNull();
      expect(text(q('asaas-denied'))).toContain('não está disponível para você agora');
      expect(text(q('asaas-denied'))).not.toContain('Só o dono');
      expect(toasts()).toEqual([]);
      expect(navigate).not.toHaveBeenCalled();
      expect(navigateByUrl).not.toHaveBeenCalled();
      expect(q('asaas-flow')).toBeNull();
      expect(q('asaas-menu')).toBeNull();
    });

    it('sem acesso (402 no status): mesmo estado, e não o de erro com "Tentar de novo"', async () => {
      sessionStorage.setItem('token', OWNER_TOKEN);
      TestBed.configureTestingModule({
        imports: [AsaasIntegration],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      fixture = TestBed.createComponent(AsaasIntegration);
      http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      http.expectOne(BASE).flush({ message: 'x' }, { status: 402, statusText: 'Payment Required' });
      await settle();
      expect(q('asaas-denied')).not.toBeNull();
      expect(q('asaas-load-error')).toBeNull();
    });

    it('recebimentos vazios: diz que ainda não há, sem lista nem tabela', async () => {
      await open(OWNER_TOKEN, CONNECTED, { ...FULL, recentReceipts: [] });
      expect(q('asaas-receipts-empty')).not.toBeNull();
      expect(host().querySelector('table')).toBeNull();
    });
  });

  // ------------------------------------------------------- prefixo da chave
  describe('conferência do prefixo da chave', () => {
    it('regra pura: produção serve para os dois; testes é erro para o dono e Testes para o admin', () => {
      expect(checkAsaasKey(PROD_KEY, false)).toMatchObject({
        ok: true,
        environment: 'PRODUCTION',
        tone: 'good',
      });
      expect(checkAsaasKey(PROD_KEY, true)).toMatchObject({ ok: true, environment: 'PRODUCTION' });
      expect(checkAsaasKey(TEST_KEY, false)).toMatchObject({
        ok: false,
        tone: 'bad',
        text: 'Essa é de testes. Gere a chave na sua conta de verdade.',
      });
      expect(checkAsaasKey(TEST_KEY, true)).toMatchObject({
        ok: true,
        environment: 'SANDBOX',
        tone: 'good',
      });
      expect(checkAsaasKey('$aact_prod_abc', false)).toMatchObject({ ok: false, tone: 'muted' });
      expect(checkAsaasKey('$aa', false)).toMatchObject({ ok: false, tone: 'muted' });
      expect(checkAsaasKey('sk_live_123', false)).toMatchObject({ ok: false, tone: 'bad' });
      expect(checkAsaasKey('', true)).toMatchObject({ ok: false, tone: 'muted' });
    });

    it('dono colando chave de testes: vê o erro e "Conectar" fica travado', async () => {
      await open(OWNER_TOKEN, NOT_CONNECTED);
      await typeKey(TEST_KEY);
      expect(text(q('asaas-key-check'))).toContain('Essa é de testes');
      expect(q<HTMLButtonElement>('asaas-connect')!.disabled).toBe(true);
    });

    it('dono com chave de produção: conecta PRODUCTION e então pede o overview', async () => {
      await open(OWNER_TOKEN, NOT_CONNECTED);
      await typeKey(PROD_KEY);
      expect(text(q('asaas-key-check'))).toContain('Chave de produção');
      q<HTMLButtonElement>('asaas-connect')!.click();
      const req = http.expectOne({ method: 'POST', url: BASE });
      expect(req.request.body).toEqual({ accessToken: PROD_KEY, environment: 'PRODUCTION' });
      req.flush(CONNECTED);
      http.expectOne(OVERVIEW).flush(FULL);
      await settle();
      expect(toasts().some((t) => t.kind === 'success')).toBe(true);
      expect(q('asaas-flow')).not.toBeNull();
    });

    it('admin colando chave de testes: aceita e conecta como SANDBOX', async () => {
      await open(ADMIN_TOKEN, NOT_CONNECTED);
      await typeKey(TEST_KEY);
      expect(text(q('asaas-key-check'))).toContain('Fica guardada como Testes');
      q<HTMLButtonElement>('asaas-connect')!.click();
      const req = http.expectOne({ method: 'POST', url: BASE });
      expect(req.request.body.environment).toBe('SANDBOX');
      req.flush({
        ...CONNECTED,
        environment: 'SANDBOX',
        activeEnvironment: 'SANDBOX',
        environments: [],
      });
      http.expectOne(OVERVIEW).flush(FULL);
      await settle();
    });

    it('sessão "ver como empresa": o claim de impersonação vem antes do papel — vê como dono', async () => {
      expect(isImpersonationToken(SUPPORT_TOKEN)).toBe(true);
      expect(isImpersonationToken(OWNER_TOKEN)).toBe(false);
      expect(isImpersonationToken('lixo')).toBe(false);
      expect(deriveAsaasViewer(SUPPORT_TOKEN, () => true)).toBe('support');
      expect(deriveAsaasViewer(ADMIN_TOKEN, () => true)).toBe('admin');
      expect(deriveAsaasViewer(OWNER_TOKEN, () => false)).toBe('owner');

      // a sessão de suporte é só leitura: nem chega a ter o campo (ver o bloco abaixo)
      await open(SUPPORT_TOKEN, NOT_CONNECTED);
      expect(q('asaas-key')).toBeNull();
    });
  });

  // ------------------------------------------------ troca de contexto (C1)
  describe('troca de contexto: nada da empresa anterior fica na tela', () => {
    it('logout e login de outra empresa: carregando até a resposta nova; falha vira erro, sem o saldo antigo', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      expect(text(q('asaas-balance-amount'))).toContain('1.284');
      fixture.destroy();

      // logout / troca de empresa: SessionService.clear() e o LayoutStore rodam este registro
      TestBed.inject(TenantResetRegistry).run();
      sessionStorage.setItem(
        'token',
        jwt({ system_role: 'USER', role: 'OWNER', companyId: 'empresa-b' }),
      );
      fixture = TestBed.createComponent(AsaasIntegration);
      fixture.detectChanges();
      expect(q('asaas-loading')).not.toBeNull();
      expect(text()).not.toContain('1.284');
      expect(text()).not.toContain('Mycarshub Locações');

      http.expectOne(BASE).flush('x', { status: 500, statusText: 'Server Error' });
      await settle();
      expect(q('asaas-load-error')).not.toBeNull();
      expect(text()).not.toContain('1.284');
      expect(text()).not.toContain('Rafael Souza');
    });

    it('resposta atrasada da empresa anterior chega depois do reset: é descartada', async () => {
      sessionStorage.setItem('token', OWNER_TOKEN);
      TestBed.configureTestingModule({
        imports: [AsaasIntegration],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      fixture = TestBed.createComponent(AsaasIntegration);
      http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      http.expectOne(BASE).flush(CONNECTED);
      const lateOverview = http.expectOne(OVERVIEW);

      TestBed.inject(TenantResetRegistry).run();
      lateOverview.flush(FULL);
      await settle();
      expect(q('asaas-balance-amount')).toBeNull();
      expect(text()).not.toContain('Rafael Souza');
    });

    it('overview que falha depois de um bom limpa os números (nada velho fica)', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      q<HTMLButtonElement>('asaas-menu')!.click();
      await settle();
      q<HTMLButtonElement>('asaas-menu-test')!.click();
      http.expectOne(BASE).flush(CONNECTED);
      http.expectOne(OVERVIEW).flush('x', { status: 503, statusText: 'Unavailable' });
      await settle();
      expect(q('asaas-balance-amount')).toBeNull();
      expect(q('asaas-receipts')).toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 260));
    });
  });

  // ------------------------------------------- pagamentos esperando baixa (M2)
  describe('pagamentos confirmados sem baixa', () => {
    it('awaitingSettlementCount > 0: etapa 4 em aviso com "N esperando baixa", sem "Sozinha"', async () => {
      await open(OWNER_TOKEN, CONNECTED, { ...FULL, awaitingSettlementCount: 2 });
      const stop = host().querySelector('[data-step="settle"]')!;
      expect(stop.getAttribute('data-state')).toBe('warn');
      expect(text(stop)).toContain('2 esperando baixa');
      expect(stop.querySelector('small.warntxt')).not.toBeNull();
      expect(text(stop)).not.toContain('Sozinha');
    });
  });

  // ---------------------------------------------- testar a conexão (M3)
  describe('Testar a conexão', () => {
    async function runTest(overview: AsaasOverview): Promise<void> {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      q<HTMLButtonElement>('asaas-menu')!.click();
      await settle();
      q<HTMLButtonElement>('asaas-menu-test')!.click();
      http.expectOne(BASE).flush(CONNECTED);
      http.expectOne(OVERVIEW).flush(overview);
      await settle();
      await new Promise((resolve) => setTimeout(resolve, 260));
    }

    it('resposta completa: sucesso', async () => {
      await runTest(FULL);
      expect(toasts().map((t) => t.kind)).toEqual(['success']);
    });

    it('resposta parcial (asaasError preenchido, asaas presente): aviso, nunca sucesso', async () => {
      await runTest({
        ...FULL,
        asaas: { ...FULL.asaas!, balanceCents: null },
        asaasError: 'UNAVAILABLE',
      });
      expect(toasts().some((t) => t.kind === 'success')).toBe(false);
      expect(toasts().map((t) => t.message)).toEqual([
        'O Asaas respondeu só em parte. Tente de novo em instantes.',
      ]);
    });

    it('nada do Asaas (asaas=null): diz que não respondeu, não "só em parte"', async () => {
      await runTest({ ...FULL, asaas: null, asaasError: 'UNAVAILABLE' });
      expect(toasts().map((t) => t.message)).toEqual([
        'O Asaas não respondeu agora. Tente de novo em instantes.',
      ]);
    });

    it('servidor fora: a página NÃO vira estado de erro; só um aviso', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      q<HTMLButtonElement>('asaas-menu')!.click();
      await settle();
      q<HTMLButtonElement>('asaas-menu-test')!.click();
      http.expectOne(BASE).flush('x', { status: 500, statusText: 'Server Error' });
      http.expectOne(OVERVIEW).flush('x', { status: 503, statusText: 'Unavailable' });
      await settle();
      await new Promise((resolve) => setTimeout(resolve, 260));
      await settle();
      expect(q('asaas-load-error')).toBeNull();
      expect(q('asaas-flow')).not.toBeNull();
      expect(text(q('asaas-chip'))).toContain('Ligado');
      expect(toasts().map((t) => t.message)).toEqual([
        'Não deu para falar com o servidor agora. Tente de novo em instantes.',
      ]);
    });
  });

  // ------------------------------------------------ valor nunca corta
  it('valor grande (R$ 1.234.567,89): a coluna Valor cresce para caber; o nome cede', async () => {
    await open(OWNER_TOKEN, CONNECTED, {
      ...FULL,
      recentReceipts: [{ ...FULL.recentReceipts![0], amountCents: 123456789 }],
    });
    const th = host().querySelector<HTMLElement>('th.c-amt')!;
    const needed = Math.ceil('R$ 1.234.567,89'.length * 0.6 * 14.5) + 28;
    expect(parseFloat(th.style.width)).toBeGreaterThanOrEqual(needed);
    expect(text(host().querySelector('td.num'))).toContain('R$ 1.234.567,89');
    // no saldo, a fonte encolhe com os dígitos em vez de cortar
    expect(q('asaas-balance-amount')!.style.getPropertyValue('--amt-n')).toBe('5');
  });

  // ------------------------------------------------ data em UTC (L1)
  it('nota do ambiente: connectedAt em UTC vira o dia de Brasília (22:30 BRT não vira o dia seguinte)', async () => {
    await open(
      ADMIN_TOKEN,
      {
        ...CONNECTED_ADMIN,
        environments: CONNECTED_ADMIN.environments!.map((e) =>
          e.environment === 'SANDBOX' ? { ...e, connectedAt: '2026-11-21T01:30:00' } : e,
        ),
      },
      FULL,
    );
    expect(text(host().querySelector('.envnote'))).toContain('guardada desde 20/11');
  });

  // ------------------------------------------------- sessão "ver como empresa"
  describe('sessão "ver como empresa" (só leitura)', () => {
    it('ligado: vê como o dono, sem Religar, sem Ambiente; o ⋮ só tem o que relê', async () => {
      await open(
        SUPPORT_TOKEN,
        { ...BROKEN, activeEnvironment: 'SANDBOX', environments: [] },
        FULL,
      );
      expect(q('asaas-flow')).not.toBeNull();
      expect(q('asaas-webhook-failed')).not.toBeNull();
      expect(q('asaas-relink')).toBeNull();
      expect(q('asaas-environment')).toBeNull();

      q<HTMLButtonElement>('asaas-menu')!.click();
      await settle();
      expect(q('asaas-menu-test')).not.toBeNull();
      expect(q('asaas-menu-howto')).not.toBeNull();
      expect(q('asaas-menu-key')).toBeNull();
      expect(q('asaas-menu-disconnect')).toBeNull();
    });

    it('não ligado: os passos sem o campo nem Conectar, com "Só a empresa pode ligar o Asaas."', async () => {
      await open(SUPPORT_TOKEN, NOT_CONNECTED);
      expect(text()).toContain('Ligar em 4 passos');
      expect(q('asaas-key')).toBeNull();
      expect(q('asaas-connect')).toBeNull();
      expect(text(q('asaas-readonly-connect'))).toContain('Só a empresa pode ligar o Asaas.');
    });
  });

  // ------------------------------------------------------------ troca travada
  describe('troca de ambiente (admin)', () => {
    it('o dono não vê o card Ambiente', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      expect(q('asaas-environment')).toBeNull();
    });

    it('com cobrança aberta a chave trava: explica com os números e NÃO chama o PUT', async () => {
      await open(ADMIN_TOKEN, CONNECTED_ADMIN, {
        ...FULL,
        openCharges: { charges: 7, rentals: 3 },
      });
      expect(q('asaas-environment')).not.toBeNull();
      q<HTMLButtonElement>('asaas-env-test')!.click();
      await settle();
      const blocked = text(q('asaas-switch-blocked'));
      expect(blocked).toContain('7 cobranças abertas');
      expect(blocked).toContain('3 aluguéis');
      expect(blocked).toContain('Ver os aluguéis');
      http.expectNone({ method: 'PUT' });
      expect(q('asaas-switch-confirm')).toBeNull();
    });

    it('o 409 ASAAS_SWITCH_OPEN_CHARGES do servidor também vira o aviso de troca travada', async () => {
      await open(ADMIN_TOKEN, CONNECTED_ADMIN, FULL);
      q<HTMLButtonElement>('asaas-env-test')!.click();
      await settle();
      q<HTMLButtonElement>('asaas-switch-confirm')!.click();
      http
        .expectOne({ method: 'PUT', url: `${BASE}/active-environment` })
        .flush(
          { message: 'Há 1 cobrança aberta.', code: 'ASAAS_SWITCH_OPEN_CHARGES' },
          { status: 409, statusText: 'Conflict' },
        );
      http.expectOne(OVERVIEW).flush({ ...FULL, openCharges: { charges: 1, rentals: 1 } });
      await settle();
      expect(text(q('asaas-switch-blocked'))).toContain('Há 1 cobrança aberta.');
      await sheetGone();
    });

    it('sem cobrança aberta: confirma e troca para Testes (a faixa amarela é da casca)', async () => {
      await open(ADMIN_TOKEN, CONNECTED_ADMIN, FULL);
      expect(host().querySelector('.ign')!.getAttribute('data-env')).toBe('prod');
      q<HTMLButtonElement>('asaas-env-test')!.click();
      await settle();
      q<HTMLButtonElement>('asaas-switch-confirm')!.click();
      const req = http.expectOne({ method: 'PUT', url: `${BASE}/active-environment` });
      expect(req.request.body).toEqual({ environment: 'SANDBOX' });
      req.flush({ ...CONNECTED_ADMIN, environment: 'SANDBOX', activeEnvironment: 'SANDBOX' });
      http.expectOne(OVERVIEW).flush(FULL);
      await settle();
      expect(host().querySelector('.ign')!.getAttribute('data-env')).toBe('test');
      await sheetGone();
    });
  });

  // --------------------------------------------------------------- aviso parado
  describe('aviso parado (webhookStatus=FAILED)', () => {
    it('etapa 3 vermelha com "Religar" e o motivo do Asaas; etapa 4 parada', async () => {
      await open(OWNER_TOKEN, BROKEN, { ...FULL, awaitingSettlementCount: null });
      expect(text(q('asaas-chip'))).toContain('Aviso parado');
      const notice = host().querySelector('[data-step="notice"]')!;
      expect(notice.getAttribute('data-state')).toBe('bad');
      expect(text(notice)).toContain('desde 23/11');
      expect(q('asaas-relink')).not.toBeNull();
      const settle4 = host().querySelector('[data-step="settle"]')!;
      expect(settle4.getAttribute('data-state')).toBe('idle');
      expect(text(settle4)).toContain('Parada');
      // awaitingSettlementCount vem null com o webhook parado: a cópia não precisa de número
      expect(text(settle4)).toContain('espera o aviso voltar');
      expect(text(settle4.querySelector('small'))).not.toMatch(/\d/);
      expect(text(q('asaas-webhook-reason'))).toContain('URL inválida');
    });

    it('"Religar" chama POST /webhook; registrado, o caminho volta ao verde', async () => {
      await open(OWNER_TOKEN, BROKEN, FULL);
      q<HTMLButtonElement>('asaas-relink')!.click();
      await settle();
      expect(q<HTMLButtonElement>('asaas-relink')!.disabled).toBe(true);
      http.expectOne({ method: 'POST', url: `${BASE}/webhook` }).flush(CONNECTED);
      http.expectOne(OVERVIEW).flush(FULL);
      await settle();
      expect(q('asaas-webhook-failed')).toBeNull();
      expect(host().querySelector('[data-step="notice"]')!.getAttribute('data-state')).toBe('done');
    });

    it('recusado de novo (200 com FAILED): fica parado e diz que a nova tentativa falhou', async () => {
      await open(OWNER_TOKEN, BROKEN, FULL);
      q<HTMLButtonElement>('asaas-relink')!.click();
      http.expectOne(`${BASE}/webhook`).flush({ ...BROKEN, webhookFailureReason: 'Timeout' });
      await settle();
      expect(q('asaas-relink-failed')).not.toBeNull();
      expect(text(q('asaas-webhook-reason'))).toContain('Timeout');
      expect(toasts().some((t) => t.kind === 'success')).toBe(false);
    });

    it('backend antigo: sem webhookStatus, o booleano falso também acusa', async () => {
      await open(
        OWNER_TOKEN,
        { ...CONNECTED, webhookStatus: undefined, webhookAutoConfigured: false },
        FULL,
      );
      expect(q('asaas-webhook-failed')).not.toBeNull();
    });
  });

  // --------------------------------------------------------- Asaas fora do ar
  describe('Asaas indisponível (asaas=null)', () => {
    it('o card do saldo diz que não leu e oferece tentar de novo; o resto da página segue', async () => {
      await open(OWNER_TOKEN, CONNECTED, { ...FULL, asaas: null, asaasError: 'UNAVAILABLE' });
      expect(text(q('asaas-balance-failed'))).toContain('Não deu para ler o saldo agora');
      expect(q('asaas-balance-amount')).toBeNull();
      // o resto segue: caminho e recebimentos, que vêm do MyCarsHub
      expect(text(q('asaas-flow'))).toContain('R$ 5.800,00');
      expect(host().querySelectorAll('[data-testid="asaas-receipt"]').length).toBe(1);
      // taxas vêm do Asaas: o card some inteiro
      expect(q('asaas-fees')).toBeNull();

      q<HTMLButtonElement>('asaas-balance-retry')!.click();
      http.expectOne(OVERVIEW).flush(FULL);
      await settle();
      expect(q('asaas-balance-amount')).not.toBeNull();
    });

    it('só as taxas falharam (asaas com fees todos null): mantém o saldo e some só o card de taxas', async () => {
      await open(OWNER_TOKEN, CONNECTED, {
        ...FULL,
        asaas: {
          ...FULL.asaas!,
          fees: {
            pixFixedCents: null,
            boletoFixedCents: null,
            cardPercent: null,
            cardFixedCents: null,
          },
        },
      });
      expect(text(q('asaas-balance-amount'))).toContain('1.284');
      expect(q('asaas-balance-failed')).toBeNull();
      expect(q('asaas-fees')).toBeNull();
    });

    it('falha parcial (saldo null, nome presente, UNAVAILABLE): saldo com tentar de novo, nome e taxas ficam', async () => {
      await open(OWNER_TOKEN, CONNECTED, {
        ...FULL,
        asaas: { ...FULL.asaas!, balanceCents: null, cpfCnpjMasked: null },
        asaasError: 'UNAVAILABLE',
      });
      expect(text(q('asaas-balance-failed'))).toContain('Não deu para ler o saldo agora');
      expect(q('asaas-balance-retry')).not.toBeNull();
      expect(q('asaas-balance-amount')).toBeNull();
      // cada campo some sozinho: o nome veio, o documento não
      expect(text(q('asaas-account'))).toContain('Mycarshub Locações');
      expect(text(q('asaas-account'))).not.toContain('·');
      expect(text(q('asaas-fees'))).toContain('Pix');
    });

    it('falha parcial com saldo lido: mostra o saldo mesmo com asaasError=UNAVAILABLE', async () => {
      await open(OWNER_TOKEN, CONNECTED, {
        ...FULL,
        asaas: { ...FULL.asaas!, accountName: null, fees: null },
        asaasError: 'UNAVAILABLE',
      });
      expect(text(q('asaas-balance-amount'))).toContain('1.284');
      expect(text(q('asaas-account'))).toContain('/0001-23');
      expect(q('asaas-fees')).toBeNull();
    });

    it('chave recusada (UNAUTHORIZED): aponta para trocar a chave', async () => {
      await open(OWNER_TOKEN, CONNECTED, { ...FULL, asaas: null, asaasError: 'UNAUTHORIZED' });
      expect(text(q('asaas-balance'))).toContain('Troque a chave');
    });

    it('falha do próprio overview: o caminho continua (com o estado do webhook) e o saldo oferece tentar de novo', async () => {
      sessionStorage.setItem('token', OWNER_TOKEN);
      TestBed.configureTestingModule({
        imports: [AsaasIntegration],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      fixture = TestBed.createComponent(AsaasIntegration);
      http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      http.expectOne(BASE).flush(BROKEN);
      http.expectOne(OVERVIEW).flush('x', { status: 503, statusText: 'Unavailable' });
      await settle();
      expect(q('asaas-balance-retry')).not.toBeNull();
      expect(q('asaas-relink')).not.toBeNull();
      expect(q('asaas-receipts')).toBeNull();
    });
  });

  // -------------------------------------------------------- campos null somem
  describe('campos null somem', () => {
    it('sem feesPaidCents, sem taxas, sem conta, sem aviso nem pendências: nada inventado', async () => {
      await open(OWNER_TOKEN, BROKEN, {
        ...FULL,
        asaas: { accountName: null, cpfCnpjMasked: null, balanceCents: 1000, fees: null },
        month: { ...FULL.month!, feesPaidCents: null },
        lastPaymentNoticeAt: null,
        awaitingSettlementCount: null,
      });
      expect(q('asaas-fees')).toBeNull();
      expect(text()).not.toContain('Pagas em');
      expect(q('asaas-account')).toBeNull();
      expect(text(host().querySelector('[data-step="notice"]'))).not.toContain('desde');
      expect(text(host().querySelector('[data-step="settle"] small'))).not.toMatch(/\d/);
    });

    it('taxa parcial: só o que o Asaas informou aparece', async () => {
      await open(OWNER_TOKEN, CONNECTED, {
        ...FULL,
        asaas: {
          ...FULL.asaas!,
          fees: {
            pixFixedCents: 199,
            boletoFixedCents: null,
            cardPercent: 2.99,
            cardFixedCents: null,
          },
        },
      });
      expect(host().querySelector('[data-fee="pix"]')).not.toBeNull();
      expect(host().querySelector('[data-fee="barcode"]')).toBeNull();
      expect(text(host().querySelector('[data-fee="card"]'))).toContain('2,99%');
      expect(text(host().querySelector('[data-fee="card"]'))).not.toContain('+');
    });

    it('lastPaymentNoticeAt é horário de Brasília sem fuso: mostrado como veio, sem deslocar', async () => {
      await open(OWNER_TOKEN, CONNECTED, { ...FULL, lastPaymentNoticeAt: '2026-01-05T23:40:00' });
      expect(text(host().querySelector('[data-step="notice"]'))).toContain('05/01, 23:40');
    });

    it('recebimento sem placa nem rótulo: a linha some com eles, sem "null"', async () => {
      await open(OWNER_TOKEN, CONNECTED, {
        ...FULL,
        recentReceipts: [
          { ...FULL.recentReceipts![0], plate: null, chargeLabel: null, rentalId: null },
        ],
      });
      const row = q('asaas-receipt')!;
      expect(row.querySelector('.plate')).toBeNull();
      expect(text(row)).not.toContain('null');
      expect(row.tagName).toBe('DIV');
    });
  });

  // ------------------------------------------------- conta atual + anterior (V170)
  describe('troca de conta: chave de outra conta (409 de confirmação)', () => {
    const CHANGE = {
      currentAccountName: 'Locadora Exemplo',
      currentAccountDocumentMasked: 'CPF •••.456.789-••',
      newAccountName: 'Locadora Exemplo LTDA',
      newAccountDocumentMasked: 'CNPJ 12.345.678/0001-90',
      rentalsStaying: 3,
      openCharges: 32,
      lastDueDate: '2027-02-14',
      currentBalanceCents: 312000,
    };
    const NEEDS_CONFIRMATION = {
      code: 'ASAAS_ACCOUNT_CHANGE_NEEDS_CONFIRMATION',
      message: 'Essa chave é de outra conta Asaas.',
      accountChange: CHANGE,
    };
    const AFTER: AsaasIntegrationStatus = {
      ...CONNECTED,
      previousAccount: {
        status: 'PREVIOUS',
        environment: 'PRODUCTION',
        accountName: 'Locadora Exemplo',
        accountDocumentMasked: 'CPF •••.456.789-••',
        statusChangedAt: '2026-12-01T12:00:00',
        rentals: 3,
        openCharges: 32,
        lastDueDate: '2027-02-14',
      },
    };

    async function pasteInChangeKey(): Promise<void> {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      q<HTMLButtonElement>('asaas-menu')!.click();
      await settle();
      q<HTMLButtonElement>('asaas-menu-key')!.click();
      await settle();
      await typeKey(PROD_KEY);
      q<HTMLButtonElement>('asaas-connect')!.click();
      const first = http.expectOne({ method: 'POST', url: BASE });
      // a primeira chamada só pergunta: sem a confirmação no corpo
      expect(first.request.body).toEqual({ accessToken: PROD_KEY, environment: 'PRODUCTION' });
      first.flush(NEEDS_CONFIRMATION, { status: 409, statusText: 'Conflict' });
      await settle();
    }

    it('o 409 abre a folha "Essa chave é de outra conta" com as duas contas e os três pontos', async () => {
      await pasteInChangeKey();
      expect(q('asaas-account-change')).not.toBeNull();
      expect(text(host())).toContain('Essa chave é de outra conta');
      expect(text(q('asaas-account-current'))).toContain('Locadora Exemplo');
      expect(text(q('asaas-account-current'))).toContain('CPF •••.456.789-••');
      expect(text(q('asaas-account-new'))).toContain('Locadora Exemplo LTDA');
      expect(text(q('asaas-account-new'))).toContain('CNPJ 12.345.678/0001-90');
      expect(text(q('asaas-account-staying'))).toContain('Os 3 aluguéis em andamento continuam na conta de agora');
      expect(text(host())).toContain('Aluguéis novos cobram na conta nova.');
      expect(text(host())).toContain('vira Conta anterior e desliga sozinha');
      // nada de erro: a troca ainda não foi pedida
      expect(q('asaas-connect-error')).toBeNull();
      expect(q('asaas-key')).toBeNull();
      expect(toasts()).toEqual([]);
    });

    it('"Trocar de conta" repete o pedido com confirmAccountChange=true e mostra a conta anterior', async () => {
      await pasteInChangeKey();
      q<HTMLButtonElement>('asaas-account-confirm')!.click();
      const second = http.expectOne({ method: 'POST', url: BASE });
      expect(second.request.body).toEqual({
        accessToken: PROD_KEY,
        environment: 'PRODUCTION',
        confirmAccountChange: true,
      });
      second.flush(AFTER);
      http.expectOne(OVERVIEW).flush(FULL);
      await settle();
      expect(toasts()).toContainEqual({
        kind: 'success',
        message: 'Conta trocada. Aluguéis novos cobram na conta nova.',
      });
      expect(q('asaas-previous')).not.toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 260));
      await settle();
      expect(q('asaas-account-change')).toBeNull();
    });

    it('toque duplo em "Trocar de conta": um POST só', async () => {
      await pasteInChangeKey();
      const confirm = q<HTMLButtonElement>('asaas-account-confirm')!;
      // sem detectChanges entre os toques: o botão ainda não está desabilitado, quem segura é a guarda
      confirm.click();
      confirm.click();
      const posts = http.match({ method: 'POST', url: BASE });
      expect(posts.length).toBe(1);
      posts[0].flush(AFTER);
      http.expectOne(OVERVIEW).flush(FULL);
      await settle();
      await new Promise((resolve) => setTimeout(resolve, 260));
      await settle();
    });

    it('"Voltar" não chama nada e devolve a folha da chave, com a chave colada', async () => {
      await pasteInChangeKey();
      q<HTMLButtonElement>('asaas-account-back')!.click();
      await settle();
      http.expectNone({ method: 'POST', url: BASE });
      expect(q('asaas-account-change')).toBeNull();
      expect(q<HTMLInputElement>('asaas-key')!.value).toBe(PROD_KEY);
    });

    it('a confirmação recusada (409 de outro código) fica na folha, com a mensagem do servidor', async () => {
      await pasteInChangeKey();
      q<HTMLButtonElement>('asaas-account-confirm')!.click();
      http
        .expectOne({ method: 'POST', url: BASE })
        .flush(
          { code: 'ASAAS_PREVIOUS_ACCOUNT_STILL_OPEN', message: 'A conta anterior ainda tem cobranças.' },
          { status: 409, statusText: 'Conflict' },
        );
      await settle();
      expect(q('asaas-account-change')).not.toBeNull();
      expect(text(q('asaas-account-change-error'))).toContain('A conta anterior ainda tem cobranças.');
    });

    it('outro 409 na primeira chamada não abre a folha: vira o erro do campo, como antes', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      q<HTMLButtonElement>('asaas-menu')!.click();
      await settle();
      q<HTMLButtonElement>('asaas-menu-key')!.click();
      await settle();
      await typeKey(PROD_KEY);
      q<HTMLButtonElement>('asaas-connect')!.click();
      http
        .expectOne({ method: 'POST', url: BASE })
        .flush(
          { code: 'ASAAS_ACCOUNT_CHECK_INCONCLUSIVE', message: 'Não deu para conferir a conta agora.' },
          { status: 409, statusText: 'Conflict' },
        );
      await settle();
      expect(q('asaas-account-change')).toBeNull();
      expect(text(q('asaas-connect-error'))).toContain('Não deu para conferir a conta agora.');
    });
  });

  describe('card "Conta anterior" (previousAccount do status)', () => {
    const PREVIOUS: AsaasIntegrationStatus = {
      ...CONNECTED,
      previousAccount: {
        status: 'PREVIOUS',
        environment: 'PRODUCTION',
        accountName: 'Locadora Exemplo',
        accountDocumentMasked: 'CPF •••.456.789-••',
        statusChangedAt: '2026-12-01T12:00:00',
        rentals: 3,
        openCharges: 32,
        lastDueDate: '2027-02-14',
      },
    };

    it('Asaas desligado, mas a anterior ainda cobrando: o card aparece no estado desligado', async () => {
      await open(OWNER_TOKEN, { ...NOT_CONNECTED, previousAccount: PREVIOUS.previousAccount });
      expect(q('asaas-key')).not.toBeNull(); // estado desligado, com os passos
      expect(q('asaas-previous')).not.toBeNull();
      expect(text(q('asaas-previous-chip'))).toContain('Terminando');
    });

    it('sem previousAccount (empresa que nunca trocou): o card não existe', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      expect(q('asaas-previous')).toBeNull();
    });

    it('PREVIOUS: "Terminando", a conta, os números, a nota e "Ver os 3 aluguéis"', async () => {
      await open(OWNER_TOKEN, PREVIOUS, FULL);
      const card = q('asaas-previous')!;
      expect(card).not.toBeNull();
      expect(text(q('asaas-previous-chip'))).toContain('Terminando');
      expect(text(card)).toContain('Locadora Exemplo');
      expect(text(card)).toContain('CPF •••.456.789-••');
      const rows = Array.from(q('asaas-previous-numbers')!.children).map((row) =>
        Array.from(row.children).map((cell) => text(cell).trim()),
      );
      // o saldo da anterior não vem no contrato: a linha "Saldo" não é inventada
      expect(rows).toEqual([
        ['Aluguéis terminando nela', '3'],
        ['Cobranças abertas', '32'],
        ['Última vence', '14/02/2027'],
      ]);
      expect(text(q('asaas-previous-note'))).toContain('desliga sozinha');
      const link = q<HTMLAnchorElement>('asaas-previous-rentals')!;
      expect(text(link)).toContain('Ver os 3 aluguéis');
      expect(link.getAttribute('href')).toBe('/alugueis?status=ACTIVE');
    });

    it('sem vencimento em aberto e um aluguel só: some "Última vence", e o link fica no singular', async () => {
      await open(OWNER_TOKEN, {
        ...PREVIOUS,
        previousAccount: { ...PREVIOUS.previousAccount!, rentals: 1, lastDueDate: null },
      }, FULL);
      expect(text(q('asaas-previous-numbers'))).not.toContain('Última vence');
      expect(text(q('asaas-previous-rentals'))).toContain('Ver o aluguel');
    });

    it('RETIRED: "Desligada", sem números nem link', async () => {
      await open(OWNER_TOKEN, {
        ...PREVIOUS,
        previousAccount: {
          ...PREVIOUS.previousAccount!,
          status: 'RETIRED',
          rentals: 0,
          openCharges: 0,
          lastDueDate: null,
          statusChangedAt: '2026-12-20T15:00:00',
        },
      }, FULL);
      expect(text(q('asaas-previous-chip'))).toContain('Desligada');
      expect(q('asaas-previous-numbers')).toBeNull();
      expect(q('asaas-previous-rentals')).toBeNull();
      expect(text(q('asaas-previous-note'))).toContain('desligou sozinha em 20/12');
    });
  });

  describe('conta anterior: saldo e aluguéis (rentalsPreview)', () => {
    const WITH_PREVIEW: AsaasIntegrationStatus = {
      ...CONNECTED,
      previousAccount: {
        status: 'PREVIOUS',
        environment: 'PRODUCTION',
        accountName: 'Locadora Exemplo',
        accountDocumentMasked: 'CPF •••.456.789-••',
        statusChangedAt: '2026-12-01T12:00:00',
        rentals: 3,
        openCharges: 32,
        lastDueDate: '2027-02-14',
        balanceCents: 312000,
        rentalsPreview: [
          { id: '11111111-1111-1111-1111-111111111111', driverName: 'Rafael Souza', plate: 'TES2T02' },
          { id: '22222222-2222-2222-2222-222222222222', driverName: 'Ana Lima', plate: 'QWE1R23' },
          { id: '33333333-3333-3333-3333-333333333333', driverName: 'Bruno Alves', plate: null },
        ],
      },
    };

    it('saldo lido: linha "Saldo" com o valor; null: a linha some', async () => {
      await open(OWNER_TOKEN, WITH_PREVIEW, FULL);
      expect(text(q('asaas-previous-balance'))).toContain('Saldo');
      expect(text(q('asaas-previous-balance'))).toContain('R$ 3.120,00');
      TestBed.resetTestingModule();
      await open(
        OWNER_TOKEN,
        { ...WITH_PREVIEW, previousAccount: { ...WITH_PREVIEW.previousAccount!, balanceCents: null } },
        FULL,
      );
      expect(q('asaas-previous-balance')).toBeNull();
    });

    it('"Ver os 3 aluguéis" com os dois primeiros nomes; abre a folha com placa e motorista, cada um leva ao aluguel', async () => {
      await open(OWNER_TOKEN, WITH_PREVIEW, FULL);
      const link = q<HTMLButtonElement>('asaas-previous-rentals')!;
      expect(text(link)).toContain('Ver os 3 aluguéis');
      expect(text(link)).toContain('Rafael Souza, Ana Lima e mais 1');
      link.click();
      await settle();
      const rows = Array.from(host().querySelectorAll<HTMLAnchorElement>('[data-testid="asaas-previous-rental"]'));
      expect(rows.map((r) => text(r).trim())).toEqual([
        expect.stringContaining('Rafael Souza'),
        expect.stringContaining('Ana Lima'),
        expect.stringContaining('Bruno Alves'),
      ]);
      expect(rows[0].querySelector('.plate')?.getAttribute('aria-label')).toBe('Placa TES2T02');
      expect(rows[2].querySelector('.plate')).toBeNull();
      expect(rows[1].getAttribute('href')).toBe('/alugueis/22222222-2222-2222-2222-222222222222');
      // a lista curta cobre o total: nada de "E mais"
      expect(q('asaas-previous-rentals-more')).toBeNull();
    });

    it('total maior que a lista curta: "E mais N" leva à lista de aluguéis', async () => {
      await open(
        OWNER_TOKEN,
        { ...WITH_PREVIEW, previousAccount: { ...WITH_PREVIEW.previousAccount!, rentals: 25 } },
        FULL,
      );
      const link = q<HTMLButtonElement>('asaas-previous-rentals')!;
      expect(text(link)).toContain('Rafael Souza, Ana Lima e mais 23');
      link.click();
      await settle();
      expect(text(q('asaas-previous-rentals-more'))).toContain('E mais 22');
      expect(q('asaas-previous-rentals-more')!.getAttribute('href')).toBe('/alugueis?status=ACTIVE');
    });

    it('dois aluguéis: "Rafael Souza e Ana Lima"', async () => {
      const two = WITH_PREVIEW.previousAccount!.rentalsPreview!.slice(0, 2);
      await open(
        OWNER_TOKEN,
        { ...WITH_PREVIEW, previousAccount: { ...WITH_PREVIEW.previousAccount!, rentals: 2, rentalsPreview: two } },
        FULL,
      );
      expect(text(q('asaas-previous-rentals'))).toContain('Rafael Souza e Ana Lima');
    });
  });

  describe('chegando pelo aviso das Configurações (?trocar=chave)', () => {
    it('ligado: a folha "Trocar a chave" já abre', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL, { trocar: 'chave' });
      expect(q('asaas-key')).not.toBeNull();
      expect(text(host())).toContain('Cole a chave nova.');
    });

    it('sem o parâmetro: nenhuma folha aberta', async () => {
      await open(OWNER_TOKEN, CONNECTED, FULL);
      expect(q('asaas-key')).toBeNull();
    });

    it('sessão "ver como empresa" (só leitura): o pedido é consumido (sai da URL), mas a folha não abre', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      await open(SUPPORT_TOKEN, CONNECTED, FULL, { trocar: 'chave' });
      expect(navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: { trocar: null }, replaceUrl: true }),
      );
      expect(q('asaas-key')).toBeNull();
      navigate.mockRestore();
    });
  });
});
