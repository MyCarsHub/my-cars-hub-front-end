import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type Event, NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LayoutStore } from './layout.store';
import { FeatureFlagsService } from '../../../services/feature-flags.service';
import { environment } from '../../../../environments/environment';

const ME = `${environment.apiUrl}/auth/me`;
const select = (id: string) => `${environment.apiUrl}/auth/select-company/${id}`;

function fakeJwt(companyId: string): string {
  const payload = { role: 'OWNER', companyId, exp: Math.floor(Date.now() / 1000) + 3600 };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `header.${b64}.signature`;
}

const companies = [
  { companyId: 'co-a', companyName: 'Alpha', role: 'OWNER' },
  { companyId: 'co-b', companyName: 'Beta', role: 'OWNER' },
];

/**
 * Revisão de 07/12 (M1): `features` é decidido no servidor pela empresa do TOKEN. Depois de
 * trocar de empresa a lista tem de ser a da nova, nos dois sentidos — senão a chave da A vale
 * na B (GETs recusados em silêncio) e a da B só aparece num reload.
 */
describe('LayoutStore — features acompanha a troca de empresa', () => {
  let http: HttpTestingController;
  let layout: LayoutStore;
  let flags: FeatureFlagsService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    const events = new Subject<Event>();
    sessionStorage.clear();
    sessionStorage.setItem('token', fakeJwt('co-a'));
    sessionStorage.setItem('userCompanies', JSON.stringify(companies));
    sessionStorage.setItem('selectedCompanyId', 'co-a');
    sessionStorage.setItem('features', JSON.stringify(['COMPANY_ACHIEVEMENTS', 'CHARGES_FLEX']));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Router,
          useValue: {
            navigate: vi.fn(() => events.next(new NavigationEnd(1, '/dashboard', '/dashboard'))),
            navigateByUrl: vi.fn(() => Promise.resolve(true)),
            events,
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    layout = TestBed.inject(LayoutStore);
    flags = TestBed.inject(FeatureFlagsService);
  });

  afterEach(() => sessionStorage.clear());

  function switchTo(id: string, name: string): void {
    layout.selectTenant({ id, name, role: 'OWNER', initial: name[0] });
    http.expectOne(select(id)).flush({ token: fakeJwt(id), kind: 'ACCESS', role: 'OWNER' });
  }

  it('de uma empresa liberada para outra não liberada: a chave desliga já na troca', () => {
    expect(flags.companyAchievements()).toBe(true);

    switchTo('co-b', 'Beta');
    // Antes do /auth/me da troca responder, nada da empresa anterior vale.
    expect(flags.companyAchievements()).toBe(false);
    expect(flags.chargesFlex()).toBe(false);

    http.expectOne(ME).flush({ companies, features: [] });
    expect(flags.companyAchievements()).toBe(false);
  });

  it('e de volta para a liberada: a chave liga sem recarregar a página', async () => {
    switchTo('co-b', 'Beta');
    http.expectOne(ME).flush({ companies, features: [] });
    expect(flags.companyAchievements()).toBe(false);

    // The switcher only unlocks when home of the new company opens.
    await vi.waitFor(() => expect(layout.switchingTenantId()).toBeNull());
    switchTo('co-a', 'Alpha');
    http.expectOne(ME).flush({ companies, features: ['COMPANY_ACHIEVEMENTS', 'CHARGES_FLEX'] });
    expect(flags.companyAchievements()).toBe(true);
    expect(flags.chargesFlex()).toBe(true);
  });

  it('/auth/me falho depois da troca: fica tudo desligado (nunca a lista da empresa anterior)', () => {
    switchTo('co-b', 'Beta');
    http.expectOne(ME).flush({}, { status: 500, statusText: 'Server Error' });
    expect(flags.companyAchievements()).toBe(false);
    expect(sessionStorage.getItem('selectedCompanyId')).toBe('co-b');
  });

  it('reselecionar a mesma empresa não mexe na lista', () => {
    switchTo('co-a', 'Alpha');
    expect(flags.companyAchievements()).toBe(true);
    http.expectOne(ME).flush({ companies, features: ['COMPANY_ACHIEVEMENTS'] });
    expect(flags.companyAchievements()).toBe(true);
  });
});
