import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionSet, STAFF_SETS, signInStaff } from '../../../services/staff-access.testing';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { LayoutStore } from '../layouts/layout.store';
import { ShellDock } from './shell-dock';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StubPage {}

/** The phone menu of each person of the team, as in the drawings "O que o Financeiro vê" and "O que o Administrativo vê". */
describe('phone menu of the team', () => {
  let fixture: ComponentFixture<ShellDock>;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (node: Element) => node.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const names = (selector: string, root: ParentNode = el()) =>
    [...root.querySelectorAll(`${selector} [data-menu-name]`)].map(text);
  const places = () =>
    [...el().querySelectorAll('[data-dock-place]')].map(
      (a) => `${a.getAttribute('aria-label')} ${a.getAttribute('href')}`,
    );
  const action = () => {
    const link = el().querySelector('[data-dock-action]');
    return link ? `${link.getAttribute('aria-label')} ${link.getAttribute('href')}` : null;
  };
  const groups = () =>
    [...el().querySelectorAll('app-menu-sheet h3')].map((title) => [
      text(title),
      names('[data-menu-pill]', title.nextElementSibling as Element),
    ]);

  // Already loaded, the sheet opens at once, with the machine busy or not.
  beforeAll(async () => {
    await import('./menu-sheet');
  });
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    fixture?.destroy();
    sessionStorage.clear();
  });

  async function render(set: PermissionSet, url: string): Promise<void> {
    signInStaff(set);
    sessionStorage.setItem('onboardingCompleted', 'true');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: StubPage }]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideUiNextOn(),
      ],
    });
    TestBed.inject(LayoutStore).isMobile.set(true);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture = TestBed.createComponent(ShellDock);
    fixture.detectChanges();
  }

  async function open(set: PermissionSet, url: string): Promise<void> {
    await render(set, url);
    TestBed.inject(LayoutStore).openMobile();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el().querySelector('app-menu-sheet')).not.toBeNull();
    });
  }

  it('who changes money has Financeiro right after Início, and launches an expense', async () => {
    await render(STAFF_SETS.Financeiro, '/dashboard');
    expect(places()).toEqual([
      'Início /dashboard',
      'Financeiro /gastos',
      'Aluguéis /alugueis',
      'Frota /veiculos',
    ]);
    expect(action()).toBe('Lançar gasto /gastos/novo');
  });

  it('who registers has Aluguéis, Frota and Motoristas, and opens a rental', async () => {
    await render(STAFF_SETS.Administrativo, '/dashboard');
    expect(places()).toEqual([
      'Início /dashboard',
      'Aluguéis /alugueis',
      'Frota /veiculos',
      'Motoristas /motoristas',
    ]);
    expect(action()).toBe('Novo aluguel /alugueis/novo');
  });

  it('a custom set gets only the places it opens', async () => {
    await render(STAFF_SETS.Oficina, '/multas');
    expect(places()).toEqual(['Aluguéis /alugueis', 'Frota /veiculos', 'Motoristas /motoristas']);
    // Multas has no place of its own here: Frota is the one lit.
    expect(el().querySelector('[aria-current]')?.getAttribute('aria-label')).toBe('Frota');
    expect(action()).toBeNull();
  });

  it.each([
    ['nothing', {}, '/inicio'],
    ['only Anotações', { NOTES: 'MANAGE' }, '/anotacoes'],
    ['only Proprietários', { PAYOUTS: 'VIEW' }, '/proprietarios'],
  ])('%s: no place on the bar, which stays with the Menu alone', async (_, given, url) => {
    await render({ ...STAFF_SETS['Sem nada'], ...given }, url);
    expect(places()).toEqual([]);
    const menu = el().querySelector<HTMLButtonElement>('app-dock [data-dock-menu]')!;
    menu.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el().querySelector('app-menu-sheet [data-menu-logout]')).not.toBeNull();
    });
  });

  it('Financeiro: money first, and the rest under "Só consulta"', async () => {
    await open(STAFF_SETS.Financeiro, '/dashboard');
    expect(names('[data-menu-card]')).toEqual(['Ajustes', 'Gastos', 'Repasses', 'Relatórios']);
    expect(groups()).toEqual([
      ['Dinheiro', ['Multas', 'Proprietários', 'Financiamentos', 'Seguros', 'IPVA']],
      [
        'Só consulta',
        ['Aluguéis', 'Veículos', 'Motoristas', 'Manutenções', 'Vistorias', 'Sinistros'],
      ],
      ['Você', ['Anotações', 'Perfil', 'Novidades', 'Roadmap', 'Suporte']],
    ]);
  });

  it('Administrativo: "Cadastros" apart from "Dinheiro, só consulta"', async () => {
    await open(STAFF_SETS.Administrativo, '/dashboard');
    expect(names('[data-menu-card]')).toEqual(['Aluguéis', 'Anotações', 'Multas', 'Vistorias']);
    expect(groups()).toEqual([
      ['Cadastros', ['Veículos', 'Motoristas', 'Manutenções', 'Sinistros']],
      [
        'Dinheiro, só consulta',
        ['Gastos', 'Ajustes', 'Relatórios', 'Proprietários', 'Financiamentos', 'Seguros', 'IPVA'],
      ],
      ['Você', ['Perfil', 'Novidades', 'Roadmap', 'Suporte']],
    ]);
  });

  it('a custom set: another page takes the card of the one it does not open', async () => {
    await open(STAFF_SETS.Oficina, '/alugueis');
    expect(names('[data-menu-card]')).toEqual(['Aluguéis', 'Manutenções', 'Multas', 'Vistorias']);
    expect(groups()).toEqual([
      ['Cadastros', ['Sinistros']],
      ['Só consulta', ['Veículos', 'Motoristas']],
      ['Você', ['Perfil', 'Novidades', 'Roadmap', 'Suporte']],
    ]);
  });

  it('nobody given anything: only their own pages', async () => {
    await open(STAFF_SETS['Sem nada'], '/inicio');
    expect(places()).toEqual([]);
    expect(names('[data-menu-card]')).toEqual([]);
    expect(groups()).toEqual([['Você', ['Perfil', 'Novidades', 'Roadmap', 'Suporte']]]);
  });

  it('where the bar is not on screen, the Dashboard is in the sheet', async () => {
    await open(STAFF_SETS.Financeiro, '/gastos/novo');
    expect(groups().at(-1)?.[1]).toContain('Dashboard');
  });

  it('the page of Repasses marks its card, not Proprietários', async () => {
    await open(STAFF_SETS.Financeiro, '/proprietarios/repasses');
    const marked = [...el().querySelectorAll('app-menu-sheet [aria-current="page"]')];
    expect(marked.map((a) => a.getAttribute('href'))).toEqual(['/proprietarios/repasses']);
  });

  it('asks the server only for the numbers of the cards that are there', async () => {
    await open(STAFF_SETS.Financeiro, '/dashboard');
    TestBed.inject(HttpTestingController).verify();
  });
});
