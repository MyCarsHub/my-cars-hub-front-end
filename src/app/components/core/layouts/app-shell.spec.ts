import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Component, signal } from '@angular/core';
import { of } from 'rxjs';
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

import { AppShell, isPageChange } from './app-shell';
import { LayoutStore } from './layout.store';
import { SIDEBAR_WIDTH_COLLAPSED, SIDEBAR_WIDTH_EXPANDED } from '../../sidebar/sidebar-width';
import { BillingAccessService } from '../../../services/billing-access.service';
import { SessionService } from '../../../services/session.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AddedCompanyBlockedReason } from '../../../types/billing-access.types';

/**
 * Cobre o gate do sino no shell: em `/onboarding` (ou com o onboarding ainda
 * incompleto) o sino não monta e o polling do contador nem começa.
 */
describe('AppShell — gate do sino de notificações', () => {
  let startPolling: ReturnType<typeof vi.fn>;

  function configure(onboardingCompleted: boolean): void {
    startPolling = vi.fn();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: SessionService,
          useValue: {
            getItem: () => null,
            setItem: () => void 0,
            isOnboardingCompleted: () => onboardingCompleted,
            isPlatformAdmin: () => false,
            // FIX-0456 — a barra lateral renderiza dentro do shell e decide o
            // menu pelo papel do TOKEN. Sem esta entrada o stub quebra com
            // TypeError, e o teste do sino morreria por um motivo que não é o
            // dele. `null` = sem papel, que é o menu mínimo.
            getCompanyRoleFromToken: () => null,
          },
        },
        {
          provide: ImpersonationService,
          useValue: { active: signal(false) },
        },
        {
          provide: BillingAccessService,
          useValue: {
            load: () => of(null),
            isBlocked: signal(false),
            status: signal(null),
            reason: signal<string | null>(null), blockedReason: signal(null),
          },
        },
        {
          provide: NotificationFeedService,
          useValue: {
            items: signal([]),
            loading: signal(false),
            error: signal<string | null>(null),
            unreadCount: signal(0),
            list: vi.fn().mockReturnValue(of({ content: [], page: 0, size: 10, total: 0 })),
            markRead: vi.fn().mockReturnValue(of(void 0)),
            markAllRead: vi.fn().mockReturnValue(of({ count: 0 })),
            refreshUnreadCount: vi.fn().mockReturnValue(of({ count: 0 })),
            startPolling,
            stopPolling: vi.fn(),
          },
        },
      ],
    });
  }

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('não monta o sino nem inicia o polling com o onboarding incompleto', () => {
    configure(false);
    const host = render();

    expect(host.querySelector('app-notification-bell')).toBeNull();
    expect(startPolling).not.toHaveBeenCalled();
  });

  it('monta o sino dentro de um <header> depois do onboarding concluído', () => {
    configure(true);
    const host = render();

    const header = host.querySelector('header');
    expect(header).not.toBeNull();
    expect(header?.querySelector('app-notification-bell')).not.toBeNull();
    expect(startPolling).toHaveBeenCalled();
  });

  it('o scroller do conteúdo nao pana para o lado (min-w-0 + overflow-x-clip)', () => {
    configure(true);
    const host = render();
    const scroller = host.querySelector<HTMLElement>('main [data-main-scroller]');

    expect(host.querySelector('main')?.className).toContain('min-w-0');
    expect(scroller?.className).toContain('min-w-0');
    expect(scroller?.className).toContain('overflow-x-clip');
    expect(scroller?.className).toContain('overflow-y-auto');
  });

  /**
   * Um rádio `sr-only` da página é `absolute`: se o bloco que o contém for o <main>
   * (`overflow-hidden`), ele fica fora da área visível, o foco rola o <main> e a tela some,
   * sem o usuário conseguir rolar de volta.
   */
  it('o conteúdo da rota se posiciona pelo elemento que rola, nunca pelo <main> que corta', () => {
    configure(true);
    const host = render();
    // A página entra como irmã do <router-outlet>: os ancestrais dos dois são os mesmos.
    const routedParent = host.querySelector('router-outlet')?.parentElement;

    // O jsdom não calcula layout: a classe de posição é o único sinal disponível aqui.
    const containingBlock = routedParent?.closest('.relative, .absolute, .fixed, .sticky');

    expect(containingBlock?.tagName).not.toBe('MAIN');
    expect(containingBlock?.classList.contains('overflow-y-auto')).toBe(true);
  });
});

