import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AddCompany } from './add-company';
import { addCompanySteps } from './add-company-steps';
import { ADD_COMPANY_RETURN_KEY, AddCompanyService } from '../../services/add-company.service';
import { AdditionalCompanyPricing } from '../../types/add-company.types';
import { environment } from '../../../environments/environment';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StubPage {}

function fakeJwt(role: string, companyId: string): string {
  const payload = { role, companyId, exp: Math.floor(Date.now() / 1000) + 3600 };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `header.${b64}.signature`;
}

const API = environment.apiUrl;
const PRICING: AdditionalCompanyPricing[] = [
  { planCode: 'STARTER', name: 'Starter', fullPrice: 79.9, discountedPrice: 71.91, discountPercent: 10 },
  { planCode: 'PRO', name: 'Pro', fullPrice: 149.9, discountedPrice: 134.91, discountPercent: 10 },
  { planCode: 'SCALE', name: 'Scale', fullPrice: 299, discountedPrice: 269.1, discountPercent: 10 },
];

describe('addCompanySteps (the owner\'s table of paths)', () => {
  it('É minha: 4 steps, plan without the payer question', () => {
    expect(addCompanySteps('SELF', 'ME')).toEqual(['ownership', 'data', 'plan', 'payment']);
  });
  it('De outra pessoa, eu pago: 5 steps', () => {
    expect(addCompanySteps('THIRD_PARTY', 'ME')).toEqual(['ownership', 'data', 'email', 'planPayer', 'payment']);
  });
  it('De outra pessoa, o dono paga: 4 steps, the 4th sends the invite', () => {
    expect(addCompanySteps('THIRD_PARTY', 'OWNER')).toEqual(['ownership', 'data', 'email', 'planPayer']);
  });
  it('payer not chosen yet counts the 5-step path; ownership not chosen, the 4-step one', () => {
    expect(addCompanySteps('THIRD_PARTY', null)).toHaveLength(5);
    expect(addCompanySteps(null, null)).toHaveLength(4);
  });
});

