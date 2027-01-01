import { TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Route,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationBell } from './notification-bell';
import { BellPanel } from './bell-panel';
import { ROUTE_ACCESS } from '../../services/route-access';
import { NotificationBellStore } from './notification-bell.store';
import { openDueAlertsGuard } from './open-due-alerts.guard';
import { ChargesDueService } from '../../services/charges-due.service';
import { chargeDue, chargesDue, dueGroup } from '../../services/charges-due.testing';
import { UiNext } from '../../services/ui-next.service';
import { NotificationFeedService } from '../../services/notification-feed.service';
import { signInStaff } from '../../services/staff-access.testing';
import { AlertsService } from '../../services/alerts.service';
import { AlertSettingsService } from '../../services/alert-settings.service';
import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import { ApiErrorService } from '../../services/api-error.service';
import { routes } from '../../app.routes';
import { isRoleGuard } from '../../services/role.guard';

/** JWT com o claim `role`, como o backend emite (o sino lê o papel do token). */
function signInAs(role: string): void {
  const b64 = btoa(JSON.stringify({ role, exp: Math.floor(Date.now() / 1000) + 3600 }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  sessionStorage.setItem('token', `header.${b64}.signature`);
}


/** O painel é baixado na primeira abertura (`import()`): clica no sino e espera ele aparecer. */
async function openPanel(fixture: {
  detectChanges(): void;
  whenStable(): Promise<unknown>;
  nativeElement: HTMLElement;
}): Promise<void> {
  fixture.nativeElement.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click();
  await waitFor(fixture, '[role="dialog"]');
}

/** Espera um seletor existir (chunks baixados com `import()`), sem relógio fixo. */
async function waitFor(
  fixture: { detectChanges(): void; whenStable(): Promise<unknown>; nativeElement: HTMLElement },
  selector: string,
): Promise<void> {
  fixture.detectChanges();
  for (let i = 0; i < 200 && !fixture.nativeElement.querySelector(selector); i++) {
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 5));
    fixture.detectChanges();
  }
}

/**
 * Sino simples (prancha SimplesC): sem abas. Dono e gerente têm o link "Ver vencimentos" no fim
 * da lista, que abre o painel de vencimentos de sempre; o motorista, que recebe 403 em
 * `/v1/alerts/documents`, não tem o link.
 */