/**
 * O paywall do shell: o MESMO bloqueio é mostrado a todos, mas só o dono tem o que fazer a
 * respeito. O papel vem do TOKEN (`getCompanyRoleFromToken`), a fonte do `roleGuard` e do
 * `billingAccessGuard`, então a tela nunca manda para `/billing` quem esses guards recusam.
 */
describe('AppShell — paywall por papel', () => {
  // Já baixada, a folha abre na hora, com a máquina ocupada ou não.
  beforeAll(async () => {
    await import('../../added-company-block/added-company-block-sheet');
  });

  function configure(
    role: string | null,
    blocked = true,
    added: AddedCompanyBlockedReason | null = null,
  ): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SessionService,
          useValue: {
            getItem: () => null,
            setItem: () => void 0,
            isOnboardingCompleted: () => true,
            isPlatformAdmin: () => false,
            getCompanyRoleFromToken: () => role,
          },
        },
        { provide: ImpersonationService, useValue: { active: signal(false) } },
        {
          provide: BillingAccessService,
          useValue: {
            load: () => of(null),
            isBlocked: signal(blocked),
            status: signal(null),
            reason: signal<string | null>('TRIAL_EXPIRED'),
            blockedReason: signal(added),
          },
        },
        {
          provide: NotificationFeedService,
          useValue: {
            items: signal([]),
            loading: signal(false),
            error: signal<string | null>(null),
            unreadCount: signal(0),
            list: vi.fn().mockReturnValue(of({ content: [], page: 0, size: 10, total: 0 })),
            markRead: vi.fn().mockReturnValue(of(void 0)),
            markAllRead: vi.fn().mockReturnValue(of({ count: 0 })),
            refreshUnreadCount: vi.fn().mockReturnValue(of({ count: 0 })),
            startPolling: vi.fn(),
            stopPolling: vi.fn(),
          },
        },
      ],
    });
  }

  function render() {
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    return fixture;
  }

  const dialog = (el: HTMLElement): HTMLElement | null =>
    el.querySelector<HTMLElement>('app-paywall-dialog [role="dialog"]');
  const cta = (el: HTMLElement): HTMLButtonElement | null =>
    el.querySelector<HTMLButtonElement>('[data-paywall-cta]');

  beforeEach(() => TestBed.resetTestingModule());

  it('dono: ve "Ver planos" e o CTA leva ao billing com o motivo', () => {
    configure('OWNER');
    const fixture = render();
    const el = fixture.nativeElement as HTMLElement;
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(el.querySelector('#paywall-title')?.textContent).toContain(
      'Seu teste grátis terminou',
    );
    expect(cta(el)?.textContent).toContain('Ver planos');
    cta(el)?.click();
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/billing'], {
      queryParams: { reason: 'TRIAL_EXPIRED' },
    });
  });

  it.each(['MANAGER', 'DRIVER', null])(
    'papel %s: o dialogo diz que so o dono regulariza, sem "Ver planos" e sem ir ao billing',
    (role) => {
      configure(role);
      const fixture = render();
      const el = fixture.nativeElement as HTMLElement;
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      expect(dialog(el)).not.toBeNull();
      expect(el.querySelector('#paywall-title')?.textContent).toContain(
        'Esta empresa está sem plano ativo',
      );
      expect(el.querySelector('#paywall-body')?.textContent).toContain(
        'Só o dono da empresa pode regularizar o plano.',
      );
      expect(dialog(el)?.textContent).not.toContain('Ver planos');

      // The one button only closes the dialog; it navigates nowhere.
      cta(el)?.click();
      fixture.detectChanges();
      expect(navigate).not.toHaveBeenCalled();
      expect(dialog(el)).toBeNull();
    },
  );

  it.each(['OWNER', 'MANAGER'])(
    'locadora adicionada esperando pagamento (%s): a folha própria no lugar do paywall',
    async (role) => {
      configure(role, true, 'AWAITING_OWNER_PAYMENT');
      const fixture = render();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="added-company-block"]')).not.toBeNull();
      });
      const el = fixture.nativeElement as HTMLElement;

      expect(dialog(el)).toBeNull();
      expect(el.querySelector('[data-testid="added-company-block"]')?.textContent).toContain(
        'Aguardando o pagamento do dono',
      );
    },
  );

  it('sem bloqueio nenhum papel ve o dialogo', () => {
    configure('MANAGER', false);
    const fixture = render();
    expect(dialog(fixture.nativeElement as HTMLElement)).toBeNull();
  });
});

