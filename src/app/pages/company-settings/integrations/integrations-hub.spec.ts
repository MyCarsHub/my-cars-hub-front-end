import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { IntegrationsHub } from './integrations-hub';
import { AsaasIntegrationService } from './asaas-integration.service';
import { AsaasIntegrationStatus, AsaasOverview } from './asaas-integration.types';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import { lookupSettings, lookupUsage } from '../../fines/lookup/fine-lookup.testing';

/** FEAT-0678: o Buscador de multas lê configuração e uso; por padrão, desligado na plataforma. */
let finesSettings: () => Observable<FineLookupSettings> = () => of(lookupSettings({ lookupEnabled: false }));
let finesUsage: () => Observable<FineLookupUsage> = () => of(lookupUsage());
const FINES_FAKES = [
  { provide: FineLookupSettingsService, useValue: { get: () => finesSettings() } },
  { provide: FineLookupService, useValue: { usage: () => finesUsage() } },
];

const OFF: AsaasIntegrationStatus = {
  connected: false,
  environment: null,
  connectedAt: null,
  lastVerifiedAt: null,
};

function connected(over: Partial<AsaasIntegrationStatus> = {}): AsaasIntegrationStatus {
  return {
    connected: true,
    environment: 'PRODUCTION',
    connectedAt: '2026-01-01T00:00:00Z',
    lastVerifiedAt: '2026-01-01T00:00:00Z',
    webhookStatus: 'REGISTERED',
    ...over,
  };
}

function overview(over: Partial<AsaasOverview> = {}): AsaasOverview {
  return {
    asaas: { accountName: 'Locadora', cpfCnpjMasked: null, balanceCents: 128450, fees: null },
    asaasError: null,
    month: {
      sentCount: 4,
      sentCents: 400000,
      paidCount: 3,
      paidCents: 300000,
      overdueCount: 0,
      overdueCents: 0,
      autoSettledCount: 3,
      feesPaidCents: null,
    },
    lastPaymentNoticeAt: null,
    awaitingSettlementCount: 0,
    openCharges: null,
    recentReceipts: null,
    ...over,
  };
}

