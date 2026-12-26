import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { Sidebar } from './sidebar';
import { LayoutStore, Tenant } from '../core/layouts/layout.store';
import { environment } from '../../../environments/environment';
import type { CompanyAchievements } from '../../types/achievements.types';

// The worker is reused: a lazy import still open at the end breaks that file for the next specs.
afterAll(() => vi.dynamicImportSettled());

const URL = `${environment.apiUrl}/companies/me/achievements`;

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StubPage {}

function fakeToken(role: string): string {
  const payload = { role, companyId: 'c-1', exp: Math.floor(Date.now() / 1000) + 3600 };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `header.${b64}.signature`;
}

const TENANT: Tenant = { id: 'c-1', name: 'Locadora Exemplo', role: 'OWNER', initial: 'L' };

const STARTER: CompanyAchievements = {
  level: {
    code: 'STARTER',
    name: 'Locadora iniciante',
    next: { code: 'ACTIVE', name: 'Locadora ativa', missingSeals: [] },
  },
  checklist: { steps: [], completed: false },
  reminders: [],
  seals: [],
};

/** Prancha `SelosMenuDesk`/`SelosMenuCel`: selo do nível, 24 px, ao lado do nome da empresa. */
describe('Sidebar — selo do nível (canvas de selos, 07/12)', () => {
  // Já baixados, os `import()` do menu respondem na hora, com a máquina ocupada ou não.
  beforeAll(async () => {
    await import('../achievements/sidebar-level-seal');
    await import('../achievements/sidebar-checklist');
  });
  beforeEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    sessionStorage.clear();
  });

  function setup(opts: { role: string; listed: boolean; collapsed?: boolean }) {
    sessionStorage.setItem('token', fakeToken(opts.role));
    if (opts.listed) sessionStorage.setItem('features', JSON.stringify(['COMPANY_ACHIEVEMENTS']));
    TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [
        provideRouter([{ path: '**', component: StubPage }]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const layout = TestBed.inject(LayoutStore);
    layout.tenants.set([{ ...TENANT, role: opts.role }]);
    layout.selectedTenant.set({ ...TENANT, role: opts.role });
    layout.isCollapsed.set(opts.collapsed ?? false);
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  async function settle(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }) {
    // O selo vem por `import()`: dá algumas voltas ao relógio para o módulo chegar.
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  it('chave fora da lista: bloco da empresa como antes, sem GET', async () => {
    const { fixture, host } = setup({ role: 'OWNER', listed: false });
    await settle(fixture);
    TestBed.inject(HttpTestingController).expectNone(URL);
    expect(host.querySelector('app-sidebar-level-seal')).toBeNull();
    expect(host.textContent).toContain('Locadora Exemplo');
  });

  it('dono com a chave: o selo do Nível 1 aparece ao lado do nome, com o nome do nível', async () => {
    const { fixture, host } = setup({ role: 'OWNER', listed: true });
    await settle(fixture);
    TestBed.inject(HttpTestingController).expectOne(URL).flush(STARTER);
    await settle(fixture);

    const seal = host.querySelector('[data-level-seal]')!;
    expect(seal).not.toBeNull();
    expect(seal.getAttribute('title')).toBe('Nível 1: Locadora iniciante');
    const svg = seal.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe('24');
    expect(svg.getAttribute('aria-label')).toBe('Nível 1: Locadora iniciante');
    // mesma linha do nome
    expect(seal.parentElement!.parentElement!.textContent).toContain('Locadora Exemplo');
  });

  it('menu recolhido: só o selo (sem o nome), com o nível no tooltip', async () => {
    const { fixture, host } = setup({ role: 'OWNER', listed: true, collapsed: true });
    await settle(fixture);
    TestBed.inject(HttpTestingController).expectOne(URL).flush(STARTER);
    await settle(fixture);
    const seal = host.querySelector('[data-level-seal]')!;
    expect(seal.getAttribute('title')).toBe('Nível 1: Locadora iniciante');
    expect(host.querySelector('[data-header-role]')).toBeNull();
  });

  it('GET falho: nada aparece e não há nova tentativa', async () => {
    const { fixture, host } = setup({ role: 'OWNER', listed: true });
    await settle(fixture);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Server Error' });
    await settle(fixture);
    http.expectNone(URL);
    expect(host.querySelector('[data-level-seal]')).toBeNull();
  });

  it('motorista: sem selo e sem GET', async () => {
    const { fixture, host } = setup({ role: 'DRIVER', listed: true });
    await settle(fixture);
    TestBed.inject(HttpTestingController).expectNone(URL);
    expect(host.querySelector('app-sidebar-level-seal')).toBeNull();
  });
});