/**
 * A barra de topo do MOTORISTA abaixo de lg (protótipo do dono). O que mais pode regredir o
 * dono e o gerente mora aqui — `flex-col`, `--page-top`, a barra montada — então os dois lados
 * são medidos no shell de verdade, não só no `Sidebar`.
 */
describe('AppShell — barra de topo do motorista', () => {
  function configure(role: string): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: SessionService,
          useValue: {
            getItem: () => null,
            setItem: () => void 0,
            isOnboardingCompleted: () => true,
            isPlatformAdmin: () => false,
            getCompanyRoleFromToken: () => role,
          },
        },
        { provide: ImpersonationService, useValue: { active: signal(false) } },
        {
          provide: BillingAccessService,
          useValue: {
            load: () => of(null),
            isBlocked: signal(false),
            status: signal(null),
            reason: signal<string | null>(null), blockedReason: signal(null),
          },
        },
        {
          provide: NotificationFeedService,
          useValue: {
            items: signal([]),
            loading: signal(false),
            error: signal<string | null>(null),
            unreadCount: signal(0),
            list: vi.fn().mockReturnValue(of({ content: [], page: 0, size: 10, total: 0 })),
            markRead: vi.fn().mockReturnValue(of(void 0)),
            markAllRead: vi.fn().mockReturnValue(of({ count: 0 })),
            refreshUnreadCount: vi.fn().mockReturnValue(of({ count: 0 })),
            startPolling: vi.fn(),
            stopPolling: vi.fn(),
          },
        },
      ],
    });
  }

  /** O shell no celular: `ngOnInit` mede a janela, então o modo é forçado DEPOIS dele. */
  function renderMobile(): HTMLElement {
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    TestBed.inject(LayoutStore).setMobile(true);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const frame = (host: HTMLElement) => host.querySelector<HTMLElement>(':scope > div')!;
  const bellRow = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-bell-row]')!;

  beforeEach(() => TestBed.resetTestingModule());

  it('motorista no celular: barra no fluxo, coluna, --page-top do protótipo', () => {
    configure('DRIVER');
    const host = renderMobile();

    expect(host.querySelector('app-driver-top-bar')).not.toBeNull();
    expect(frame(host).classList.contains('flex-col')).toBe(true);
    expect(frame(host).style.getPropertyValue('--page-top')).toBe('1.25rem');
    // Barra de 56px (3.5rem) + a --page-top: o que a captura guiada desconta de 100dvh.
    // ...mais o cartão de cookies, que a rolagem reserva embaixo.
    expect(frame(host).style.getPropertyValue('--page-fill-offset')).toBe('calc(4.75rem + env(safe-area-inset-top) + env(safe-area-inset-bottom) + var(--consent-banner-h, 0px))');
    // A barra é irmã ANTERIOR do <main>: o conteúdo começa abaixo dela.
    expect(host.querySelector('app-driver-top-bar + app-sidebar + main')).not.toBeNull();
  });

  /*
   * Menu novo (13/11): no celular o sino e o tema ficam presos na barra de topo, não rolam
   * com a página. O cabeçalho da página não reserva mais coluna para eles.
   */
  it('motorista no celular: sino e tema presos na barra de topo, título com a largura toda', () => {
    configure('DRIVER');
    const host = renderMobile();
    const actions = host.querySelector('app-driver-top-bar [data-top-bar-actions]');
    expect(actions?.querySelector('app-notification-bell')).not.toBeNull();
    expect(actions?.querySelector('[data-theme-toggle]')).not.toBeNull();
    expect(bellRow(host)).toBeNull();
    expect(frame(host).style.getPropertyValue('--page-header-end')).toBe('');
  });

  /*
   * Review M1: o sino `sticky` flutuava sobre a página rolada e cobria kebabs e barras de
   * ferramentas à direita. Agora ele mora numa faixa própria, IRMÃ do scroller: a página
   * rola embaixo dela e nada passa por baixo do sino.
   */
  it('no computador o sino fica numa faixa própria, fora do scroller (não cobre a página)', () => {
    configure('OWNER');
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    TestBed.inject(LayoutStore).setMobile(false);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const header = bellRow(host).closest('header')!;
    const scroller = host.querySelector('main [data-main-scroller]')!;
    expect(header.classList.contains('shrink-0')).toBe(true);
    expect(header.classList.contains('sticky')).toBe(false);
    expect(header.classList.contains('absolute')).toBe(false);
    expect(scroller.contains(header)).toBe(false);
    expect(header.nextElementSibling).toBe(scroller);
    expect(bellRow(host).querySelector('app-notification-bell')).not.toBeNull();
    expect(frame(host).style.getPropertyValue('--page-top-lg')).toBe('0.75rem');
    expect(frame(host).style.getPropertyValue('--page-header-end')).toBe('');
  });

  /*
   * Review H1: a sidebar passou a 300/76px e a margem do conteúdo ficou em 260/72 — o menu
   * cobria 40px de toda página. As duas vêm agora das mesmas constantes; aqui a igualdade é
   * medida no DOM, nos dois estados.
   */
  it('a margem do conteúdo é a largura da sidebar, aberta e recolhida', async () => {
    configure('OWNER');
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    const layout = TestBed.inject(LayoutStore);
    layout.setMobile(false);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const main = () => host.querySelector<HTMLElement>('main')!;
    const aside = () => host.querySelector<HTMLElement>('aside.app-sidebar')!;

    expect(main().style.marginLeft).toBe(SIDEBAR_WIDTH_EXPANDED);
    expect(aside().style.width).toBe(SIDEBAR_WIDTH_EXPANDED);

    layout.isCollapsed.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(main().style.marginLeft).toBe(SIDEBAR_WIDTH_COLLAPSED);
    expect(aside().style.width).toBe(SIDEBAR_WIDTH_COLLAPSED);
    expect(layout.sidebarWidth()).toBe(SIDEBAR_WIDTH_COLLAPSED);
  });

  it('o shell monta a sidebar do app como gaveta modal (Tab preso, Esc fecha)', () => {
    configure('OWNER');
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    TestBed.inject(LayoutStore).setMobile(true);
    TestBed.inject(LayoutStore).openMobile();
    fixture.detectChanges();
    const drawer = (fixture.nativeElement as HTMLElement).querySelector('aside.app-sidebar')!;
    expect(drawer.getAttribute('role')).toBe('dialog');
    expect(drawer.getAttribute('aria-modal')).toBe('true');
  });

  /*
   * O ☰ do dono era `fixed` e rolava POR CIMA do conteúdo (cobria o «Abrir contrato»). Agora o
   * dono tem a MESMA barra no fluxo do motorista: o conteúdo começa abaixo dela e não existe
   * nenhum botão de menu fixed.
   */
  it.each(['OWNER', 'MANAGER'])('%s no celular: mesma barra no fluxo do motorista, nenhum ☰ fixed', (role) => {
    configure(role);
    const host = renderMobile();

    expect(host.querySelector('app-driver-top-bar')).not.toBeNull();
    expect(host.querySelector('app-driver-top-bar + app-sidebar + main')).not.toBeNull();
    expect(frame(host).classList.contains('flex-col')).toBe(true);
    expect(frame(host).style.getPropertyValue('--page-top')).toBe('1.25rem');
    expect(host.querySelector('app-driver-top-bar app-notification-bell')).not.toBeNull();
    const menus = host.querySelectorAll('button[aria-label="Abrir menu"]');
    expect(menus.length).toBe(1);
    expect(menus[0].closest('app-driver-top-bar')).not.toBeNull();
    expect(host.querySelector('button.fixed')).toBeNull();
  });

  it('dono no desktop: sem barra, sem coluna, sem --page-top', () => {
    configure('OWNER');
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    TestBed.inject(LayoutStore).setMobile(false);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('app-driver-top-bar')).toBeNull();
    expect(frame(host).classList.contains('flex-col')).toBe(false);
    expect(frame(host).style.getPropertyValue('--page-top')).toBe('');
  });

  /*
   * O cartão de cookies é `fixed`, e dentro do shell o body não rola: o respiro do body não chega
   * ao <main>. O cartão flutua ACIMA da barra de baixo, então o quadro fica inteiro e é a rolagem
   * que reserva as duas alturas: sem isso o fim de toda tela (e as barras `sticky bottom-0` da
   * vistoria) ficaria por baixo dele.
   */
  it('a rolagem do shell termina ACIMA do banner de cookies (soma --consent-banner-h)', () => {
    configure('DRIVER');
    const host = renderMobile();
    expect(frame(host).classList.contains('h-dvh')).toBe(true);
    expect(
      host
        .querySelector('[data-main-scroller]')!
        .classList.contains('pb-[calc(var(--dock-h,0px)+var(--consent-banner-h,0px))]'),
    ).toBe(true);
  });

  it('motorista no desktop: sem barra (a sidebar é o menu)', () => {
    configure('DRIVER');
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    TestBed.inject(LayoutStore).setMobile(false);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('app-driver-top-bar')).toBeNull();
    expect(frame(host).style.getPropertyValue('--page-top')).toBe('');
  });
});


