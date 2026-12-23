import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { inviteOnboardingGuard } from './invite-onboarding.guard';
import { ManagerOnboarding } from './manager-onboarding';
import { authInterceptor } from '../../services/auth.interceptor';
import { INVITE_ONBOARDING_TOKEN_KEY } from '../../services/invite-onboarding-token.store';
import { environment } from '../../../environments/environment';
import { INVITE_TERMS_VERSION, InviteOnboardingContext } from '../../types/invite-flow.types';

const ONBOARDING_URL = `${environment.apiUrl}/invite-onboarding`;
const byUrl = (url: string) => (r: { url: string }) => r.url === url;

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
}

const ownerContext = (overrides: Partial<InviteOnboardingContext> = {}): InviteOnboardingContext => ({
  role: 'VEHICLE_OWNER',
  roleLabel: 'Proprietário do veículo',
  companyName: 'Locadora Alfa',
  prefill: { name: 'Antônio Ribeiro', phoneMasked: '(11) 98412-3377' },
  identityEditable: false,
  ...overrides,
});

/**
 * Proprietário de veículo que aceitou o convite por CPF: fica em ONBOARDING
 * (`next: MANAGER_ONBOARDING`) até aceitar a versão dos termos no MESMO `POST manager` do
 * gerente. Ele vê só o passo dos termos e termina na área dele, `/proprietario`.
 */
describe('ManagerOnboarding — proprietário de veículo (só os termos)', () => {
  let harness: RouterTestingHarness;
  let backend: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'convite/cadastro', canActivate: [inviteOnboardingGuard], component: ManagerOnboarding },
          { path: 'proprietario', children: [] },
          { path: 'dashboard', children: [] },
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
  const heading = () =>
    Array.from(dom().querySelectorAll('h1')).find((h) => !h.closest('[hidden]'))?.textContent ?? '';
  const buttons = () => Array.from(dom().querySelectorAll('button')).map((b) => b.textContent?.trim());

  async function settle(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function open(ctx = ownerContext()): Promise<void> {
    sessionStorage.setItem(INVITE_ONBOARDING_TOKEN_KEY, 'onb-token');
    harness = await RouterTestingHarness.create();
    await router.navigateByUrl('/convite/cadastro');
    harness.detectChanges();
    backend.expectOne(byUrl(ONBOARDING_URL)).flush(ctx);
    await settle();
  }

  async function accept(): Promise<void> {
    (dom().querySelector('input#onb-terms') as HTMLInputElement).click();
    harness.detectChanges();
    const btn = Array.from(dom().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Aceitar e continuar'),
    ) as HTMLButtonElement;
    btn.click();
    await settle();
  }

  it('abre direto nos termos, na tela escura da jornada: logo, passo 3 de 3, sem Voltar', async () => {
    await open();
    expect(heading()).toContain('Termos e privacidade');
    const step = dom().querySelector('app-owner-terms-step') as HTMLElement;
    expect(step.classList.contains('dark')).toBe(true);
    expect(step.querySelector('img')?.getAttribute('src')).toBe('svg/logo-my-cars-hub-complete-dark.svg');
    expect(text()).toContain('Passo 3 de 3');
    expect(text()).not.toContain('Seus dados');
    expect(buttons()).not.toContain('Voltar');
    expect(dom().querySelector('[data-testid="owner-terms"]')?.textContent).toContain('só para consulta');
  });

  it('sem marcar a caixa não envia', async () => {
    await open();
    const btn = Array.from(dom().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Aceitar e continuar'),
    ) as HTMLButtonElement;
    btn.click();
    await settle();
    expect(text()).toContain('Marque a caixa para aceitar e continuar.');
    backend.expectNone(byUrl(`${ONBOARDING_URL}/manager`));
  });

  it('aceitar manda a versão dos termos, guarda o token e vai para /proprietario', async () => {
    await open();
    await accept();
    const req = backend.expectOne(byUrl(`${ONBOARDING_URL}/manager`));
    expect(req.request.method).toBe('POST');
    expect(req.request.body.acceptedTermsVersion).toBe(INVITE_TERMS_VERSION);
    expect(req.request.headers.get('Authorization')).toBe('Bearer onb-token');
    const accessToken = jwt({ companyId: 'co-9', role: 'VEHICLE_OWNER', exp: 4_000_000_000 });
    req.flush({ accessToken });
    await settle();

    expect(sessionStorage.getItem('token')).toBe(accessToken);
    expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBeNull();
    expect(router.url).toBe('/proprietario');
    expect(text()).not.toContain('Cuidar da frota');
  });

  it('telefone gravado que não cabe na regra: nada é enviado cortado, abre "Seus dados" para corrigir', async () => {
    await open(ownerContext({ identityEditable: true, prefill: { name: 'Antônio Ribeiro', phoneMasked: '119841233771' } }));
    await accept();
    backend.expectNone(byUrl(`${ONBOARDING_URL}/manager`));
    expect(heading()).toContain('Seus dados');
    expect((dom().querySelector('input#onb-phone') as HTMLInputElement).value).toBe('119841233771');
    expect(text()).toContain('Confira o telefone com o DDD');
  });

  it('se o backend recusar o telefone, abre "Seus dados" para corrigir, com Voltar', async () => {
    await open(ownerContext({ identityEditable: true }));
    await accept();
    backend
      .expectOne(byUrl(`${ONBOARDING_URL}/manager`))
      .flush(
        { code: 'ONBOARDING_PHONE_INVALID', message: 'x' },
        { status: 400, statusText: 'x' },
      );
    await settle();
    expect(heading()).toContain('Seus dados');
    expect(text()).toContain('Confira o telefone com o DDD');
    const phone = dom().querySelector('input#onb-phone') as HTMLInputElement;
    phone.value = '(11) 91234-5678';
    phone.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    (Array.from(dom().querySelectorAll('button')).find((b) => b.textContent?.includes('Continuar')) as HTMLButtonElement).click();
    await settle();
    expect(heading()).toContain('Termos e privacidade');
    expect(buttons()).toContain('Voltar');
  });
});