describe('IntegrationsHub — vitrine', () => {
  const status = signal<AsaasIntegrationStatus | null>(null);
  const overviewSig = signal<AsaasOverview | null>(null);
  const overviewLoading = signal(false);
  const asaas = {
    status,
    overview: overviewSig,
    overviewLoading,
    load: vi.fn(),
    loadOverview: vi.fn(),
    forgetOverview: vi.fn(() => overviewSig.set(null)),
  };

  /** Falha como o service real: o status some (nunca fica o de antes). */
  function failWith(err: unknown): void {
    asaas.load.mockImplementation(() => {
      status.set(null);
      return throwError(() => err);
    });
  }

  /** O service real grava o status ao responder; o dublê faz o mesmo. */
  function respondWith(s: AsaasIntegrationStatus): void {
    asaas.load.mockImplementation(() => {
      status.set(s);
      return of(s);
    });
  }

  function respondOverview(ov: AsaasOverview | null): void {
    asaas.loadOverview.mockImplementation(() => {
      overviewSig.set(ov);
      return ov ? of(ov) : throwError(() => new HttpErrorResponse({ status: 500 }));
    });
  }

  beforeEach(() => {
    status.set(null);
    overviewSig.set(null);
    overviewLoading.set(false);
    asaas.load.mockReset();
    asaas.loadOverview.mockReset();
    asaas.forgetOverview.mockClear();
    respondWith(OFF);
    respondOverview(overview());

    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AsaasIntegrationService, useValue: asaas }, ...FINES_FAKES],
    });
  });

  function render() {
    const fixture = TestBed.createComponent(IntegrationsHub);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('título no plural, igual ao menu', () => {
    const el = render();
    expect(el.textContent).toContain('Integrações');
  });

  it('mostra o esqueleto enquanto o status não chegou', () => {
    asaas.load.mockReturnValue(of(OFF)); // não grava o status: ainda carregando
    const el = render();
    expect(q(el, 'hub-asaas-loading')).not.toBeNull();
    expect(q(el, 'hub-asaas-on')).toBeNull();
  });

  it('desligado: cartão neutro com "Ligar" para a página do Asaas e sem pedir números', () => {
    const el = render();
    expect(q(el, 'hub-asaas-off')).not.toBeNull();
    const link = q(el, 'hub-asaas-connect') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/configuracoes/integracoes/asaas');
    expect(link.textContent?.trim()).toBe('Ligar');
    expect(asaas.loadOverview).not.toHaveBeenCalled();
  });

  it('ligado em produção: cartão pintado que abre a página, chip Ligado, saldo e recebido no mês', () => {
    respondWith(connected());
    const el = render();
    const card = q(el, 'hub-asaas-on') as HTMLAnchorElement;
    expect(card.getAttribute('href')).toBe('/configuracoes/integracoes/asaas');
    expect(card.classList).toContain('paint');
    expect(q(el, 'hub-asaas-chip')?.textContent?.trim()).toBe('Ligado');
    expect(asaas.loadOverview).toHaveBeenCalledOnce();
    expect(q(el, 'hub-asaas-balance')?.textContent).toContain('1.284');
    expect(q(el, 'hub-asaas-balance')?.textContent).toContain(',50');
    expect(card.textContent).toContain('Saldo no Asaas');
    expect(card.textContent).toContain('Recebido em');
    expect(card.textContent).toContain('3.000,00');
    expect(card.querySelectorAll('.mini i').length).toBe(4);
    expect(card.querySelectorAll('.mini i.off').length).toBe(0);
  });

  it('chave de testes: chip Testes e saldo da conta de testes', () => {
    respondWith(connected({ environment: 'SANDBOX' }));
    const el = render();
    expect(q(el, 'hub-asaas-chip')?.textContent?.trim()).toBe('Testes');
    expect(q(el, 'hub-asaas-on')?.textContent).toContain('Saldo na conta de testes');
  });

  it('aviso parado: chip, alerta no cartão e as duas últimas paradas apagadas', () => {
    respondWith(connected({ webhookStatus: 'FAILED' }));
    const el = render();
    const card = q(el, 'hub-asaas-on') as HTMLElement;
    expect(q(el, 'hub-asaas-chip')?.textContent?.trim()).toBe('Aviso parado');
    expect(q(el, 'hub-asaas-broken')).not.toBeNull();
    expect(card.querySelectorAll('.mini i.off').length).toBe(2);
    expect(card.textContent).not.toContain('Recebido em');
  });

  it('sem webhookStatus, cai em webhookAutoConfigured=false como aviso parado', () => {
    respondWith(connected({ webhookStatus: undefined, webhookAutoConfigured: false }));
    const el = render();
    expect(q(el, 'hub-asaas-chip')?.textContent?.trim()).toBe('Aviso parado');
  });

  it('pagamento esperando baixa apaga só a última parada', () => {
    respondWith(connected());
    respondOverview(overview({ awaitingSettlementCount: 2 }));
    const el = render();
    const offs = q(el, 'hub-asaas-on')!.querySelectorAll('.mini i.off');
    expect(offs.length).toBe(1);
  });

  it('o Asaas não deu o saldo: diz que não leu, nunca inventa número', () => {
    respondWith(connected());
    respondOverview(overview({ asaas: null, asaasError: 'UNAVAILABLE' }));
    const el = render();
    expect(q(el, 'hub-asaas-balance')).toBeNull();
    expect(q(el, 'hub-asaas-on')?.textContent).toContain('Saldo não lido agora');
  });

  it('falha ao ler os números não vira erro da tela', () => {
    respondWith(connected());
    respondOverview(null);
    const el = render();
    expect(el.querySelector('app-alert-banner')).toBeNull();
    expect(q(el, 'hub-asaas-on')).not.toBeNull();
    expect(q(el, 'hub-asaas-on')?.textContent).toContain('Saldo não lido agora');
  });

  it('erro no load(): cartão neutro que só abre a página, nunca "Ligar"', () => {
    failWith(new HttpErrorResponse({ status: 500 }));
    const el = render();
    expect(q(el, 'hub-asaas-unknown')).not.toBeNull();
    expect(q(el, 'hub-asaas-connect')).toBeNull();
  });

  it('status ligado em memória e a releitura falha: não sobra o cartão ligado nem "Ligar"', () => {
    status.set(connected());
    overviewSig.set(overview());
    failWith(new HttpErrorResponse({ status: 503 }));
    const el = render();
    expect(q(el, 'hub-asaas-on')).toBeNull();
    expect(q(el, 'hub-asaas-connect')).toBeNull();
    expect(q(el, 'hub-asaas-unknown')).not.toBeNull();
  });

  it('voltando da página do Asaas: esquece os números velhos e mostra o esqueleto até a resposta nova', () => {
    overviewSig.set(overview({ asaas: { accountName: null, cpfCnpjMasked: null, balanceCents: 999900, fees: null } }));
    respondWith(connected());
    overviewLoading.set(true);
    asaas.loadOverview.mockReturnValue(of(overview())); // ainda não gravou: resposta a caminho
    const el = render();
    expect(asaas.forgetOverview).toHaveBeenCalledOnce();
    expect(asaas.forgetOverview.mock.invocationCallOrder[0]).toBeLessThan(
      asaas.load.mock.invocationCallOrder[0],
    );
    expect(q(el, 'hub-asaas-balance')).toBeNull();
    expect(el.querySelector('.amt-skel')).not.toBeNull();
    expect(el.textContent).not.toContain('9.999');
  });

  it('o nome do link vem do conteúdo: o leitor de tela ouve o status e o alerta', () => {
    respondWith(connected({ webhookStatus: 'FAILED' }));
    const el = render();
    const card = q(el, 'hub-asaas-on') as HTMLAnchorElement;
    expect(card.hasAttribute('aria-label')).toBe(false);
    expect(card.textContent).toContain('Aviso parado');
    expect(card.textContent).toContain('O Asaas parou de avisar os pagamentos');
  });
});

