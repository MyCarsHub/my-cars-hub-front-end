import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Sidebar } from './sidebar';
import { LayoutStore } from '../core/layouts/layout.store';
import { IMPERSONATION_STATE_KEY } from '../../services/impersonation.context';
import { environment } from '../../../environments/environment';

/**
 * "Adicionar locadora" in "Suas empresas" (canvas 08/12, artboards 1 and 2): one more row of
 * the list, with a + in place of the initial, and the list now shows ALWAYS for the OWNER and
 * the MANAGER, even with a single company. Real Sidebar, real LayoutStore, network faked.
 */
@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StubPage {}

function fakeJwt(role: string, companyId: string): string {
  const payload = { role, companyId, exp: Math.floor(Date.now() / 1000) + 3600 };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `header.${b64}.signature`;
}

describe('Company switcher: Adicionar locadora', () => {
  let fixture: ComponentFixture<Sidebar>;
  let layout: LayoutStore;
  let http: HttpTestingController;
  let router: Router;
  const host = () => fixture.nativeElement as HTMLElement;
  const membershipsUrl = `${environment.apiUrl}/auth/memberships`;

  function startAs(role: string): void {
    sessionStorage.clear();
    sessionStorage.setItem('token', fakeJwt(role, 'co-alfa'));
    sessionStorage.setItem('selectedCompanyId', 'co-alfa');
    sessionStorage.setItem('selectedCompanyName', 'Locadora Alfa');
    sessionStorage.setItem('selectedRole', role);
    sessionStorage.setItem('onboardingCompleted', 'true');
    sessionStorage.setItem(
      'userCompanies',
      JSON.stringify([{ companyId: 'co-alfa', companyName: 'Locadora Alfa', role }]),
    );
  }

  async function mount(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [
        provideRouter([
          { path: 'dashboard', component: StubPage },
          { path: 'meu-painel', component: StubPage },
          { path: 'adicionar-locadora', component: StubPage },
        ]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Sidebar);
    layout = TestBed.inject(LayoutStore);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  }

  function openSwitcher(role: string): void {
    layout.toggleTenant();
    fixture.detectChanges();
    http.expectOne(membershipsUrl).flush({
      memberships: [
        {
          companyId: 'co-alfa',
          companyName: 'Locadora Alfa',
          role,
          roleLabel: role === 'OWNER' ? 'Dono' : 'Gerenciador',
          status: 'ACTIVE',
          lastSelectedAt: null,
          needsOnboarding: false,
        },
      ],
      pendingInvites: [],
      defaultCompanyId: null,
    });
    fixture.detectChanges();
  }

  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => {
    http?.verify();
    sessionStorage.clear();
  });

  for (const role of ['OWNER', 'MANAGER']) {
    it(`${role} with ONE company: the list opens and its last row is "Adicionar locadora"`, async () => {
      startAs(role);
      await mount();
      expect(host().querySelector('[aria-haspopup="dialog"]')).not.toBeNull();

      openSwitcher(role);
      const add = host().querySelector<HTMLButtonElement>('[data-testid="switcher-add-company"]');
      expect(add?.textContent).toContain('Adicionar locadora');
      expect(add?.textContent).toContain('Sua ou de outra pessoa');
      expect(add?.closest('li')?.nextElementSibling).toBeNull();

      add!.click();
      await fixture.whenStable();
      expect(router.url).toBe('/adicionar-locadora');
      expect(layout.isTenantOpen()).toBe(false);
    });
  }

  it('DRIVER with one company: no list and no add row', async () => {
    startAs('DRIVER');
    await mount();
    layout.ensureMembershipsLoaded();
    http.expectOne(membershipsUrl).flush({ memberships: [], pendingInvites: [], defaultCompanyId: null });
    fixture.detectChanges();
    expect(layout.canAddCompany()).toBe(false);
    expect(host().querySelector('[data-testid="switcher-add-company"]')).toBeNull();
  });

  it('a support session (impersonation) never offers it', async () => {
    startAs('OWNER');
    sessionStorage.setItem(IMPERSONATION_STATE_KEY, '{}');
    await mount();
    expect(layout.canAddCompany()).toBe(false);
  });
});