/*
 * O conteúdo rola num scroller próprio (o body fica travado), então a restauração de rolagem do
 * roteador não o alcança: abrir Empresas do fim da Visão geral caía no fim de Empresas (19/11).
 */
describe('AppShell — rolagem ao trocar de página', () => {
  it('isPageChange: só o caminho conta; query e âncora mantêm a posição', () => {
    expect(isPageChange('/admin', '/admin/companies')).toBe(true);
    expect(isPageChange('/admin/companies?segmento=trial', '/admin/companies/7')).toBe(true);
    expect(isPageChange('/admin/companies', '/admin/companies?segmento=trial')).toBe(false);
    expect(isPageChange('/admin/companies?segmento=trial', '/admin/companies?segmento=pagante')).toBe(false);
    expect(isPageChange('/ajuda', '/ajuda#pagamentos')).toBe(false);
    expect(isPageChange(null, '/admin')).toBe(false);
  });

  @Component({ template: '<p>página</p>' })
  class Blank {}

  function setup() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([
          { path: 'a', component: Blank },
          { path: 'b', component: Blank },
        ]),
        provideNoopAnimations(),
        {
          provide: SessionService,
          useValue: {
            getItem: () => null,
            setItem: () => void 0,
            isOnboardingCompleted: () => false,
            isPlatformAdmin: () => false,
            getCompanyRoleFromToken: () => null,
          },
        },
        { provide: ImpersonationService, useValue: { active: signal(false) } },
        {
          provide: BillingAccessService,
          useValue: { load: () => of(null), isBlocked: signal(false), status: signal(null), reason: signal<string | null>(null), blockedReason: signal(null) },
        },
      ],
    });
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    const scroller = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('main [data-main-scroller]')!;
    // jsdom não rola: um scrollTop gravável faz o papel da posição.
    Object.defineProperty(scroller, 'scrollTop', { value: 0, writable: true });
    return { fixture, scroller, router: TestBed.inject(Router) };
  }

  it('outra página começa no topo; a mesma página com outra query mantém a rolagem', async () => {
    const { fixture, scroller, router } = setup();
    await router.navigateByUrl('/a');
    fixture.detectChanges();

    scroller.scrollTop = 800;
    await router.navigateByUrl('/a?filtro=1');
    expect(scroller.scrollTop).toBe(800);

    await router.navigateByUrl('/b');
    expect(scroller.scrollTop).toBe(0);

    scroller.scrollTop = 500;
    await router.navigateByUrl('/b#fim');
    expect(scroller.scrollTop).toBe(500);
  });
});
