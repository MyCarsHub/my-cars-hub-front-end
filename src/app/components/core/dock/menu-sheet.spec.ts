import { ChangeDetectionStrategy, Component, Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ADMIN_MENU } from '../../../pages/admin/shell/admin-menu';
import { AdminSidebar } from '../../../pages/admin/shell/admin-sidebar';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { AuthService } from '../../../services/auth.service';
import { errorInterceptor } from '../../../services/error.interceptor';
import { NewsUnreadBadgeStore } from '../../../services/news-unread-badge.store';
import { NotificationService } from '../../../services/notification.service';
import { ThemeService } from '../../../services/theme.service';
import { UiNext } from '../../../services/ui-next.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { of } from 'rxjs';
import { Sidebar } from '../../sidebar/sidebar';
import { drag, stubMedia, stubSheetHeight } from '../bottom-sheet/sheet.testing';
import { LayoutStore } from '../layouts/layout.store';
import { dueLine } from './menu-lines';
import { currentPage, placeMenu } from './menu-plan';
import { ShellDock } from './shell-dock';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StubPage {}

const ALL = [...new Set(ADMIN_MENU.flatMap((g) => g.items.map((i) => i.capability)))];

interface Person {
  readonly role: string | null;
  readonly admin?: boolean;
  readonly url: string;
  readonly can?: readonly string[];
}

const OWNER: Person = { role: 'OWNER', url: '/anotacoes' };
const DRIVER: Person = { role: 'DRIVER', url: '/meu-painel' };
const ADMIN: Person = { role: 'OWNER', admin: true, url: '/admin', can: ALL };

const PEOPLE: readonly (readonly [string, Person])[] = [
  ['dono', OWNER],
  ['gerente', { role: 'MANAGER', url: '/dashboard' }],
  ['dono que é da equipe da plataforma', { ...OWNER, admin: true }],
  ['motorista', DRIVER],
  ['administração, papel completo', ADMIN],
  ['administração, papel só de ver', { ...ADMIN, can: ['ver'] }],
  ['administração sem resposta do servidor', { ...ADMIN, can: [] }],
  ['sem papel de empresa', { role: null, url: '/perfil' }],
];

