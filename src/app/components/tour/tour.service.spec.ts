import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { BillingAccessService } from '../../services/billing-access.service';
import { SILENT_HTTP_ERRORS } from '../../services/http-errors.context';
import { IMPERSONATION_STATE_KEY } from '../../services/impersonation.context';
import { LoggerService } from '../../services/logger.service';
import { SessionService } from '../../services/session.service';
import { TourService } from './tour.service';

const TOUR_SEEN_URL = `${environment.apiUrl}/users/me/tour-seen`;

/** JWT sem assinatura válida: o `SessionService` só decodifica o payload. */
function jwt(payload: Record<string, unknown>): string {
  const segment = (value: unknown): string =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${segment({ alg: 'HS256', typ: 'JWT' })}.${segment(payload)}.assinatura`;
}

function accessToken(role: string, extra: Record<string, unknown> = {}): string {
  return jwt({
    sub: 'user-1',
    system_role: 'USER',
    accessType: 'ACCESS',
    companyId: 'company-1',
    role,
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...extra,
  });
}

/** Elemento-alvo com os atributos que as telas emitem. */
function el(tag: string, attrs: Record<string, string>, parent: HTMLElement = document.body) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.scrollIntoView = vi.fn(); // jsdom não implementa
  parent.appendChild(node);
  return node;
}

describe('TourService (dicas por tela)', () => {
  let service: TourService;
  let session: SessionService;
  let http: HttpTestingController;
  let router: Router;
  let access: { loaded: WritableSignal<boolean>; isBlocked: WritableSignal<boolean> };

  function signInAs(role: string, extra: Record<string, unknown> = {}): void {
    session.setItem('selectedRole', role);
    session.setToken(accessToken(role, extra));
  }

  async function shown(): Promise<void> {
    await vi.waitFor(() => expect(service.active()).toBe(true));
  }

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    document.body.innerHTML = '';
    access = { loaded: signal(true), isBlocked: signal(false) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        TourService,
        SessionService,
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: BillingAccessService, useValue: access },
        { provide: LoggerService, useValue: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } },
      ],
    });
    service = TestBed.inject(TourService);
    session = TestBed.inject(SessionService);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    signInAs('OWNER');
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
    sessionStorage.clear();
    localStorage.clear();
    document.body.innerHTML = '';
  });

  // ---- Onde e para quem ------------------------------------------------

  it('mostra a dica do Dashboard presa ao resumo, sem contador, com "Ver os passos" quando o checklist está na tela', async () => {
    el('section', { 'data-kpi-grid': '' });
    el('button', { 'data-open-steps': '' });

    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(true);
    await shown();

    expect(service.tip()?.title).toBe('Seu resumo do dia');
    expect(service.target()?.hasAttribute('data-kpi-grid')).toBe(true);
    expect(service.action()?.label).toBe('Ver os passos');
  });

  it('"Ver os passos" da dica toca no "Ver os passos" do cartão do nível (abre a folha), com o foco nele', async () => {
    el('section', { 'data-kpi-grid': '' });
    const button = el('button', { 'data-open-steps': '' }) as HTMLButtonElement;
    const click = vi.spyOn(button, 'click');
    service.onNavigate('/dashboard');
    await shown();
    service.act();
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button);
  });

  it('sem o checklist na tela, a dica do Dashboard sai sem botão de ação', async () => {
    el('section', { 'data-kpi-grid': '' });
    service.onNavigate('/dashboard');
    await shown();
    expect(service.action()).toBeNull();
  });

  it('espera a âncora que só aparece depois da resposta da API', async () => {
    service.onNavigate('/motoristas');
    expect(service.active()).toBe(false);
    setTimeout(() => el('a', { href: '/motoristas/novo' }), 200);
    await shown();
    expect(service.tip()?.id).toBe('drivers');
    expect(service.action()).toEqual({
      kind: 'route',
      label: 'Cadastrar motorista',
      route: '/motoristas/novo',
    });
  });

  it('frota com carro: presa ao 1º cartão, "Ver detalhes" toca no link do próprio cartão', async () => {
    el('a', { href: '/veiculos/novo' });
    const card = el('article', { 'data-vehicle-card': '' });
    const open = el('a', { 'data-vehicle-open': '' }, card);
    const click = vi.spyOn(open, 'click');

    service.onNavigate('/veiculos');
    await shown();
    expect(service.target()).toBe(card);
    expect(service.action()?.label).toBe('Ver detalhes');

    service.act();
    expect(click).toHaveBeenCalledOnce();
    expect(service.active()).toBe(false);
  });

  it('frota vazia: o "Novo veículo" só vale como alvo DEPOIS de a lista acabar vazia', async () => {
    el('a', { href: '/veiculos/novo' });
    service.onNavigate('/veiculos');
    await new Promise((r) => setTimeout(r, 300));
    expect(service.active()).toBe(false); // ainda carregando: nem cartão nem vazio

    el('p', { 'data-vehicles-empty': '' });
    await shown();
    expect(service.action()).toEqual({ kind: 'route', label: 'Cadastrar carro', route: '/veiculos/novo' });
  });

  it('a ação de rota navega e tira a dica desta aba', async () => {
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    el('a', { href: '/alugueis/novo' });
    service.onNavigate('/alugueis');
    await shown();

    service.act();
    expect(navigate).toHaveBeenCalledWith('/alugueis/novo');
    expect(service.active()).toBe(false);
    expect(JSON.parse(session.getItem('tipsLater') ?? '[]')).toEqual(['rentals']);
  });

  it('Financeiro (Gastos) é só do dono, como o passo de Relatórios era', async () => {
    el('section', { 'data-expenses-kpis': '' });
    signInAs('MANAGER');
    service.onNavigate('/gastos');
    expect(service.holdsOverlays()).toBe(false);

    service.abandon();
    signInAs('OWNER');
    service.onNavigate('/gastos');
    await shown();
    expect(service.action()?.label).toBe('Abrir relatórios');
  });

  it('Contrato: presa ao cartão "Contrato atual", a ação leva ao editor e põe o foco nele', async () => {
    el('div', { 'data-contract-current': '' });
    const title = el('h2', { id: 'contract-esteira-title', tabindex: '-1' });
    service.onNavigate('/configuracoes/contratos');
    await shown();
    expect(service.tip()?.title).toBe('Contrato pronto');
    expect(service.action()?.label).toBe('Montar o contrato');

    service.act();
    expect(title.scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement).toBe(title);
  });

  it('Contrato não aparece para o gerente', () => {
    el('div', { 'data-contract-current': '' });
    signInAs('MANAGER');
    service.onNavigate('/configuracoes/contratos');
    expect(service.holdsOverlays()).toBe(false);
  });

  it('Roadmap: presa ao "Nova Sugestão", e a ação toca nele', async () => {
    signInAs('MANAGER');
    const button = el('button', { 'data-roadmap-new': '' });
    const click = vi.spyOn(button, 'click');
    service.onNavigate('/roadmap');
    await shown();
    expect(service.tip()?.title).toBe('Peça o que falta');
    expect(service.target()).toBe(button);

    service.act();
    expect(click).toHaveBeenCalledOnce();
  });

  it('desligar as seis primeiras não basta para o dono: Contrato e Roadmap também contam', async () => {
    localStorage.setItem(
      'mch:tips-off:user-1',
      JSON.stringify(['alerts', 'rentals', 'vehicles', 'drivers', 'reports']),
    );
    el('section', { 'data-kpi-grid': '' });
    service.onNavigate('/dashboard');
    await shown();
    service.never();
    http.expectNone(TOUR_SEEN_URL);
    expect(session.hasSeenTour()).toBe(false);
  });

  it('gerente: com as dele desligadas (sem Financeiro e Contrato), grava o tour-seen', async () => {
    signInAs('MANAGER');
    localStorage.setItem(
      'mch:tips-off:user-1',
      JSON.stringify(['dashboard', 'alerts', 'rentals', 'vehicles', 'drivers']),
    );
    el('button', { 'data-roadmap-new': '' });
    service.onNavigate('/roadmap');
    await shown();
    service.never();
    http.expectOne(TOUR_SEEN_URL).flush(null);
    expect(session.hasSeenTour()).toBe(true);
  });

  it('o motorista não vê dica (como hoje: o tour nunca abria para ele)', () => {
    el('section', { 'data-kpi-grid': '' });
    signInAs('DRIVER');
    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(false);
  });

  it('tela sem dica não segura nada', () => {
    service.onNavigate('/perfil');
    expect(service.holdsOverlays()).toBe(false);
  });

  it('quem já viu o tour (tourSeen) não vê dica', () => {
    el('section', { 'data-kpi-grid': '' });
    session.setTourSeen(true);
    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(false);
  });

  it('sessão de suporte (impersonação), token TEMPORALLY e admin da plataforma ficam sem dica', () => {
    el('section', { 'data-kpi-grid': '' });

    session.setItem(IMPERSONATION_STATE_KEY, '{}');
    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(false);
    session.removeItem(IMPERSONATION_STATE_KEY);

    service.abandon();
    session.setToken(jwt({ sub: 'user-1', system_role: 'USER', accessType: 'TEMPORALLY', exp: Math.floor(Date.now() / 1000) + 3600 }));
    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(false);

    service.abandon();
    signInAs('OWNER', { system_role: 'PLATFORM_ADMIN' });
    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(false);
  });

  // ---- Uma camada por visita ----------------------------------------------

  it('com o acesso ainda carregando, segura a visita sem decidir; decide quando chega', async () => {
    el('section', { 'data-kpi-grid': '' });
    access.loaded.set(false);
    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(true);
    expect(service.active()).toBe(false);

    access.loaded.set(true);
    service.onNavigate('/dashboard'); // o efeito do shell volta quando o sinal muda
    await shown();
  });

  it('empresa bloqueada: nenhuma dica por cima do paywall', () => {
    el('section', { 'data-kpi-grid': '' });
    access.isBlocked.set(true);
    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(false);
  });

  it('fechada a dica, a visita continua dela: as Novidades esperam a próxima navegação', async () => {
    el('section', { 'data-kpi-grid': '' });
    service.onNavigate('/dashboard');
    await shown();
    service.later();
    expect(service.active()).toBe(false);
    expect(service.holdsOverlays()).toBe(true);

    service.onNavigate('/dashboard?periodo=mes'); // mesma tela: nada muda
    expect(service.holdsOverlays()).toBe(true);

    service.onNavigate('/perfil');
    expect(service.holdsOverlays()).toBe(false);
  });

  it('âncora que nunca aparece solta a visita (a tela fica sem dica)', async () => {
    vi.useFakeTimers();
    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(true);
    await vi.advanceTimersByTimeAsync(6500);
    expect(service.holdsOverlays()).toBe(false);
    expect(service.active()).toBe(false);
  });

  it('sair da tela com a dica aberta fecha sem gravar nada', async () => {
    el('section', { 'data-kpi-grid': '' });
    service.onNavigate('/dashboard');
    await shown();
    service.onNavigate('/veiculos');
    expect(service.active()).toBe(false);
    expect(session.getItem('tipsLater')).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('"Lembrar depois" no resumo: na volta ao Dashboard aparece a do sino, uma por visita', async () => {
    el('section', { 'data-kpi-grid': '' });
    el('button', { 'data-tour': 'alerts' });
    service.onNavigate('/dashboard');
    await shown();
    expect(service.tip()?.id).toBe('dashboard');
    service.later();

    service.onNavigate('/perfil');
    service.onNavigate('/dashboard');
    await shown();
    expect(service.tip()?.id).toBe('alerts');
    expect(service.action()).toEqual({ kind: 'route', label: 'Ver vencimentos', route: '/alertas' });
  });

  // ---- "Não mostrar mais" -------------------------------------------------

  it('"Não mostrar mais" guarda a dica no localStorage do usuário, sem tocar no servidor', async () => {
    el('section', { 'data-kpi-grid': '' });
    service.onNavigate('/dashboard');
    await shown();
    service.never();

    expect(JSON.parse(localStorage.getItem('mch:tips-off:user-1') ?? '[]')).toEqual(['dashboard']);
    http.expectNone(TOUR_SEEN_URL);
    expect(session.hasSeenTour()).toBe(false);
  });

  it('desligadas TODAS as dicas do papel, grava o tour-seen global (silencioso)', async () => {
    localStorage.setItem(
      'mch:tips-off:user-1',
      JSON.stringify(['alerts', 'rentals', 'vehicles', 'drivers', 'reports', 'contract', 'roadmap']),
    );
    el('section', { 'data-kpi-grid': '' });
    service.onNavigate('/dashboard');
    await shown();
    service.never();

    const req = http.expectOne(TOUR_SEEN_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.context.get(SILENT_HTTP_ERRORS)).toBe(true);
    req.flush(null);
    expect(session.hasSeenTour()).toBe(true);
  });

  it('na impersonação, "Não mostrar mais" vale só nesta aba e nada é gravado', async () => {
    session.setItem(IMPERSONATION_STATE_KEY, '{}');
    service.replay(); // a dica só abre na impersonação pelo "Rever o tour"
    el('section', { 'data-kpi-grid': '' });
    service.onNavigate('/dashboard');
    await shown();
    service.never();

    expect(localStorage.length).toBe(0);
    http.expectNone(TOUR_SEEN_URL);
    expect(JSON.parse(session.getItem('tipsLater') ?? '[]')).toEqual(['dashboard']);
  });

  // ---- "Rever o tour" -----------------------------------------------------

  it('"Rever o tour" religa as dicas mesmo com o tour-seen gravado', async () => {
    session.setTourSeen(true);
    localStorage.setItem('mch:tips-off:user-1', JSON.stringify(['dashboard']));
    session.setItem('tipsLater', JSON.stringify(['dashboard']));
    el('section', { 'data-kpi-grid': '' });

    service.onNavigate('/dashboard');
    expect(service.holdsOverlays()).toBe(false);

    service.replay();
    service.onNavigate('/dashboard');
    await shown();
    expect(service.tip()?.id).toBe('dashboard');
    expect(localStorage.getItem('mch:tips-replay:user-1')).toBe('true');
  });

  it('abandon() (logout) fecha e esquece a visita', async () => {
    el('section', { 'data-kpi-grid': '' });
    service.onNavigate('/dashboard');
    await shown();
    service.abandon();
    expect(service.active()).toBe(false);
    expect(service.holdsOverlays()).toBe(false);
  });
});