describe('AddCompany (Adicionar locadora, canvas v2)', () => {
  let fixture: ComponentFixture<AddCompany>;
  let http: HttpTestingController;
  let router: Router;
  let goToCheckout: ReturnType<typeof vi.fn<(url: string) => void>>;
  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';

  async function mount(): Promise<void> {
    sessionStorage.clear();
    sessionStorage.setItem('token', fakeJwt('OWNER', 'co-a'));
    sessionStorage.setItem('selectedCompanyId', 'co-a');
    sessionStorage.setItem('selectedCompanyName', 'Locadora Exemplo');
    sessionStorage.setItem('selectedRole', 'OWNER');
    sessionStorage.setItem('onboardingCompleted', 'true');
    sessionStorage.setItem(
      'userCompanies',
      JSON.stringify([{ companyId: 'co-a', companyName: 'Locadora Exemplo', role: 'OWNER' }]),
    );
    await TestBed.configureTestingModule({
      imports: [AddCompany],
      providers: [
        provideRouter([
          { path: 'dashboard', component: StubPage },
          { path: 'trocando-empresa', component: StubPage },
        ]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    goToCheckout = vi.fn<(url: string) => void>();
    vi.spyOn(TestBed.inject(AddCompanyService), 'goToCheckout').mockImplementation(goToCheckout);
    fixture = TestBed.createComponent(AddCompany);
    fixture.detectChanges();
    http.expectOne(`${API}/companies/additional/pricing`).flush(PRICING);
    fixture.detectChanges();
  }

  function click(selector: string): void {
    const el = host().querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`missing ${selector}`);
    el.click();
    fixture.detectChanges();
  }

  function type(id: string, value: string): void {
    const el = host().querySelector<HTMLInputElement>(`#${id}`);
    if (!el) throw new Error(`missing #${id}`);
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function fillCompany(withCnpj: boolean): void {
    type('ac-name', 'Locadora Rota Sul');
    if (withCnpj) {
      click('#ac-has-cnpj');
      type('ac-cnpj', '11.222.333/0001-81');
    }
    type('ac-cep', '06653-020');
    // Same CEP autofill as Dados de contato (ViaCEP through CepService).
    http.expectOne('https://viacep.com.br/ws/06653020/json/').flush({
      logradouro: 'Avenida Rio Branco',
      bairro: 'Centro',
      localidade: 'Itapevi',
      uf: 'SP',
    });
    fixture.detectChanges();
    type('ac-number', '1200');
  }

  /** Background calls of the switch: `/auth/me` re-reads (best-effort). */
  function settleMe(): void {
    http.match((r) => r.url.endsWith('/auth/me')).forEach((r) =>
      r.flush({
        companies: [
          { companyId: 'co-a', companyName: 'Locadora Exemplo', role: 'OWNER' },
          { companyId: 'co-new', companyName: 'Locadora Rota Sul', role: 'MANAGER' },
        ],
        features: [],
      }),
    );
  }

  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => {
    http?.verify();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('É minha: 4 steps, CEP fills the address, card only, then the tab goes to the checkout of the NEW company', async () => {
    await mount();
    expect(text()).toContain('Essa locadora é sua ou de outra pessoa?');
    expect(text()).toContain('Sem teste grátis');
    expect(host().querySelector('[data-add-company-cancel]')).not.toBeNull();
    expect(host().querySelector('[data-testid="ac-back"]')).toBeNull();

    click('input[name="ac-ownership"][value="SELF"]');
    expect(text()).toContain('Passo 1 de 4');
    click('[data-testid="ac-next"]');
    expect(text()).toContain('Passo 2 de 4');
    expect(text()).toContain('Dados da locadora');
    // Mine without CNPJ stays on my CPF: no "CPF do dono".
    expect(host().querySelector('#ac-owner-cpf')).toBeNull();

    fillCompany(true);
    expect(host().querySelector<HTMLInputElement>('#ac-street')?.value).toBe('Avenida Rio Branco');
    expect(host().querySelector<HTMLInputElement>('#ac-uf')?.value).toBe('SP');
    click('[data-testid="ac-next"]');

    expect(text()).toContain('Passo 3 de 4');
    expect(text()).toContain('Escolha o plano');
    expect(text()).toContain('R$ 134,91');
    expect(text()).toContain('era R$ 149,90');
    expect(text()).toContain('Até 25 carros');
    click('input[name="ac-plan"][value="PRO"]');
    expect(host().querySelector('[data-testid="ac-plan-line"]')?.textContent).toContain(
      '(10% de desconto enquanto você administrar)',
    );
    click('[data-testid="ac-next"]');

    expect(text()).toContain('Passo 4 de 4');
    expect(text()).toContain('Só com cartão');
    expect(text()).toContain('No nome da locadora, CNPJ 11.222.333/0001-81.');
    expect(text()).not.toMatch(/pix/i);
    expect(host().querySelector('[data-testid="ac-next"]')?.textContent).toContain('Pagar com cartão');
    click('[data-testid="ac-next"]');

    const create = http.expectOne(`${API}/companies/additional`);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({
      ownership: 'SELF',
      company: {
        name: 'Locadora Rota Sul',
        hasCnpj: true,
        cnpj: '11222333000181',
        address: {
          cep: '06653-020',
          street: 'Avenida Rio Branco',
          number: '1200',
          complement: '',
          district: 'Centro',
          city: 'Itapevi',
          uf: 'SP',
        },
      },
      planCode: 'PRO',
      payer: 'ME',
    });
    create.flush({
      companyId: 'co-new',
      companyName: 'Locadora Rota Sul',
      status: 'AWAITING_PAYMENT',
      checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test',
      inviteSent: false,
    });

    // Switch BEFORE the handoff, so Stripe returns into the new company.
    http.expectOne(`${API}/auth/select-company/co-new`).flush({ token: fakeJwt('OWNER', 'co-new') });
    settleMe();

    expect(goToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test');
    expect(sessionStorage.getItem('selectedCompanyId')).toBe('co-new');
    expect(sessionStorage.getItem('selectedCompanyName')).toBe('Locadora Rota Sul');
    expect(JSON.parse(sessionStorage.getItem(ADD_COMPANY_RETURN_KEY) ?? '{}')).toEqual({
      companyId: 'co-new',
      companyName: 'Locadora Rota Sul',
      previousCompanyName: 'Locadora Exemplo',
      ownerEmail: null,
    });
  });

  it('De outra pessoa + o dono paga: the bar goes from 5 to 4, step 4 sends the invite, then "Convite enviado"', async () => {
    await mount();
    click('input[name="ac-ownership"][value="THIRD_PARTY"]');
    expect(text()).toContain('Passo 1 de 5');
    click('[data-testid="ac-next"]');

    // Someone else's company without CNPJ asks for the owner's CPF.
    fillCompany(false);
    expect(text()).toContain('Sem CNPJ, a locadora fica no CPF do dono.');
    click('[data-testid="ac-next"]');
    expect(text()).toContain('Passo 2 de 5'); // CPF missing: stays
    type('ac-owner-cpf', '529.982.247-25');
    click('[data-testid="ac-next"]');

    expect(text()).toContain('Passo 3 de 5');
    expect(text()).toContain('E-mail do dono');
    type('ac-owner-email', 'joao@rotasul.com.br');
    click('[data-testid="ac-next"]');

    expect(text()).toContain('Passo 4 de 5');
    expect(text()).toContain('Quem paga a assinatura?');
    click('input[name="ac-plan"][value="PRO"]');
    click('input[name="ac-payer"][value="OWNER"]');
    expect(text()).toContain('Passo 4 de 4');
    expect(host().querySelector('[data-testid="ac-next"]')?.textContent).toContain('Enviar convite');
    click('[data-testid="ac-next"]');

    const create = http.expectOne(`${API}/companies/additional`);
    expect(create.request.body).toMatchObject({
      ownership: 'THIRD_PARTY',
      company: { hasCnpj: false, ownerCpf: '52998224725' },
      ownerEmail: 'joao@rotasul.com.br',
      planCode: 'PRO',
      payer: 'OWNER',
    });
    expect(create.request.body.company.cnpj).toBeUndefined();
    create.flush({
      companyId: 'co-new',
      companyName: 'Locadora Rota Sul',
      status: 'AWAITING_OWNER',
      checkoutUrl: null,
      inviteSent: true,
    });
    settleMe();
    fixture.detectChanges();

    expect(text()).toContain('Convite enviado');
    expect(text()).toContain(
      'Mandamos o convite para joao@rotasul.com.br. A Locadora Rota Sul abre quando ele aceitar e pagar o 1º mês com cartão.',
    );
    expect(text()).toContain('Assinatura Pro, paga pelo dono');
    expect(text()).toContain('Voltar para a Locadora Exemplo');
    expect(host().querySelector('[data-add-company-cancel]')).toBeNull();
    expect(goToCheckout).not.toHaveBeenCalled();
    // Still in the previous company until "Ir para…".
    expect(sessionStorage.getItem('selectedCompanyId')).toBe('co-a');

    click('[data-testid="ac-go-created"]');
    http.expectOne(`${API}/auth/select-company/co-new`).flush({ token: fakeJwt('MANAGER', 'co-new') });
    settleMe();
    // Pivot route, then the home of the role; the switch also re-reads the bell (best-effort).
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      settleMe();
      http.match((r) => r.url.includes('/notifications')).forEach((r) => r.flush({ count: 0 }));
    }
    expect(sessionStorage.getItem('selectedCompanyId')).toBe('co-new');
    expect(router.url).toBe('/dashboard');
  });

  it('De outra pessoa + eu pago: 5 steps, the invoice is in my name', async () => {
    await mount();
    click('input[name="ac-ownership"][value="THIRD_PARTY"]');
    click('[data-testid="ac-next"]');
    fillCompany(true);
    click('[data-testid="ac-next"]');
    type('ac-owner-email', 'joao@rotasul.com.br');
    click('[data-testid="ac-next"]');
    click('input[name="ac-plan"][value="STARTER"]');
    click('input[name="ac-payer"][value="ME"]');
    click('[data-testid="ac-next"]');

    expect(text()).toContain('Passo 5 de 5');
    expect(text()).toContain('No seu nome, com o CPF ou CNPJ do seu cadastro.');
    expect(text()).toContain('Hoje: R$ 71,91');
    click('[data-testid="ac-back"]');
    expect(text()).toContain('Passo 4 de 5');
  });

  it('does not move on without a choice', async () => {
    await mount();
    click('[data-testid="ac-next"]');
    expect(text()).toContain('Escolha uma opção.');
    expect(text()).toContain('Passo 1 de 4');
  });

  /** "É minha", every step answered, up to the create request. */
  function createMine(): void {
    click('input[name="ac-ownership"][value="SELF"]');
    click('[data-testid="ac-next"]');
    fillCompany(true);
    click('[data-testid="ac-next"]');
    click('input[name="ac-plan"][value="PRO"]');
    click('[data-testid="ac-next"]');
    click('[data-testid="ac-next"]');
  }

  it('the session changed during the switch: says so and frees the button, no checkout', async () => {
    await mount();
    createMine();
    http.expectOne(`${API}/companies/additional`).flush({
      companyId: 'co-new',
      companyName: 'Locadora Rota Sul',
      status: 'AWAITING_PAYMENT',
      checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test',
      inviteSent: false,
    });
    http.expectOne(`${API}/auth/select-company/co-new`).flush({ token: fakeJwt('OWNER', 'co-new') });
    sessionStorage.setItem('token', fakeJwt('OWNER', 'co-other'));
    settleMe();
    fixture.detectChanges();

    expect(text()).toContain('A locadora foi criada, mas não foi possível entrar nela.');
    expect(host().querySelector<HTMLButtonElement>('[data-testid="ac-next"]')?.disabled).toBe(false);
    expect(goToCheckout).not.toHaveBeenCalled();
  });

  it('a failed create keeps the person on the step with the server message', async () => {
    await mount();
    createMine();
    http
      .expectOne(`${API}/companies/additional`)
      .flush({ message: 'CNPJ já cadastrado.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(text()).toContain('Passo 4 de 4');
    expect(goToCheckout).not.toHaveBeenCalled();
  });
});
