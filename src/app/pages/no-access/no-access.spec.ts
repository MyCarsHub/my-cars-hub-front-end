import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { STAFF_COMPANY, STAFF_SETS, jwt, signInStaff } from '../../services/staff-access.testing';
import { teamHomeGuard } from '../../services/team-home.guard';
import { NoAccess } from './no-access';

const ME = `${environment.apiUrl}/auth/me`;
const answer = (permissions: Record<string, string>) => ({
  companies: [{ companyId: STAFF_COMPANY, companyName: 'x', role: 'STAFF' }],
  access: { name: 'Financeiro', permissions },
});

describe('/inicio: the start of the team and its safe page', () => {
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
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => sessionStorage.clear());

  const enter = () =>
    firstValueFrom(
      TestBed.runInInjectionContext(() =>
        teamHomeGuard({} as ActivatedRouteSnapshot, { url: '/inicio' } as RouterStateSnapshot),
      ) as Observable<boolean | UrlTree>,
    ).then((result) => (result === true ? true : String(result)));

  const open = () => {
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(NoAccess);
    fixture.detectChanges();
    const card = fixture.nativeElement.querySelector('[data-no-access]') as HTMLElement;
    return { fixture, card, go };
  };

  it('goes to the first area of the person', async () => {
    signInStaff(STAFF_SETS.Financeiro);
    expect(await enter()).toBe('/dashboard');
    signInStaff(STAFF_SETS.Oficina);
    expect(await enter()).toBe('/alugueis');
  });

  it('reads the access first when the session does not have it', async () => {
    signInStaff(null);
    const entered = enter();
    http.expectOne(ME).flush(answer(STAFF_SETS.Oficina));
    expect(await entered).toBe('/alugueis');
  });

  it('nobody loops: an empty set and an invented role stay; an owner goes to the dashboard', async () => {
    signInStaff(STAFF_SETS['Sem nada']);
    expect(await enter()).toBe(true);
    sessionStorage.setItem('token', jwt({ role: 'AUDITOR', companyId: 'c1' }));
    expect(await enter()).toBe(true);
    sessionStorage.setItem('token', jwt({ role: 'OWNER', companyId: 'c1' }));
    expect(await enter()).toBe('/dashboard');
  });

  it('says that no area was given, and leaves as soon as the owner gives one', () => {
    signInStaff(STAFF_SETS['Sem nada']);
    const { fixture, card, go } = open();
    expect(card.textContent).toContain('Nenhuma área liberada para você');
    expect(go).not.toHaveBeenCalled();
    card.querySelector('button')!.click();
    http.expectOne(ME).flush(answer({ ...STAFF_SETS['Sem nada'], NOTES: 'VIEW' }));
    fixture.detectChanges();
    expect(go).toHaveBeenCalledWith('/anotacoes', { replaceUrl: true });
  });

  it('a failed reading is not "no access": says so and lets try again', () => {
    signInStaff(null);
    const { fixture, card } = open();
    expect(card.textContent).toContain('Não conseguimos ler o seu acesso');
    card.querySelector('button')!.click();
    http.expectOne(ME).flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(card.textContent).toContain('Tentar de novo');
    expect(card.querySelector('button')!.getAttribute('aria-busy')).toBeNull();
  });
});
