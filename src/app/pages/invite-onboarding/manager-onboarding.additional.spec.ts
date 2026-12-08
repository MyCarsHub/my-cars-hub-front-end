import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { inviteOnboardingGuard } from './invite-onboarding.guard';
import { ManagerOnboarding } from './manager-onboarding';
import { authInterceptor } from '../../services/auth.interceptor';
import { INVITE_ONBOARDING_TOKEN_KEY } from '../../services/invite-onboarding-token.store';
import { AddCompanyService, INVITE_ADDITIONAL_KEY } from '../../services/add-company.service';
import { InviteAdditionalCompany } from '../../types/add-company.types';
import { InviteOnboardingContext } from '../../types/invite-flow.types';
import { environment } from '../../../environments/environment';

const API = environment.apiUrl;
const byUrl = (url: string) => (r: { url: string }) => r.url === url;
const ONBOARDING_URL = `${API}/invite-onboarding`;

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
}

const OWNER_CONTEXT: InviteOnboardingContext = {
  role: 'OWNER',
  roleLabel: 'Dono',
  companyName: 'Locadora Rota Sul',
  prefill: { name: 'João Souza', phoneMasked: '(11) 98765-4321' },
  identityEditable: true,
};

const ADDITIONAL: InviteAdditionalCompany = {
  companyName: 'Locadora Rota Sul',
  planCode: 'PRO',
  discountedPrice: 134.91,
  payer: 'OWNER',
  document: '45.871.236/0001-09',
  address: 'Avenida Rio Branco, 1200, Galpão 2, Centro, Itapevi, SP, 06653-020',
  inviterName: 'Marcos Silva',
};

/**
 * Owner invite of a company added through "Adicionar locadora" (canvas 08/12, artboards 9 and
 * v2·9): "A locadora" before "Seus dados" and "Termos", and the card payment as the 4th step
 * when the owner pays.
 */
describe('ManagerOnboarding: owner invite of an added company', () => {
  let harness: RouterTestingHarness;
  let backend: HttpTestingController;
  let router: Router;
  let goToCheckout: ReturnType<typeof vi.fn<(url: string) => void>>;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'convite/cadastro', canActivate: [inviteOnboardingGuard], component: ManagerOnboarding },
          { path: 'dashboard', children: [] },
          { path: '', pathMatch: 'full', children: [] },
        ]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    goToCheckout = vi.fn<(url: string) => void>();
    vi.spyOn(TestBed.inject(AddCompanyService), 'goToCheckout').mockImplementation(goToCheckout);
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  const dom = () => harness.fixture.nativeElement as HTMLElement;
  const text = () => dom().textContent?.replace(/\s+/g, ' ') ?? '';

  async function settle(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function open(additional: InviteAdditionalCompany | null, ctx = OWNER_CONTEXT): Promise<void> {
    sessionStorage.setItem(INVITE_ONBOARDING_TOKEN_KEY, 'onb-token');
    if (additional) sessionStorage.setItem(INVITE_ADDITIONAL_KEY, JSON.stringify(additional));
    harness = await RouterTestingHarness.create();
    await router.navigateByUrl('/convite/cadastro');
    harness.detectChanges();
    backend.expectOne(byUrl(ONBOARDING_URL)).flush(ctx);
    await settle();
  }

  function button(label: string): HTMLButtonElement {
    const found = Array.from(dom().querySelectorAll('button')).find((b) => b.textContent?.includes(label));
    if (!found) throw new Error(`button "${label}" not rendered; DOM: ${text()}`);
    return found as HTMLButtonElement;
  }

  async function click(label: string): Promise<void> {
    button(label).click();
    await settle();
  }

  it('Passo 1 de 4, "A locadora": the data, who runs it, the plan and "Recusar convite"', async () => {
    await open(ADDITIONAL);
    expect(text()).toContain('Locadora Rota Sul · Dono');
    expect(text()).toContain('Passo 1 de 4');
    expect(text()).toContain('A locadora');
    expect(text()).toContain('Confira a locadora');
    expect(text()).toContain('Marcos Silva cadastrou estes dados. Você corrige depois, em Configurações.');
    expect(text()).toContain('45.871.236/0001-09');
    expect(text()).toContain('Avenida Rio Branco, 1200');
    expect(text()).toContain('Quem administra');
    expect(text()).toContain('Gerenciador');
    expect(text()).toContain('Pro · Até 25 carros');
    expect(text()).toContain('R$ 134,91/mês');
    expect(text()).toContain('Sem teste grátis: a locadora abre no 1º pagamento, no último passo.');
    expect(text()).toContain('Recusar convite');
  });

  it('accept, data, terms, then Passo 4 de 4 pays by card for THIS company', async () => {
    await open(ADDITIONAL);
    await click('Aceitar e continuar');
    expect(text()).toContain('Passo 2 de 4');
    expect(text()).toContain('Seus dados');

    await click('Continuar');
    expect(text()).toContain('Passo 3 de 4');
    (dom().querySelector('input#onb-terms') as HTMLInputElement).click();
    harness.detectChanges();
    button('Aceitar e continuar').click();
    backend
      .expectOne(byUrl(`${ONBOARDING_URL}/manager`))
      .flush({ accessToken: jwt({ companyId: 'co-new', role: 'OWNER', exp: 4_000_000_000 }) });
    await settle();

    expect(text()).toContain('Passo 4 de 4');
    expect(text()).toContain('Só com cartão. A Locadora Rota Sul abre assim que o pagamento for confirmado.');
    expect(text()).toContain('No nome da locadora: CNPJ 45.871.236/0001-09');
    expect(text()).toContain('O cartão é informado na página segura da Stripe.');
    expect(text()).not.toMatch(/pix/i);
    expect(text()).not.toContain('Tudo pronto');

    await click('Pagar com cartão');
    const req = backend.expectOne(byUrl(`${API}/companies/co-new/additional/checkout`));
    expect(req.request.method).toBe('POST');
    req.flush({ checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_owner' });
    expect(goToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_owner');
  });

  it('"Recusar convite" leaves without joining and drops the onboarding token', async () => {
    await open(ADDITIONAL);
    await click('Recusar convite');
    expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBeNull();
    expect(sessionStorage.getItem(INVITE_ADDITIONAL_KEY)).toBeNull();
    expect(router.url).toBe('/');
    backend.expectNone(byUrl(`${ONBOARDING_URL}/manager`));
  });

  it('a plain manager invite keeps its 3 steps (no "A locadora")', async () => {
    await open(null, { ...OWNER_CONTEXT, role: 'MANAGER', roleLabel: 'Gerenciador' });
    expect(text()).toContain('Passo 1 de 3');
    expect(text()).not.toContain('Confira a locadora');
  });

  it('additional data left by ANOTHER invite is ignored', async () => {
    await open(
      { ...ADDITIONAL, companyName: 'Outra Locadora' },
      { ...OWNER_CONTEXT, role: 'MANAGER', roleLabel: 'Gerenciador' },
    );
    expect(text()).toContain('Passo 1 de 3');
    expect(text()).not.toContain('Confira a locadora');
  });
});
