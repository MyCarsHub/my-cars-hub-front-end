import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { accessGuard } from '../../services/role.guard';
import { authInterceptor } from '../../services/auth.interceptor';
import { INVITE_ONBOARDING_TOKEN_KEY } from '../../services/invite-onboarding-token.store';
import { ROUTE_ACCESS } from '../../services/route-access';
import {
  PermissionSet,
  STAFF_COMPANY,
  STAFF_SETS,
  staffToken,
} from '../../services/staff-access.testing';
import { teamHomeGuard } from '../../services/team-home.guard';
import { INVITE_TERMS_VERSION } from '../../types/invite-flow.types';
import { NoAccess } from '../no-access/no-access';
import { inviteOnboardingGuard } from './invite-onboarding.guard';
import { ManagerOnboarding } from './manager-onboarding';

const API = environment.apiUrl;
const byUrl = (url: string) => (request: { url: string }) => request.url === url;
const ONBOARDING = `${API}/invite-onboarding`;

/** FEAT-0864: a person invited to the team signs up and enters on the first area they can see. */
describe('/convite/cadastro for a person of the team', () => {
  let harness: RouterTestingHarness;
  let backend: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([
          {
            path: 'convite/cadastro',
            canActivate: [inviteOnboardingGuard],
            component: ManagerOnboarding,
          },
          { path: 'inicio', canActivate: [teamHomeGuard], component: NoAccess },
          { path: 'dashboard', canActivate: [accessGuard(ROUTE_ACCESS.dashboard)], children: [] },
          { path: 'alugueis', canActivate: [accessGuard(ROUTE_ACCESS.rentals)], children: [] },
          { path: 'login', children: [] },
        ]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });
  afterEach(() => sessionStorage.clear());

  const dom = () => harness.fixture.nativeElement as HTMLElement;
  const text = () => dom().textContent?.replace(/\s+/g, ' ') ?? '';

  async function settle(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function open(): Promise<void> {
    sessionStorage.setItem(INVITE_ONBOARDING_TOKEN_KEY, 'onb-token');
    harness = await RouterTestingHarness.create();
    await visit();
  }

  async function visit(): Promise<void> {
    await router.navigateByUrl('/convite/cadastro');
    harness.detectChanges();
    backend.expectOne(byUrl(ONBOARDING)).flush({
      role: 'STAFF',
      roleLabel: 'Financeiro',
      companyName: 'Locadora Exemplo',
      prefill: { name: 'Ana Exemplo', phoneMasked: '(11) 98765-4321' },
      identityEditable: true,
      needsLicense: false,
    });
    await settle();
  }

  function press(label: string): void {
    const button = [...dom().querySelectorAll('button')].find((b) =>
      b.textContent?.includes(label),
    );
    if (!button) throw new Error(`no "${label}" button in: ${text()}`);
    button.click();
  }

  async function click(label: string): Promise<void> {
    press(label);
    await settle();
  }

  async function signUp(): Promise<void> {
    await open();
    await click('Continuar');
    (dom().querySelector('#onb-terms') as HTMLInputElement).click();
    press('Aceitar e continuar');
    const request = backend.expectOne(byUrl(`${ONBOARDING}/manager`));
    expect(request.request.body).toEqual({
      name: 'Ana Exemplo',
      phone: '11987654321',
      acceptedTermsVersion: INVITE_TERMS_VERSION,
    });
    request.flush({ accessToken: staffToken() });
    await settle();
  }

  async function enter(permissions: PermissionSet): Promise<void> {
    press('Entrar');
    // The page waits for this answer: settling first would only wait for its time limit.
    const request = await vi.waitFor(() => backend.expectOne(byUrl(`${API}/auth/me`)));
    request.flush({
      companies: [{ companyId: STAFF_COMPANY, companyName: 'Locadora Exemplo', role: 'STAFF' }],
      access: { name: 'Financeiro', permissions },
    });
    await settle();
  }

  it('asks name and phone, then the terms, and never the driver licence', async () => {
    await open();
    expect(dom().querySelector('[data-testid="driver-onboarding"]')).toBeNull();
    expect(dom().querySelector('[data-testid="company-chip"]')?.textContent).toContain(
      'Locadora Exemplo · Financeiro',
    );
    expect(text()).toContain('Passo 1 de 3');
    expect((dom().querySelector('#onb-name') as HTMLInputElement).value).toBe('Ana Exemplo');
  });

  it('ends saying who chose the access, without promising what only a manager does', async () => {
    await signUp();
    expect(text()).toContain('Você já faz parte de Locadora Exemplo como Financeiro.');
    expect(text()).toContain('A empresa escolheu o que você vê e o que pode mexer.');
    expect(text()).not.toContain('Fechar aluguéis');
    expect(text()).not.toContain('em Membros');
    expect(sessionStorage.getItem('selectedRole')).toBe('STAFF');
    expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBeNull();
  });

  it.each([
    ['Financeiro', STAFF_SETS.Financeiro, '/dashboard'],
    ['Administrativo', STAFF_SETS.Administrativo, '/dashboard'],
    ['a custom set without reports', STAFF_SETS.Oficina, '/alugueis'],
    ['an empty set', STAFF_SETS['Sem nada'], '/inicio'],
  ])('%s enters on the first area', async (_, permissions, expected) => {
    await signUp();
    await enter(permissions);
    expect(router.url).toBe(expected);
    if (expected === '/inicio') expect(text()).toContain('Nenhuma área liberada para você');
  });

  it('a reload in the middle opens the same registration again', async () => {
    await open();
    await click('Continuar');
    expect(text()).toContain('Passo 2 de 3');
    // The page is created again with what the tab kept, as a reload does.
    await router.navigateByUrl('/login');
    await visit();
    expect(router.url).toBe('/convite/cadastro');
    expect(text()).toContain('Passo 1 de 3');
    expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBe('onb-token');
  });
});
