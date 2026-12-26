import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { provideUiNextOn } from '../services/ui-next.testing';
import { PermissionSet, STAFF_SETS, jwt, signInStaff } from '../services/staff-access.testing';
import { Profile } from './profile/profile';
import { SupportPage } from './support/support';

/** The pages that everybody opens, seen by a person of the team. */
describe('Perfil and Suporte for a person of the team', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideUiNextOn(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => sessionStorage.clear());

  const shortcuts = (enter: () => void): string[] => {
    enter();
    const fixture = TestBed.createComponent(SupportPage);
    fixture.detectChanges();
    const links = (fixture.nativeElement as HTMLElement).querySelectorAll('a[appListRow]');
    return [...links].map((link) => link.getAttribute('href') ?? '');
  };
  const team = (set: PermissionSet) => () => signInStaff(set);

  it('Suporte: the owner keeps the three shortcuts', () => {
    const owner = () => sessionStorage.setItem('token', jwt({ role: 'OWNER', companyId: 'c1' }));
    expect(shortcuts(owner)).toEqual([
      '/alugueis',
      '/motoristas/novo',
      '/configuracoes/integracoes',
    ]);
  });

  it.each([
    ['Financeiro', STAFF_SETS.Financeiro, ['/alugueis']],
    ['Administrativo', STAFF_SETS.Administrativo, ['/motoristas/novo']],
    ['Sem nada', STAFF_SETS['Sem nada'], []],
  ])('Suporte: %s has only the shortcuts of what they can do', (_, set, expected) => {
    expect(shortcuts(team(set))).toEqual(expected);
  });

  it('Perfil: says the name of the access and never asks for the subscription', () => {
    signInStaff(STAFF_SETS.Financeiro, { name: 'Financeiro' });
    sessionStorage.setItem('selectedRole', 'STAFF');
    const fixture = TestBed.createComponent(Profile);
    fixture.detectChanges();
    http.expectNone((req) => req.url.includes('/billing/'));
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Financeiro');
    expect(text).not.toContain('STAFF');
    expect(text).not.toContain('Ver Planos');
  });
});