function token(claims: Record<string, unknown>): string {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const body = btoa(JSON.stringify({ ...claims, exp })).replace(/\+/g, '-').replace(/\//g, '_');
  return `header.${body.replace(/=+$/, '')}.signature`;
}

describe('Folha do Menu', () => {
  let fixture: ComponentFixture<unknown>;
  const el = () => fixture.nativeElement as HTMLElement;
  const layout = () => TestBed.inject(LayoutStore);
  const $ = <T extends HTMLElement>(selector: string) => el().querySelector<T>(selector);
  const names = (selector: string, root: ParentNode = el()) =>
    [...root.querySelectorAll(`${selector} [data-menu-name]`)].map((n) => n.textContent?.trim());

  // Already loaded, the sheet opens at once, with the machine busy or not.
  beforeAll(async () => {
    await import('./menu-sheet');
  });
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    fixture?.destroy();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  async function setUp(person: Person, next: boolean, component: Type<unknown>): Promise<void> {
    fixture?.destroy();
    TestBed.resetTestingModule();
    const claims = person.role ? { role: person.role, companyId: 'c1' } : {};
    sessionStorage.setItem(
      'token',
      token(person.admin ? { ...claims, system_role: 'PLATFORM_ADMIN' } : claims),
    );
    sessionStorage.setItem('onboardingCompleted', 'true');
    sessionStorage.setItem('name', 'Marina Exemplo');
    const can = person.can ?? [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: StubPage }]),
        provideNoopAnimations(),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        next ? provideUiNextOn() : { provide: UiNext, useValue: { on: signal(false) } },
        {
          provide: AdminCapabilitiesService,
          useValue: {
            capabilities: signal([]),
            self: signal(can.length ? { adminRoleLabel: 'Dono da plataforma' } : null),
            can: (code: string) => can.includes(code),
            ensureLoaded: () => of(null),
          },
        },
      ],
    });
    layout().isMobile.set(true);
    await TestBed.inject(Router).navigateByUrl(person.url);
    fixture = TestBed.createComponent(component);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  async function open(person: Person, inputs: Record<string, unknown> = {}): Promise<void> {
    await setUp(person, true, ShellDock);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    ($('[data-dock-menu]') ?? { click: () => layout().openMobile() }).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect($('app-menu-sheet')).not.toBeNull();
    });
    fixture.detectChanges();
  }

  /** O ponto da rota: nome e endereço de cada link, sem repetir. */
  const pages = (root: ParentNode) =>
    [
      ...new Set(
        [...root.querySelectorAll('a[href]')].map((a) => {
          const name = a.querySelector('[data-menu-name]') ?? a.querySelector('.truncate') ?? a;
          return `${name.textContent?.trim()} ${a.getAttribute('href')}`;
        }),
      ),
    ].sort();

  async function drawer(person: Person): Promise<string[]> {
    await setUp(person, false, person.can ? AdminSidebar : Sidebar);
    layout().openMobile();
    fixture.detectChanges();
    for (const group of el().querySelectorAll<HTMLElement>('[data-nav-group] > [aria-expanded="false"]')) {
      group.click();
    }
    $('[data-account-kebab]')?.click();
    fixture.detectChanges();
    return pages(el().querySelector('aside')!);
  }

  it.each(PEOPLE)('%s: entre a barra e a folha, toda página que a gaveta tinha, e nada além do Roadmap', async (_, person) => {
    const before = await drawer(person);
    expect(before.length).toBeGreaterThan(1);
    await open(person);
    const route = (page: string) => page.slice(page.lastIndexOf(' ') + 1);
    const bar = [...el().querySelectorAll('[data-dock-place]')].map((a) => a.getAttribute('href'));
    const sheet = pages(el().querySelector('app-menu-sheet nav')!);
    // O que o desenho deixa só na barra.
    const inBar = before.filter((page) => !sheet.includes(page));
    const undrawn = person.can ? ['/admin'] : person.role === 'DRIVER' ? ['/meu-painel'] : ['/alugueis', '/dashboard', '/multas'];
    expect(inBar.map(route)).toEqual(undrawn.filter((r) => bar.includes(r)));
    const now = [...sheet, ...inBar].sort();
    const roadmap = person.role && person.role !== 'DRIVER' && !person.can ? ['Roadmap /roadmap'] : [];
    expect(now).toEqual([...new Set([...before, ...roadmap])].sort());
  });

  it('dono: os cartões e os grupos na ordem do desenho', async () => {
    await open(OWNER);
    expect(names('[data-menu-card]')).toEqual(['Motoristas', 'Anotações', 'Gastos', 'Vistorias']);
    expect([...el().querySelectorAll('h3')].map((h) => h.textContent?.trim())).toEqual([
      'Dinheiro',
      'Frota e pessoas',
      'Locadora e você',
    ]);
    // Multas está na barra, e Gastos no cartão: nenhum dos dois se repete nos grupos.
    expect(names('[data-menu-pill]')).not.toContain('Multas');
    expect(names('ul:first-of-type')).toEqual([
      'Ajustes',
      'Relatórios',
      'Financiamentos',
      'Seguros',
      'IPVA',
    ]);
    expect(el().textContent).not.toMatch(/Comunidade|Mapa/);
  });

  it('motorista e administração: os cartões do desenho', async () => {
    await open(DRIVER);
    expect(names('[data-menu-card]')).toEqual(['Ganhos', 'Custos', 'Metas', 'Meu aluguel']);
    await open(ADMIN);
    expect(names('[data-menu-card]')).toEqual(['Empresas', 'Cobranças', 'Suporte', 'Usuários']);
  });

  it('chave desligada: a gaveta de sempre, e nenhuma folha', async () => {
    await setUp(OWNER, false, Sidebar);
    layout().openMobile();
    fixture.detectChanges();
    expect($('aside[role]')).not.toBeNull();
    await setUp(OWNER, false, ShellDock);
    layout().openMobile();
    fixture.detectChanges();
    await fixture.whenStable();
    expect($('app-menu-sheet')).toBeNull();
  });

  it('visual novo: a gaveta não aparece por baixo da folha', async () => {
    await setUp(OWNER, true, Sidebar);
    layout().openMobile();
    fixture.detectChanges();
    expect($('aside')).toBeNull();
  });

  it('numa tela com rodapé próprio, sem barra, quem pede o menu recebe a folha', async () => {
    await open({ role: 'OWNER', url: '/alugueis/novo' });
    expect($('app-dock')).toBeNull();
    expect(names('[data-menu-card]')).toEqual(['Motoristas', 'Anotações', 'Multas', 'Vistorias']);
    expect(names('[data-menu-pill]')).toEqual(
      expect.arrayContaining(['Dashboard', 'Aluguéis', 'Gastos']),
    );
  });

  it('marca a página aberta; em /roadmap, só o Roadmap', async () => {
    await open(OWNER);
    const marked = () =>
      [...el().querySelectorAll('app-menu-sheet [aria-current="page"]')].map((a) => a.getAttribute('href'));
    expect(marked()).toEqual(['/anotacoes']);
    await open({ role: 'OWNER', url: '/roadmap' });
    expect(marked()).toEqual(['/roadmap']);
    await open({ role: 'DRIVER', url: '/roadmap' });
    expect(marked()).toEqual(['/novidades']);
    await open({ role: 'OWNER', url: '/veiculos/v-1?aba=custos' });
    expect(marked()).toEqual(['/veiculos']);
  });

  it('escolher uma página fecha e leva até ela', async () => {
    await open(OWNER);
    $<HTMLAnchorElement>('[data-menu-card][href="/gastos"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(layout().isMobileOpen()).toBe(false);
    expect($('app-menu-sheet')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/gastos');
  });

  it('Esc e o fundo fecham, e o foco volta para o botão Menu', async () => {
    for (const close of [
      () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      () => $('[data-testid="bottom-sheet"] > div')!.click(),
    ]) {
      await setUp(OWNER, true, ShellDock);
      $('[data-dock-menu]')!.focus();
      $('[data-dock-menu]')!.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(document.activeElement?.closest('app-menu-sheet')).not.toBeNull();
      });
      close();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect($('app-menu-sheet')).toBeNull();
      });
      expect(document.activeElement).toBe($('[data-dock-menu]'));
    }
  });

  it('puxar para baixo fecha', async () => {
    stubMedia('reduce');
    stubSheetHeight(700);
    await open(OWNER);
    drag($('[data-sheet-handle]')!, [
      [40, 0],
      [240, 40],
      [560, 80],
    ]);
    await vi.waitFor(() => expect(layout().isMobileOpen()).toBe(false));
  });

  it('é um diálogo com nome, e o X existe para teclado e leitor de tela', async () => {
    await open(OWNER);
    const dialog = $('[role="dialog"]')!;
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('Menu');
    expect($('[data-testid="bottom-sheet-close"]')?.getAttribute('aria-label')).toBe('Fechar');
  });

  it('Novidades leva o número de não lidas', async () => {
    await open(OWNER);
    expect($('[data-menu-badge]')).toBeNull();
    TestBed.inject(NewsUnreadBadgeStore).set(2);
    fixture.detectChanges();
    expect($('[data-menu-badge]')?.textContent?.trim()).toBe('2');
    expect($('[href="/novidades"]')?.getAttribute('aria-label')).toBe('Novidades, 2 novas');
  });

  it('tema: um toque troca', async () => {
    await open(OWNER);
    const toggle = vi.spyOn(TestBed.inject(ThemeService), 'toggle').mockImplementation(() => undefined);
    $('[data-menu-theme]')!.click();
    expect(toggle).toHaveBeenCalledOnce();
  });

  it('Sair: encerra a sessão, fecha e vai para o login', async () => {
    await open(OWNER);
    const logout = vi.spyOn(TestBed.inject(AuthService), 'logout').mockImplementation(() => undefined);
    $('[data-menu-logout]')!.click();
    await fixture.whenStable();
    expect(logout).toHaveBeenCalledOnce();
    expect(layout().isMobileOpen()).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('o bloco do pé abre a troca de empresa ali mesmo, e fecha com a folha', async () => {
    await open(OWNER);
    vi.spyOn(layout(), 'showSwitcher').mockReturnValue(true);
    $('[data-menu-who]')!.click();
    fixture.detectChanges();
    expect($('[data-menu-account] app-company-switcher')).not.toBeNull();
    expect($('[data-menu-who]')!.getAttribute('aria-expanded')).toBe('true');
    layout().closeMobile();
    fixture.detectChanges();
    expect(layout().isTenantOpen()).toBe(false);
  });

  it('administração: o bloco do pé tem o papel, a volta ao app e o Perfil', async () => {
    await open(ADMIN);
    $('[data-menu-who]')!.click();
    fixture.detectChanges();
    const account = $('[data-menu-account]')!;
    expect(account.textContent).toContain('Dono da plataforma');
    expect([...account.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '/dashboard',
      '/perfil',
    ]);
    expect(account.querySelector('app-company-switcher')).toBeNull();
  });

  it('teste grátis: o chip continua no menu da locadora, e só nele', async () => {
    await open(OWNER, { trialLabel: 'Teste · 5 dias' });
    expect($('[data-trial-chip]')?.textContent?.trim()).toBe('Teste · 5 dias');
    await open(ADMIN, { trialLabel: 'Teste · 5 dias' });
    expect($('[data-trial-chip]')).toBeNull();
  });

  describe('linha viva dos cartões', () => {
    const lines = () =>
      [...el().querySelectorAll('[data-menu-line]')].map((n) => n.textContent?.trim());
    const answer = (path: string, body: object) =>
      TestBed.inject(HttpTestingController)
        .expectOne((req) => req.url.endsWith(path))
        .flush(body);

    it('dono: o que falta fazer, e nada inventado enquanto não chega', async () => {
      await open(OWNER);
      expect(lines()).toEqual(['Contatos e CNH', '', 'Despesas do mês', '']);
      answer('/notes', { content: [], total: 3 });
      // Sem o cartão, ninguém pede o número de multas.
      TestBed.inject(HttpTestingController).expectNone((req) => req.url.endsWith('/fines/summary'));
      answer('/inspections/summary', { submitted: 0 });
      fixture.detectChanges();
      expect(lines().slice(1)).toEqual(['3 para hoje', 'Despesas do mês', 'Nada para aprovar']);
    });

    it('sem a barra, o cartão de Multas volta com o número dele', async () => {
      await open({ role: 'OWNER', url: '/alugueis/novo' });
      answer('/fines/summary', { openCount: 1 });
      fixture.detectChanges();
      expect(lines()[2]).toBe('1 em aberto');
    });

    it('a leitura que falha vira a linha fixa, sem aviso na tela', async () => {
      await open({ role: 'OWNER', url: '/alugueis/novo' });
      const toast = vi.spyOn(TestBed.inject(NotificationService), 'error');
      for (const path of ['/notes', '/fines/summary', '/inspections/summary']) {
        TestBed.inject(HttpTestingController)
          .expectOne((req) => req.url.endsWith(path))
          .flush(null, { status: 500, statusText: 'erro' });
      }
      fixture.detectChanges();
      expect(lines().slice(1)).toEqual(['Tarefas e lembretes', 'Consultas e prazos', 'Fotos e aprovação']);
      expect(toast).not.toHaveBeenCalled();
    });

    it('motorista: hoje, a meta e, sem aluguel, a linha fixa', async () => {
      await open(DRIVER);
      answer('/driver/dashboard', {
        today: { incomeCents: 21000, expenseCents: 9600 },
        goals: { configured: true, dailyGoalCents: 25000, today: { percent: 84 } },
      });
      answer('/driver/profile', { name: 'Anderson Exemplo' });
      fixture.detectChanges();
      expect(lines()).toEqual(['R$ 210,00 hoje', 'R$ 96,00 hoje', '84% do dia', 'Carro e cobranças']);
    });

    it('administração: cobranças com falha e chamados abertos', async () => {
      await open(ADMIN);
      answer('/admin/charges', { failedCount: 3, overdueCount: 9 });
      TestBed.inject(HttpTestingController)
        .expectOne((req) => req.url.includes('support') && req.params.get('status') === 'OPEN')
        .flush({ content: [], total: 4 });
      fixture.detectChanges();
      expect(lines()).toEqual(['Contas e planos', '3 paradas', '4 abertos', 'Quem entra e quando']);
    });

    it('o vencimento do aluguel em palavras', () => {
      expect(dueLine('2026-12-22', '2026-12-22')).toBe('Vence hoje');
      expect(dueLine('2026-12-23', '2026-12-22')).toBe('Vence amanhã');
      expect(dueLine('2026-12-26', '2026-12-22')).toBe('Vence sábado');
      expect(dueLine('2026-12-29', '2026-12-22')).toBe('Vence em 29/12');
    });
  });

  it('página nova no modelo do menu, sem lugar no desenho, entra no último grupo', () => {
    const items = [
      { route: '/gastos', label: 'Gastos', icon: '' },
      { label: 'Frota', icon: '', children: [{ route: '/pneus', label: 'Pneus', icon: '' }] },
    ];
    const { cards, groups } = placeMenu('company', items);
    expect(cards).toEqual([]);
    expect(groups.map((g) => [g.title, g.pages.map((p) => p.label)])).toEqual([
      ['Dinheiro', ['Gastos']],
      ['Locadora e você', ['Pneus']],
    ]);
    expect(currentPage(items, '/pneus/1')).toBe('/pneus');
  });
});
