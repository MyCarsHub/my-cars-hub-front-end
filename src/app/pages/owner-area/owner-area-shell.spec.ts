import { Component, OnInit } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LayoutStore } from '../../components/core/layouts/layout.store';
import { ThemeService } from '../../services/theme.service';
import { OwnerAreaShell } from './owner-area-shell';

let loads = 0;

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

  it('entra no tema do app: com "Escuro" salvo a área abre escura, e sair dela volta ao claro', async () => {
    const theme = TestBed.inject(ThemeService);
    theme.setPreference('dark');
    try {
      const harness = await RouterTestingHarness.create('/proprietario');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      harness.fixture.destroy();
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    } finally {
      theme.setPreference('system');
      document.documentElement.classList.remove('dark');
    }
  });

  it('a marca fica sempre no topo: o logo nas duas cores, levando ao início da área', async () => {
    const harness = await RouterTestingHarness.create('/proprietario');
    const root = harness.fixture.nativeElement as HTMLElement;
    const logo = root.querySelector('[data-owner-header] [data-owner-logo]') as HTMLAnchorElement;
    expect(logo.getAttribute('href')).toBe('/proprietario');
    const sources = [...logo.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(sources).toEqual([
      'svg/logo-my-cars-hub-complete.svg',
      'svg/logo-my-cars-hub-complete-dark.svg',
    ]);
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
});