/**
 * Feedback standard (phase 3): a falha de carregamento do status aparece inline — e nunca
 * vira toast, porque a tela reivindica o erro.
 */
describe('IntegrationsHub — falha ao carregar o status', () => {
  const status = signal<AsaasIntegrationStatus | null>(null);
  let load: ReturnType<typeof vi.fn>;
  let notifyError: ReturnType<typeof vi.fn>;

  function render() {
    const fixture = TestBed.createComponent(IntegrationsHub);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    status.set(null);
    load = vi.fn();
    notifyError = vi.fn();

    await TestBed.configureTestingModule({
      imports: [IntegrationsHub],
      providers: [
        provideRouter([]),
        ...FINES_FAKES,
        ApiErrorService,
        {
          provide: AsaasIntegrationService,
          useValue: {
            status,
            overview: signal(null),
            overviewLoading: signal(false),
            load,
            loadOverview: vi.fn(() => of(null)),
            forgetOverview: vi.fn(),
          },
        },
        {
          provide: NotificationService,
          useValue: {
            error: notifyError,
            warning: vi.fn(),
            info: vi.fn(),
            success: vi.fn(),
            push: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renderiza o erro inline e não dispara toast', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: { message: 'Falha ao consultar o provedor de integração.' },
    });
    load.mockReturnValue(throwError(() => error));

    const fixture = render();
    const banner = fixture.nativeElement.querySelector('app-alert-banner');

    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Falha ao consultar o provedor de integração.');
    expect(banner?.querySelector('[role="alert"]')).not.toBeNull();
    // status não lido: nunca oferece "Ligar" para uma conta que talvez já esteja ligada
    expect(fixture.nativeElement.querySelector('[data-testid="hub-asaas-connect"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="hub-asaas-unknown"]')).not.toBeNull();

    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('trata 404 como "não ligado": sem banner, sem toast, com o botão Ligar', () => {
    const error = new HttpErrorResponse({ status: 404, error: { message: 'Não encontrado.' } });
    load.mockReturnValue(throwError(() => error));
    status.set(OFF);

    const fixture = render();

    expect(fixture.nativeElement.querySelector('app-alert-banner')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="hub-asaas-connect"]')).not.toBeNull();

    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('não renderiza banner quando o load funciona', () => {
    load.mockReturnValue(of<AsaasIntegrationStatus>(connected()));
    const fixture = render();
    expect(fixture.nativeElement.querySelector('app-alert-banner')).toBeNull();
  });
});

/** FEAT-0678 — o Buscador de multas como segundo app da vitrine (canvas `MultRedIntegracoes`). */
describe('IntegrationsHub — Buscador de multas', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    finesSettings = () => of(lookupSettings({ dayOfMonth: 2, nextRunDate: '2027-01-02' }));
    finesUsage = () => of(lookupUsage({ newFines: 7, lookups: 29, manualSpentCents: 1450, manualCapCents: 5000 }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...FINES_FAKES,
        {
          provide: AsaasIntegrationService,
          useValue: {
            status: signal(OFF),
            overview: signal(null),
            overviewLoading: signal(false),
            load: vi.fn(() => of(OFF)),
            loadOverview: vi.fn(() => of(null)),
            forgetOverview: vi.fn(),
          },
        },
      ],
    });
  });

  afterEach(() => {
    finesSettings = () => of(lookupSettings({ lookupEnabled: false }));
    finesUsage = () => of(lookupUsage());
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(IntegrationsHub);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const plain = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

  it('ativo: cartão verde pintado que abre a página do buscador, sem "Abrir" no pé', () => {
    const el = render();
    const card = q(el, 'hub-fines') as HTMLAnchorElement;
    expect(card.getAttribute('href')).toBe('/configuracoes/integracoes/buscador-de-multas');
    expect(card.classList).toContain('paint');
    expect(card.classList).toContain('gr');
    expect(plain(q(el, 'hub-fines-chip')?.textContent)).toBe('Ativa');
    expect(card.textContent).not.toContain('Abrir');
    expect(card.querySelector('.act .chev')).not.toBeNull();
    // O nome do link vem do conteúdo (chip e números), como no cartão do Asaas.
    expect(card.hasAttribute('aria-label')).toBe(false);
  });

  it('números do mês vindos do servidor: multas, consultas e gasto de limite', () => {
    const el = render();
    expect(plain(q(el, 'hub-fines-line')?.textContent)).toBe('Busca mensal, todo dia 2 · próxima 02/01');
    expect(plain(q(el, 'hub-fines-count')?.textContent)).toBe('7 multas em dezembro');
    expect(q(el, 'hub-fines')?.textContent).toContain('29 consultas');
    expect(plain(q(el, 'hub-fines-spend')?.textContent)).toBe('Gasto R$ 14,50 de R$ 50,00');
  });

  it('nunca diz de onde vêm os dados', () => {
    const text = q(render(), 'hub-fines')?.textContent ?? '';
    for (const word of ['Direct Data', 'RENAINF', 'Senatran', 'Detran']) expect(text).not.toContain(word);
  });

  it('sem frequência: cartão neutro, chip "Sem busca automática"', () => {
    finesSettings = () => of(lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE' }));
    const el = render();
    expect(q(el, 'hub-fines')?.classList).not.toContain('paint');
    expect(plain(q(el, 'hub-fines-chip')?.textContent)).toBe('Sem busca automática');
    expect(q(el, 'hub-fines-line')).toBeNull();
  });

  it('sem o uso do mês: o cartão segue, sem números', () => {
    finesUsage = () => throwError(() => new HttpErrorResponse({ status: 500 }));
    const el = render();
    expect(q(el, 'hub-fines')).not.toBeNull();
    expect(q(el, 'hub-fines-count')).toBeNull();
    expect(q(el, 'hub-fines-spend')).toBeNull();
  });

  it('busca desligada na plataforma ou leitura que falha: o cartão some', () => {
    finesSettings = () => of(lookupSettings({ lookupEnabled: false }));
    expect(q(render(), 'hub-fines')).toBeNull();
    finesSettings = () => throwError(() => new HttpErrorResponse({ status: 500 }));
    const el = render();
    expect(q(el, 'hub-fines')).toBeNull();
    expect(q(el, 'hub-fines-loading')).toBeNull();
  });

  it('carregando: esqueleto', () => {
    finesSettings = () => new Observable<FineLookupSettings>();
    expect(q(render(), 'hub-fines-loading')).not.toBeNull();
  });
});
