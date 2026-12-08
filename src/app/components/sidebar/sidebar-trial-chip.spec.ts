import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Sidebar, SidebarHeaderCard } from './sidebar';
import { LayoutStore, Tenant } from '../core/layouts/layout.store';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StubPage {}

@Component({
  imports: [Sidebar],
  template: `<app-sidebar [trialLabel]="trial()" [headerCard]="card()" />`,
})
class Host {
  readonly trial = signal<string | null>('Teste · 9 dias');
  readonly card = signal<SidebarHeaderCard | null>(null);
}

function fakeToken(role: string): string {
  const payload = { role, companyId: 'c-1', exp: Math.floor(Date.now() / 1000) + 3600 };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `header.${b64}.signature`;
}

const TENANT: Tenant = { id: 'c-1', name: 'Locadora Exemplo', role: 'OWNER', initial: 'L' };

/** Prancha `OnbFxTesteMenuProp` (07/12): "Teste · N dias" logo depois do papel. */
describe('Sidebar — chip do plano de teste', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
    sessionStorage.setItem('token', fakeToken('OWNER'));
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: StubPage }]), provideNoopAnimations()],
    });
    const layout = TestBed.inject(LayoutStore);
    layout.tenants.set([TENANT]);
    layout.selectedTenant.set(TENANT);
  });

  afterEach(() => sessionStorage.clear());

  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('no teste: o chip fica na linha do papel, depois de "Dono"', () => {
    const { host } = render();
    const role = host.querySelector('[data-header-role]')!;
    const chip = role.querySelector('[data-trial-chip]')!;
    expect(chip.textContent).toBe('Teste · 9 dias');
    expect(role.textContent).toBe('DonoTeste · 9 dias');
    // só texto sobre o fundo da página, sem bolinha
    expect(chip.children).toHaveLength(0);
    expect(chip.className).toContain('bg-canvas');
  });

  it('fora do teste (sem rótulo): a linha do papel fica como antes', () => {
    const { fixture, host } = render();
    fixture.componentInstance.trial.set(null);
    fixture.detectChanges();
    expect(host.querySelector('[data-trial-chip]')).toBeNull();
    expect(host.querySelector('[data-header-role]')!.textContent).toBe('Dono');
  });

  it('cartão de outra área (admin): sem chip', () => {
    const { fixture, host } = render();
    fixture.componentInstance.card.set({ initial: 'M', name: 'Marcos', subtitle: 'Admin' });
    fixture.detectChanges();
    expect(host.querySelector('[data-trial-chip]')).toBeNull();
  });
});
