import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { Sidebar } from './sidebar';
import { LayoutStore, Tenant } from '../core/layouts/layout.store';
import { ChecklistSheetStore } from '../achievements/checklist-sheet.store';
import { BOTTOM_SHEET_LEAVE_MS } from '../core/bottom-sheet/bottom-sheet';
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

function starter(completed = false): CompanyAchievements {
  return {
    level: {
      code: 'STARTER',
      name: 'Locadora iniciante',
      next: { code: 'ACTIVE', name: 'Locadora ativa', missingSeals: ['FIRST_RENTAL'] },
    },
    checklist: {
      steps: [
        { code: 'FIRST_VEHICLE', done: true },
        { code: 'FIRST_DRIVER', done: completed },
        { code: 'FIRST_RENTAL', done: completed },
      ],
      completed,
    },
    reminders: [
      { code: 'AUTO_CHARGE', done: false },
      { code: 'COMPANY_PROFILE', done: false },
    ],
    seals: [],
  };
}

/**
 * Canvas "Checklist: onde fica" (08/12), opção A: chip "Passo X de 4" embaixo do bloco da
 * empresa (`ChkADesk`, `ChkACelMenu`), que abre a folha dos passos (`ChkACelFolha`).
 */
describe('Sidebar — chip "Passo X de 4" e a folha dos passos', () => {
  // O menu traz o chip por `import()`. Carregado aqui antes, o `import()` do menu resolve na
  // hora: com a suíte inteira rodando em paralelo, a primeira carga passava das voltas do
  // `settle` e o primeiro teste não achava o chip.
  beforeAll(async () => {
    await import('../achievements/sidebar-checklist');
  });

  beforeEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.inject(ChecklistSheetStore).close();
    TestBed.inject(HttpTestingController).verify();
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  function setup(opts: { role: string; listed: boolean; collapsed?: boolean; mobile?: boolean }) {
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
    if (opts.mobile) {
      layout.isMobile.set(true);
      layout.isMobileOpen.set(true);
    }
    const fixture = TestBed.createComponent(Sidebar);
    fixture.componentRef.setInput('modalDrawer', true);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement, layout };
  }

  async function settle(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }) {
    // O chip e a folha vêm por `import()`: dá algumas voltas ao relógio para o módulo chegar.
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  async function loaded(opts: Parameters<typeof setup>[0], data: unknown = starter()) {
    const ctx = setup(opts);
    await settle(ctx.fixture);
    TestBed.inject(HttpTestingController).expectOne(URL).flush(data as object);
    await settle(ctx.fixture);
    return ctx;
  }

  /** A folha abre: o checklist busca de novo (um GET). */
  function refreshed(data: unknown = starter()) {
    TestBed.inject(HttpTestingController).expectOne(URL).flush(data as object);
  }

  it('chave fora da lista: sem chip, sem folha e sem GET', async () => {
    const { fixture, host } = setup({ role: 'OWNER', listed: false });
    await settle(fixture);
    TestBed.inject(HttpTestingController).expectNone(URL);
    expect(host.querySelector('[data-step-chip]')).toBeNull();
    expect(host.querySelector('app-checklist-sheet-host')).toBeNull();
  });

  it('dono com a chave: "Passo 3 de 4" numa linha própria, logo abaixo do bloco da empresa', async () => {
    const { host } = await loaded({ role: 'OWNER', listed: true });
    const chip = host.querySelector<HTMLButtonElement>('[data-step-chip]')!;
    expect(chip).not.toBeNull();
    expect(chip.tagName).toBe('BUTTON');
    expect(chip.textContent!.trim()).toBe('Passo 3 de 4');
    expect(chip.getAttribute('aria-label')).toBe('Passo 3 de 4: ver os passos');
    expect(chip.getAttribute('aria-haspopup')).toBe('dialog');
    // fora do bloco da empresa (que, com mais de uma empresa, é o botão de troca), alinhado com o nome
    const company = host.querySelector('[data-header-role]')!.closest('.min-h-14')!;
    expect(company.contains(chip)).toBe(false);
    expect(company.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chip.className).toContain('ml-16');
    expect(chip.className).toContain('min-h-11');
    // o chip laranja do "Agora", só texto
    const pill = chip.querySelector('app-status-chip')!;
    expect(pill.className).toContain('bg-primary-50');
    expect(pill.children).toHaveLength(0);
  });

  it('tocar no chip abre a folha com os passos e o "Quando puder" (dono vê os dados da empresa)', async () => {
    const { fixture, host } = await loaded({ role: 'OWNER', listed: true });
    expect(host.querySelector('[data-checklist-sheet]')).toBeNull();
    host.querySelector<HTMLButtonElement>('[data-step-chip]')!.click();
    fixture.detectChanges();
    refreshed();
    fixture.detectChanges();
    const sheet = host.querySelector('[data-checklist-sheet]')!;
    expect(sheet).not.toBeNull();
    expect(host.querySelector('[role="dialog"] h2')!.textContent!.trim()).toBe('Comece por aqui');
    expect(sheet.querySelector('app-step-progress')!.getAttribute('aria-valuetext')).toBe(
      'Passo 3 de 4',
    );
    expect(sheet.querySelector('[data-reminder="COMPANY_PROFILE"]')).not.toBeNull();
  });

  it('gerente: a folha não mostra "Completar os dados da empresa"', async () => {
    const { fixture, host } = await loaded({ role: 'MANAGER', listed: true });
    host.querySelector<HTMLButtonElement>('[data-step-chip]')!.click();
    fixture.detectChanges();
    refreshed();
    fixture.detectChanges();
    expect(host.querySelector('[data-reminder="AUTO_CHARGE"]')).not.toBeNull();
    expect(host.querySelector('[data-reminder="COMPANY_PROFILE"]')).toBeNull();
  });

  it('o "Ver os passos" do Dashboard (a mesma folha) abre pelo menu', async () => {
    const { fixture, host } = await loaded({ role: 'OWNER', listed: true });
    TestBed.inject(ChecklistSheetStore).open();
    fixture.detectChanges();
    refreshed();
    fixture.detectChanges();
    expect(host.querySelector('[data-checklist-sheet]')).not.toBeNull();
  });

  it('gaveta do celular: o chip fecha a gaveta e a folha abre fora dela', async () => {
    const { fixture, host, layout } = await loaded({ role: 'OWNER', listed: true, mobile: true });
    const drawer = host.querySelector('aside')!;
    const chip = host.querySelector<HTMLButtonElement>('[data-step-chip]')!;
    expect(drawer.contains(chip)).toBe(true);
    chip.click();
    fixture.detectChanges();
    refreshed();
    fixture.detectChanges();
    expect(layout.isMobileOpen()).toBe(false);
    const sheet = host.querySelector('[data-checklist-sheet]')!;
    expect(sheet).not.toBeNull();
    expect(sheet.closest('aside')).toBeNull();
  });

  it('navegar depois de um passo atualiza o chip (um GET por navegação)', async () => {
    const { fixture, host } = await loaded({ role: 'OWNER', listed: true });
    expect(host.querySelector('[data-step-chip]')!.textContent!.trim()).toBe('Passo 3 de 4');

    // motorista salvo: o cadastro leva ao detalhe dele
    await TestBed.inject(Router).navigateByUrl('/motoristas/m-1');
    const data = starter();
    data.checklist.steps[1] = { code: 'FIRST_DRIVER', done: true };
    TestBed.inject(HttpTestingController).expectOne(URL).flush(data);
    await settle(fixture);
    expect(host.querySelector('[data-step-chip]')!.textContent!.trim()).toBe('Passo 4 de 4');

    // abrir a folha logo depois mostra o passo novo, sem cadastrar o motorista de novo
    host.querySelector<HTMLButtonElement>('[data-step-chip]')!.click();
    fixture.detectChanges();
    refreshed(data);
    fixture.detectChanges();
    expect(host.querySelector('[data-step="FIRST_DRIVER"]')!.textContent).toContain('Feito');
    expect(host.querySelector('[data-step="FIRST_RENTAL"]')!.textContent).toContain('Agora');
  });

  it('com os 4 passos feitos, navegar não busca de novo', async () => {
    const { fixture } = await loaded({ role: 'OWNER', listed: true }, starter(true));
    await TestBed.inject(Router).navigateByUrl('/alugueis');
    await settle(fixture);
    TestBed.inject(HttpTestingController).expectNone(URL);
  });

  async function closeSheet(fixture: { detectChanges(): void }, host: HTMLElement) {
    host.querySelector<HTMLButtonElement>('[data-testid="bottom-sheet-close"]')!.click();
    await new Promise((resolve) => setTimeout(resolve, BOTTOM_SHEET_LEAVE_MS + 40));
    fixture.detectChanges();
  }

  it('computador: o foco entra na folha e volta para o chip ao fechar', async () => {
    const { fixture, host } = await loaded({ role: 'OWNER', listed: true });
    const chip = host.querySelector<HTMLButtonElement>('[data-step-chip]')!;
    chip.focus();
    chip.click();
    fixture.detectChanges();
    refreshed();
    fixture.detectChanges();
    expect(host.querySelector('[role="dialog"]')!.contains(document.activeElement)).toBe(true);

    await closeSheet(fixture, host);
    expect(host.querySelector('[data-checklist-sheet]')).toBeNull();
    expect(document.activeElement).toBe(chip);
  });

  it('gaveta do celular: o chip some com a gaveta, e o foco volta para o botão do menu', async () => {
    const { fixture, host, layout } = await loaded({ role: 'OWNER', listed: true, mobile: true });
    // a gaveta reabre a partir do botão do menu (o ☰ mora na barra de topo, fora do menu)
    layout.isMobileOpen.set(false);
    fixture.detectChanges();
    const burger = document.createElement('button');
    burger.textContent = 'Abrir menu';
    document.body.appendChild(burger);
    burger.focus();
    layout.isMobileOpen.set(true);
    await settle(fixture);

    const chip = host.querySelector<HTMLButtonElement>('[data-step-chip]')!;
    chip.focus();
    chip.click();
    fixture.detectChanges();
    refreshed();
    await settle(fixture);
    expect(layout.isMobileOpen()).toBe(false);
    expect(host.querySelector('[role="dialog"]')!.contains(document.activeElement)).toBe(true);

    await closeSheet(fixture, host);
    expect(document.activeElement).toBe(burger);
  });

  it('os 4 passos feitos: o chip some (e a folha não abre)', async () => {
    const { fixture, host } = await loaded({ role: 'OWNER', listed: true }, starter(true));
    expect(host.querySelector('[data-step-chip]')).toBeNull();
    const store = TestBed.inject(ChecklistSheetStore);
    store.open();
    fixture.detectChanges();
    refreshed(starter(true));
    fixture.detectChanges();
    expect(host.querySelector('[data-checklist-sheet]')).toBeNull();
    expect(store.isOpen()).toBe(false);
  });

  it('GET falho: nada aparece e não há nova tentativa', async () => {
    const { fixture, host } = setup({ role: 'OWNER', listed: true });
    await settle(fixture);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Server Error' });
    await settle(fixture);
    http.expectNone(URL);
    expect(host.querySelector('[data-step-chip]')).toBeNull();
  });

  it('menu recolhido: sem o chip (só o selo do nível)', async () => {
    const { host } = await loaded({ role: 'OWNER', listed: true, collapsed: true });
    expect(host.querySelector('[data-step-chip]')).toBeNull();
  });

  it('motorista: sem chip e sem GET', async () => {
    const { fixture, host } = setup({ role: 'DRIVER', listed: true });
    await settle(fixture);
    TestBed.inject(HttpTestingController).expectNone(URL);
    expect(host.querySelector('[data-step-chip]')).toBeNull();
  });
});
