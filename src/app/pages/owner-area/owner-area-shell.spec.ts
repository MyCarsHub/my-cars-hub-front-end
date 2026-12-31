import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LayoutStore } from '../../components/core/layouts/layout.store';
import { ThemeService } from '../../services/theme.service';
import { OwnerAreaShell } from './owner-area-shell';
import { OWNER_SHEET_QUERY } from './owner-account-focus';

let loads = 0;

/** Stand-in for `AppShell`: a área da locadora também segura o tema do app enquanto existe. */
@Component({ template: 'app' })
class FakeAppShell {
  constructor() {
    const theme = inject(ThemeService);
    theme.enterApp();
    inject(DestroyRef).onDestroy(() => theme.leaveApp());
  }
}

@Component({ template: 'login' })
class FakeLogin {}

/** Faz o `matchMedia` responder "celular" (folha) ou "computador" (balão). */
function viewport(sheet: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: sheet && query === OWNER_SHEET_QUERY, media: query }),
  });
}

/** Stand-in for a tab: counts how many times it fetched (one `ngOnInit` = one fetch). */
@Component({ template: 'tab' })
class FakeTab implements OnInit {
  ngOnInit(): void {
    loads++;
  }
}

describe('OwnerAreaShell — troca entre duas empresas de proprietário', () => {
  beforeEach(() => {
    loads = 0;
    sessionStorage.clear();
    sessionStorage.setItem('selectedCompanyId', 'company-a');
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          {
            path: 'proprietario',
            component: OwnerAreaShell,
            children: [{ path: '', component: FakeTab }],
          },
          { path: 'dashboard', component: FakeAppShell },
          { path: 'login', component: FakeLogin },
        ]),
      ],
    });
  });

  afterEach(() => sessionStorage.clear());

  it('mudou a empresa da sessão: a aba é recriada e busca de novo, na mesma URL', async () => {
    const harness = await RouterTestingHarness.create('/proprietario');
    expect(loads).toBe(1);

    // O que `LayoutStore.commitTenant` faz ao trocar de A para B (ambas VEHICLE_OWNER).
    TestBed.inject(LayoutStore).currentCompanyId.set('company-b');
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(loads).toBe(2);
    expect(harness.routeNativeElement?.textContent).toContain('tab');
  });

  it('a mesma empresa não recria nada', async () => {
    const harness = await RouterTestingHarness.create('/proprietario');
    TestBed.inject(LayoutStore).currentCompanyId.set('company-a');
    harness.detectChanges();
    expect(loads).toBe(1);
  });

  it('"Outros perfis" diz o nome do acesso da equipe, não "Equipe"', async () => {
    const companies = [
      { companyId: 'company-a', companyName: 'Locadora A', role: 'VEHICLE_OWNER' },
      { companyId: 'company-f', companyName: 'Locadora F', role: 'STAFF' },
    ];
    sessionStorage.setItem('userCompanies', JSON.stringify(companies));
    const harness = await RouterTestingHarness.create('/proprietario');
    const root = harness.fixture.nativeElement as HTMLElement;
    TestBed.inject(HttpTestingController)
      .expectOne((r) => r.url.endsWith('/auth/memberships'))
      .flush({
        memberships: companies.map((c) => ({
          ...c,
          roleLabel: c.role === 'STAFF' ? 'Financeiro' : 'Proprietário',
          status: 'ACTIVE',
        })),
      });
    root.querySelector<HTMLButtonElement>('[data-owner-account]')!.click();
    harness.detectChanges();
    const other = root.querySelector('[data-owner-switch]')!;
    expect(other.textContent).toContain('Financeiro');
    expect(other.textContent).not.toContain('Equipe');
  });

  it('menu da conta: abre com o foco dentro, Escape fecha e devolve o foco ao botão', async () => {
    const harness = await RouterTestingHarness.create('/proprietario');
    const root = harness.fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    try {
      const trigger = root.querySelector('[data-owner-account]') as HTMLButtonElement;
      trigger.click();
      harness.detectChanges();
      await harness.fixture.whenStable();
      const menu = root.querySelector('#owner-account-menu') as HTMLElement;
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      expect(menu.contains(document.activeElement)).toBe(true);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      harness.detectChanges();
      expect(root.querySelector('#owner-account-menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      root.remove();
    }
  });

  it('Escape com o menu fechado não faz nada (o ouvinte só existe enquanto aberto)', async () => {
    const harness = await RouterTestingHarness.create('/proprietario');
    const root = harness.fixture.nativeElement as HTMLElement;
    const spy = vi.spyOn(document, 'removeEventListener');
    const add = vi.spyOn(document, 'addEventListener');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    harness.detectChanges();
    expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(0);
    (root.querySelector('[data-owner-account]') as HTMLButtonElement).click();
    harness.detectChanges();
    expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
    (root.querySelector('[data-owner-account]') as HTMLButtonElement).click();
    harness.detectChanges();
    expect(spy.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
    spy.mockRestore();
    add.mockRestore();
  });

  it('é escura sempre, até com "Claro" salvo; sair dela volta ao claro sem tocar na escolha', async () => {
    const theme = TestBed.inject(ThemeService);
    theme.setPreference('light');
    try {
      const harness = await RouterTestingHarness.create('/proprietario');
      const root = harness.fixture.nativeElement as HTMLElement;
      expect(root.querySelector('app-owner-area-shell')?.classList.contains('dark')).toBe(true);
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(root.querySelector('app-theme-toggle')).toBeNull();
      harness.fixture.destroy();
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(theme.preference()).toBe('light');
    } finally {
      theme.setPreference('system');
      document.documentElement.classList.remove('dark');
    }
  });

  it('visual novo: vale nesta casca também, e sai com ela', async () => {
    sessionStorage.setItem('features', '["NEW_INTERFACE"]');
    const harness = await RouterTestingHarness.create('/proprietario');
    expect(document.documentElement.classList.contains('ui-next')).toBe(true);
    harness.fixture.destroy();
    expect(document.documentElement.classList.contains('ui-next')).toBe(false);
  });

  it('a marca fica sempre no topo: o logo claro sobre o fundo escuro, levando ao início da área', async () => {
    const harness = await RouterTestingHarness.create('/proprietario');
    const root = harness.fixture.nativeElement as HTMLElement;
    const logo = root.querySelector('[data-owner-header] [data-owner-logo]') as HTMLAnchorElement;
    expect(logo.getAttribute('href')).toBe('/proprietario');
    const sources = [...logo.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(sources).toEqual(['svg/logo-my-cars-hub-complete-dark.svg']);
  });

  it('menu da conta fica fora do cabeçalho (o desfoque dele prenderia a folha do celular)', async () => {
    const harness = await RouterTestingHarness.create('/proprietario');
    const root = harness.fixture.nativeElement as HTMLElement;
    (root.querySelector('[data-owner-account]') as HTMLButtonElement).click();
    harness.detectChanges();
    const menu = root.querySelector('#owner-account-menu') as HTMLElement;
    expect(menu.closest('[data-owner-header]')).toBeNull();
    expect(menu.getAttribute('role')).toBe('dialog');
  });

  describe('tema ao sair da área', () => {
    afterEach(() => {
      TestBed.inject(ThemeService).setPreference('system');
      document.documentElement.classList.remove('dark');
    });

    it('Sair (logout) leva ao /login e solta o tema do app: o <html> volta ao claro', async () => {
      TestBed.inject(ThemeService).setPreference('dark');
      const harness = await RouterTestingHarness.create('/proprietario');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      const root = harness.fixture.nativeElement as HTMLElement;
      (root.querySelector('[data-owner-account]') as HTMLButtonElement).click();
      harness.detectChanges();
      const sair = [...root.querySelectorAll<HTMLButtonElement>('#owner-account-menu button')].find(
        (b) => b.textContent?.includes('Sair'),
      ) as HTMLButtonElement;
      sair.click();
      await harness.fixture.whenStable();
      expect(harness.routeNativeElement?.textContent).toContain('login');
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    it('troca para a locadora (AppShell): vale de novo a escolha da pessoa (aqui, Escuro)', async () => {
      TestBed.inject(ThemeService).setPreference('dark');
      const harness = await RouterTestingHarness.create('/proprietario');
      await harness.navigateByUrl('/dashboard');
      expect(harness.routeNativeElement?.textContent).toContain('app');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });
  });

  describe('menu da conta: celular é modal, computador fecha com o foco fora', () => {
    afterEach(() => Reflect.deleteProperty(window, 'matchMedia'));

    async function openMenu() {
      const harness = await RouterTestingHarness.create('/proprietario');
      const root = harness.fixture.nativeElement as HTMLElement;
      document.body.appendChild(root);
      const trigger = root.querySelector('[data-owner-account]') as HTMLButtonElement;
      trigger.click();
      harness.detectChanges();
      await harness.fixture.whenStable();
      const menu = root.querySelector('#owner-account-menu') as HTMLElement;
      return { harness, root, trigger, menu };
    }

    it('celular: aria-modal e o Tab no último item volta ao primeiro (e Shift+Tab ao contrário)', async () => {
      viewport(true);
      const { root, menu } = await openMenu();
      try {
        expect(menu.getAttribute('aria-modal')).toBe('true');
        const items = [...menu.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
        const first = items[0];
        const last = items[items.length - 1];
        last.focus();
        const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
        last.dispatchEvent(tab);
        expect(tab.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(first);
        const back = new KeyboardEvent('keydown', {
          key: 'Tab',
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        });
        first.dispatchEvent(back);
        expect(document.activeElement).toBe(last);
      } finally {
        root.remove();
      }
    });

    it('computador: sem aria-modal, e o foco saindo do balão fecha o menu', async () => {
      viewport(false);
      const { harness, root, trigger, menu } = await openMenu();
      try {
        expect(menu.hasAttribute('aria-modal')).toBe(false);
        const outside = root.querySelector('[data-owner-logo]') as HTMLElement;
        const item = menu.querySelector('button') as HTMLButtonElement;
        item.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }));
        harness.detectChanges();
        expect(root.querySelector('#owner-account-menu')).toBeNull();
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
      } finally {
        root.remove();
      }
    });

    it('computador: foco indo para o botão do avatar não fecha (o clique nele já alterna)', async () => {
      viewport(false);
      const { harness, root, trigger, menu } = await openMenu();
      try {
        const item = menu.querySelector('button') as HTMLButtonElement;
        item.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: trigger }));
        harness.detectChanges();
        expect(root.querySelector('#owner-account-menu')).not.toBeNull();
      } finally {
        root.remove();
      }
    });
  });
});