describe('NotificationBell — "Ver vencimentos"', () => {
  let listDocumentAlerts: ReturnType<typeof vi.fn>;

  function configure(): void {
    listDocumentAlerts = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 20, total: 0 }));
    TestBed.configureTestingModule({
      imports: [NotificationBell],
      providers: [
        provideRouter([]),
        {
          provide: NotificationFeedService,
          useValue: {
            items: signal([]),
            loading: signal(false),
            error: signal<string | null>(null),
            unreadCount: signal(2),
            list: vi.fn().mockReturnValue(of({ content: [], page: 0, size: 10, total: 0 })),
            markRead: vi.fn().mockReturnValue(of(void 0)),
            markAllRead: vi.fn().mockReturnValue(of({ count: 0 })),
            startPolling: vi.fn(),
            stopPolling: vi.fn(),
          },
        },
        {
          provide: AlertsService,
          useValue: {
            documentAlerts: signal([]),
            page: signal(0),
            total: signal(0),
            loading: signal(false),
            error: signal<string | null>(null),
            listDocumentAlerts,
          },
        },
        {
          provide: AlertSettingsService,
          useValue: { settings: signal(null), load: vi.fn().mockReturnValue(of({ windows: [30] })) },
        },
        { provide: ApiErrorService, useValue: { claim: vi.fn() } },
      ],
    });
  }

  function render() {
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  const trigger = (host: HTMLElement) =>
    host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
  const seeDue = (host: HTMLElement) =>
    host.querySelector<HTMLButtonElement>('[data-bell-see-due]');

  /** O painel de vencimentos é baixado com `import()`: espera a promessa e redesenha. */
  async function settle(fixture: {
    detectChanges(): void;
    whenStable(): Promise<unknown>;
    nativeElement: HTMLElement;
  }) {
    for (let i = 0; i < 100 && !fixture.nativeElement.querySelector('app-due-alerts-panel'); i++) {
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 10));
      fixture.detectChanges();
    }
  }

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    configure();
  });
  afterEach(() => sessionStorage.clear());

  for (const role of ['OWNER', 'MANAGER'] as const) {
    it(`${role}: sem abas; a lista abre e termina em "Ver vencimentos"`, async () => {
      signInAs(role);
      const { fixture, host } = render();
      await openPanel(fixture);

      expect(host.querySelector('[role="tablist"]')).toBeNull();
      expect(host.querySelector('[role="tab"]')).toBeNull();
      expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Notificações');
      expect(seeDue(host)?.textContent?.trim()).toBe('Ver vencimentos');
    });
  }

  it('DRIVER: sem "Ver vencimentos" (Vencimentos é da frota e 403 para ele)', async () => {
    signInAs('DRIVER');
    const { fixture, host } = render();
    await openPanel(fixture);

    expect(seeDue(host)).toBeNull();
    expect(host.textContent).not.toContain('Vencimentos');
  });

  it('troca de empresa com o sino aberto (pelo teclado): fecha, sem os números da empresa anterior', async () => {
    signInAs('OWNER');
    const { fixture, host } = render();
    await openPanel(fixture);
    seeDue(host)!.click();
    await settle(fixture);
    TestBed.inject(TenantResetRegistry).run();
    fixture.detectChanges();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    const store = TestBed.inject(NotificationBellStore);
    expect(store.open()).toBe(false);
    expect(store.view()).toBe('notificacoes');
  });

  it('o número do sino não muda com aluguel vencendo nem em atraso', async () => {
    signInAs('OWNER');
    const late = Array.from({ length: 30 }, (_, i) => chargeDue({ chargeId: `c${i}`, rentalId: `r${i}` }));
    const read = vi.fn(() => of(chargesDue({ overdue: dueGroup(...late), dueToday: dueGroup(...late) })));
    TestBed.overrideProvider(ChargesDueService, { useValue: { read } });
    TestBed.overrideProvider(UiNext, { useValue: { on: signal(true) } });
    const { fixture, host } = render();
    const badge = () => host.querySelector('[data-bell-count]')!.textContent!.trim();
    expect(badge()).toBe('2');
    await openPanel(fixture);
    seeDue(host)!.click();
    await settle(fixture);
    expect(read).toHaveBeenCalled();
    expect(host.textContent).toContain('30 aluguéis');
    expect(badge()).toBe('2');
    expect(trigger(host).getAttribute('aria-label')).toBe('Notificações, 2 não lidas');
  });

  it.each([
    ['cobranças e aluguéis', { CHARGES: 'VIEW', RENTALS: 'VIEW' }, true],
    ['só veículos', { VEHICLES: 'VIEW' }, true],
    ['só cobranças, sem abrir os aluguéis', { CHARGES: 'VIEW' }, false],
    ['só aluguéis', { RENTALS: 'VIEW' }, false],
  ])('equipe com %s: "Ver vencimentos" %j', async (_n, permissions, sees) => {
    signInStaff(permissions);
    const { fixture, host } = render();
    await openPanel(fixture);
    expect(seeDue(host) !== null).toBe(sees);
  });

  it('"Ver vencimentos" troca a lista pelo painel de vencimentos, e "Voltar" traz a lista', async () => {
    signInAs('OWNER');
    const { fixture, host } = render();
    await openPanel(fixture);

    seeDue(host)!.click();
    fixture.detectChanges();
    expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Vencimentos');
    expect(host.querySelector('[data-bell-list]')).toBeNull();
    await settle(fixture);
    expect(host.querySelector('app-due-alerts-panel')).not.toBeNull();
    expect(listDocumentAlerts).toHaveBeenCalled();

    host.querySelector<HTMLButtonElement>('button[aria-label="Voltar para notificações"]')!.click();
    fixture.detectChanges();
    expect(host.querySelector('[data-bell-list]')).not.toBeNull();
    expect(host.querySelector('app-due-alerts-panel')).toBeNull();
  });

  it('aberto de fora (chip do Dashboard, link antigo) já entra em Vencimentos', async () => {
    signInAs('OWNER');
    const { fixture, host } = render();
    TestBed.inject(NotificationBellStore).openOn('vencimentos');
    await waitFor(fixture, '[role="dialog"]');

    expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Vencimentos');
    await settle(fixture);
    expect(host.querySelector('app-due-alerts-panel')).not.toBeNull();
  });

  it('se o painel de vencimentos não baixar, mostra o erro com "Tentar de novo" (nunca esqueleto eterno)', async () => {
    signInAs('OWNER');
    TestBed.inject(NotificationBellStore).show('vencimentos');
    const fixture = TestBed.createComponent(BellPanel);
    const panel = fixture.componentInstance as unknown as {
      duePanel: { set(v: null): void };
      duePanelFailed: { set(v: boolean): void };
    };
    fixture.detectChanges();
    // Simula a falha do `import()` (arquivo trocado por um deploy): o estado é o que o
    // `catch` grava.
    panel.duePanel.set(null);
    panel.duePanelFailed.set(true);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const error = host.querySelector('[data-due-chunk-error]')!;
    expect(error.getAttribute('role')).toBe('alert');
    error.querySelector('button')!.click();
    await waitFor(fixture, 'app-due-alerts-panel');
    expect(host.querySelector('[data-due-chunk-error]')).toBeNull();
    expect(host.querySelector('app-due-alerts-panel')).not.toBeNull();
  });

  it('o contador é número em fundo tingido, sem bolinha vermelha', async () => {
    signInAs('OWNER');
    const { host } = render();
    const count = trigger(host).querySelector('[data-bell-count]')!;
    expect(count.textContent!.trim()).toBe('2');
    expect(count.className).toContain('bg-primary-500/15');
    expect(count.className).not.toContain('rounded-full');
    expect(trigger(host).innerHTML).not.toContain('bg-rose-600');
  });

  it('variant="bar" (barra de topo do celular) tira a caixa do gatilho', async () => {
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.componentRef.setInput('variant', 'bar');
    fixture.detectChanges();
    const button = trigger(fixture.nativeElement as HTMLElement);
    expect(button.className).not.toContain('shadow-md');
    expect(button.className).not.toContain('border');
  });
});

@Component({ template: '' })
class Stub {}

describe('/alertas abre o sino em Vencimentos', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'dashboard', component: Stub }])],
    });
  });
  afterEach(() => sessionStorage.clear());

  const run = () =>
    TestBed.runInInjectionContext(() =>
      openDueAlertsGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    ) as boolean | UrlTree;

  it('primeira carga (link de fora): cai no Dashboard com o sino aberto em Vencimentos', async () => {
    signInAs('OWNER');
    const result = run();
    expect(result instanceof UrlTree && result.toString()).toBe('/dashboard');
    const store = TestBed.inject(NotificationBellStore);
    expect(store.open()).toBe(true);
    expect(store.view()).toBe('vencimentos');
  });

  it('dentro do app: a página atual fica e o sino abre por cima', async () => {
    signInAs('MANAGER');
    await TestBed.inject(Router).navigateByUrl('/dashboard');
    expect(run()).toBe(false);
    expect(TestBed.inject(NotificationBellStore).open()).toBe(true);
  });

  it('motorista: não abre o sino (o roleGuard da rota o manda embora)', async () => {
    signInAs('DRIVER');
    run();
    expect(TestBed.inject(NotificationBellStore).open()).toBe(false);
  });

  function findAlertas(list: readonly Route[]): Route | undefined {
    for (const route of list) {
      if (route.path === 'alertas') return route;
      const inner = findAlertas(route.children ?? []);
      if (inner) return inner;
    }
    return undefined;
  }

  it('a rota /alertas continua existindo (URL de sempre), com o roleGuard e este guard', async () => {
    const alertas = findAlertas(routes)!;
    expect(alertas).toBeDefined();
    expect(alertas.canActivate).toContain(openDueAlertsGuard);
    expect(alertas.canActivate!.filter(isRoleGuard)).toHaveLength(1);
    expect(alertas.loadComponent).toBeUndefined();
  });

  it('"Ver vencimentos" é exatamente dos papéis que o roleGuard de /alertas deixa entrar', async () => {
    const guard = findAlertas(routes)!.canActivate!.find(isRoleGuard) as CanActivateFn;
    for (const role of ['OWNER', 'MANAGER', 'DRIVER']) {
      signInAs(role);
      const allowed =
        TestBed.runInInjectionContext(() =>
          guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
        ) === true;
      expect(allowed, role).toBe((ROUTE_ACCESS.dueAlerts.roles as readonly string[]).includes(role));
    }
  });
});
