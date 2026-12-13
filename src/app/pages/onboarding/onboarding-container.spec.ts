import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { AbstractControl, FormGroup } from '@angular/forms';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { OnboardingContainer } from './onboarding-container';
import { OnboardingService } from './onboarding.service';
import { AuthService } from '../../services/auth.service';
import { LayoutStore } from '../../components/core/layouts/layout.store';
import { ApiErrorService } from '../../services/api-error.service';
import { SessionService } from '../../services/session.service';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { BillingAccessService } from '../../services/billing-access.service';
import { SERVER_ERROR_KEY } from '../../services/validation-messages';
import type { OnboardingData, OnboardingState } from './onboarding.types';
import { PlanIntentService } from '../../services/plan-intent.service';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import type { AccessStatus } from '../../types/billing-access.types';

const CNPJ = '12345678000195';

/** Tudo válido: a tela libera "Criar conta" assim que o formulário reporta. */
const VALID: OnboardingData = {
  name: 'Ada Lovelace',
  cpf: '52998224725',
  phoneNumber: '11987654321',
  companyName: 'Locadora Alfa',
  hasCnpj: false,
  cnpj: '',
};

const FINISH_OK = { token: 'jwt', companyId: 'c-1', companyName: 'Locadora Alfa', role: 'OWNER' };
const FINISH_DRIVER_OK = {
  message: 'Conta de motorista criada.',
  token: 'jwt-driver',
  companyId: 'p-1',
  companyName: 'Marcos Silva',
  role: 'DRIVER',
};

interface Options {
  data?: OnboardingData;
  /** `googleName` of `GET /onboarding`. */
  googleName?: string | null;
  sessionName?: string | null;
  intent?: string | null;
  accessStatus?: AccessStatus | null;
  /** Liberação `INDEPENDENT_DRIVER` (a escolha do primeiro acesso). */
  independentDriver?: boolean;
}

/**
 * One harness for the whole screen. Service calls are spies; the form is the real
 * `StepAccount`, so the validity and the payload come from the same code the user runs.
 */
function render(options: Options = {}) {
  const data = options.data ?? VALID;
  const loading = signal(false);
  const checkingCnpj = signal(false);
  const saveStep = vi.fn().mockReturnValue(of({ step: 3, isCompleted: false, data }));
  const finish = vi.fn().mockReturnValue(of(FINISH_OK));
  const finishDriver = vi.fn().mockReturnValue(of(FINISH_DRIVER_OK));
  const applyFinishResponse = vi.fn();
  const checkCnpjAvailability = vi.fn().mockReturnValue(of({ available: true }));
  const consume = vi.fn().mockReturnValue(options.intent ?? null);
  const skip = vi.fn();
  const logout = vi.fn();
  const getMe = vi.fn();
  const status = signal<AccessStatus | null>(null);
  const invalidate = vi.fn();
  const load = vi.fn(() => {
    status.set(options.accessStatus ?? null);
    return of(options.accessStatus ?? null);
  });
  const sessionStore: Record<string, string | null> = { name: options.sessionName ?? null };

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OnboardingContainer],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      ApiErrorService,
      {
        provide: OnboardingService,
        useValue: {
          loading,
          checkingCnpj,
          loadError: signal<string | null>(null),
          formData: signal(data),
          state: signal({
            step: 1,
            isCompleted: false,
            data,
            googleName: options.googleName ?? null,
          } as OnboardingState),
          loadState: vi
            .fn()
            .mockReturnValue(of({ step: 1, isCompleted: false, data } as OnboardingState)),
          saveStep,
          finish,
          finishDriver,
          checkCnpjAvailability,
        },
      },
      {
        provide: AuthService,
        useValue: {
          applyFinishResponse,
          hydrateSession: vi.fn().mockReturnValue(of(void 0)),
          getMe,
          logout,
        },
      },
      { provide: LayoutStore, useValue: { refreshTenants: vi.fn() } },
      {
        provide: SessionService,
        useValue: {
          getItem: (k: string) => sessionStore[k] ?? null,
          setItem: vi.fn(),
          removeItem: vi.fn(),
        },
      },
      { provide: FleetActivationService, useValue: { skip, markHasVehicles: vi.fn() } },
      { provide: PlanIntentService, useValue: { consume } },
      { provide: BillingAccessService, useValue: { status, invalidate, load } },
      {
        provide: FeatureFlagsService,
        useValue: { independentDriver: signal(options.independentDriver ?? false) },
      },
    ],
  });

  const fixture = TestBed.createComponent(OnboardingContainer);
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  fixture.detectChanges();
  // StepAccount reports its hydrated validity on the next tick.
  vi.runAllTimers();
  fixture.detectChanges();

  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    loading,
    checkingCnpj,
    saveStep,
    finish,
    finishDriver,
    applyFinishResponse,
    checkCnpjAvailability,
    consume,
    skip,
    logout,
    getMe,
    invalidate,
    load,
    sessionStore,
    navigate,
    navigateByUrl,
  };
}

type Rendered = ReturnType<typeof render>;

function squash(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

function button(host: HTMLElement, text: string): HTMLButtonElement | null {
  return (
    Array.from(host.querySelectorAll('button')).find((b) => squash(b.textContent).includes(text)) ??
    null
  );
}

function createAccount(r: Rendered): void {
  r.host.querySelector<HTMLButtonElement>('[data-onboarding-create]')!.click();
  r.fixture.detectChanges();
}

function accountForm(r: Rendered): FormGroup | null {
  const instance = r.fixture.componentInstance as unknown as {
    stepAccountRef: () => { form: FormGroup } | undefined;
  };
  return instance.stepAccountRef()?.form ?? null;
}

function fieldServerError(r: Rendered, field: string): string | null {
  const control: AbstractControl | null = accountForm(r)?.get(field) ?? null;
  const serverError = control?.errors?.[SERVER_ERROR_KEY] as { message?: string } | undefined;
  return serverError?.message ?? null;
}

function alertText(r: Rendered): string {
  return squash(r.host.querySelector('app-alert-banner')?.textContent);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-07T15:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Passo 1 de 4 numa tela só (canvas "Onboarding: passos unificados (07/12)", OnbUnConta).
 */
describe('OnboardingContainer — a tela "Criar sua conta"', () => {
  it('mostra o Passo 1 de 4, "Criar sua conta", com a barra de 4 partes', () => {
    const r = render();
    const bar = r.host.querySelector('[role="progressbar"]');

    expect(bar?.getAttribute('aria-label')).toBe('Passo 1 de 4');
    expect(bar?.children.length).toBe(4);
    expect(squash(r.host.textContent)).toContain('Criar sua conta');
    expect(button(r.host, 'Criar conta')).not.toBeNull();
    expect(button(r.host, 'Voltar')).toBeNull();
  });

  it('tem "Sair": encerra a sessão e volta ao login', () => {
    const r = render();
    button(r.host, 'Sair')!.click();

    expect(r.logout).toHaveBeenCalledTimes(1);
    expect(r.navigateByUrl).toHaveBeenCalledWith('/login', { replaceUrl: true });
  });

  it('diz o teste antes do produto: 14 dias a partir de hoje, até 3 veículos', () => {
    const r = render();

    expect(squash(r.host.querySelector('[data-trial-line]')?.textContent)).toBe(
      'Teste grátis até 21/12, com até 3 veículos.',
    );
  });

  it('preenche o nome com o googleName que o back-end devolve', () => {
    const r = render({ data: {}, googleName: 'Marcos Silva' });

    expect(accountForm(r)?.get('name')?.value).toBe('Marcos Silva');
    expect(squash(r.host.textContent)).toContain('Veio da sua conta Google.');
  });

  /**
   * O back-end devolve `googleName: null` para conta sem identidade Google: o nome da
   * sessão (de `/auth/me`) não pode ser apresentado como "da sua conta Google".
   */
  it('googleName null: campo vazio e sem dica, mesmo com nome na sessão', () => {
    const r = render({ data: {}, googleName: null, sessionName: 'Conta Local' });

    expect(accountForm(r)?.get('name')?.value).toBe('');
    expect(squash(r.host.textContent)).not.toContain('Veio da sua conta Google.');
  });

  it('com campo faltando, anuncia o motivo e não chama nada', () => {
    const r = render({ data: { name: 'Ada' } });

    expect(squash(r.host.querySelector('#onboarding-next-hint')?.textContent)).toBe(
      'Preencha os campos obrigatórios para continuar.',
    );
    createAccount(r);

    expect(r.saveStep).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
    expect(accountForm(r)?.get('cpf')?.touched).toBe(true);
  });
});

/**
 * "Criar conta" usa os mesmos endpoints de antes, em sequência: a checagem do CNPJ (só
 * quando declarado), UM `POST /onboarding/step` com tudo, e o `/finish`.
 */
describe('OnboardingContainer — "Criar conta" salva e finaliza', () => {
  it('sem CNPJ: salva tudo num passo só e finaliza, sem checar documento', () => {
    const r = render();
    createAccount(r);

    expect(r.checkCnpjAvailability).not.toHaveBeenCalled();
    expect(r.saveStep).toHaveBeenCalledTimes(1);
    expect(r.saveStep).toHaveBeenCalledWith(3, expect.objectContaining(VALID));
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('com CNPJ disponível: checa, salva e finaliza, nessa ordem', () => {
    const r = render({ data: { ...VALID, hasCnpj: true, cnpj: CNPJ } });
    createAccount(r);

    expect(r.checkCnpjAvailability).toHaveBeenCalledWith(CNPJ);
    expect(r.saveStep).toHaveBeenCalledWith(3, expect.objectContaining({ hasCnpj: true, cnpj: CNPJ }));
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.checkCnpjAvailability.mock.invocationCallOrder[0]).toBeLessThan(
      r.saveStep.mock.invocationCallOrder[0],
    );
    expect(r.saveStep.mock.invocationCallOrder[0]).toBeLessThan(
      r.finish.mock.invocationCallOrder[0],
    );
  });

  it('CNPJ 409 → bloqueia com a mensagem do backend no campo', () => {
    const r = render({ data: { ...VALID, hasCnpj: true, cnpj: CNPJ } });
    r.checkCnpjAvailability.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'CNPJ indisponível.', fieldErrors: { cnpj: 'CNPJ indisponível.' } },
          }),
      ),
    );
    createAccount(r);

    expect(r.saveStep).not.toHaveBeenCalled();
    expect(fieldServerError(r, 'cnpj')).toBe('CNPJ indisponível.');
  });

  it('CNPJ 429 → bloqueia e diz quanto esperar, sem repetir sozinho', () => {
    const r = render({ data: { ...VALID, hasCnpj: true, cnpj: CNPJ } });
    r.checkCnpjAvailability.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 429,
            error: null,
            headers: new HttpHeaders({ 'Retry-After': '42' }),
          }),
      ),
    );
    createAccount(r);
    vi.runAllTimers();
    r.fixture.detectChanges();

    expect(r.saveStep).not.toHaveBeenCalled();
    expect(r.checkCnpjAvailability).toHaveBeenCalledTimes(1);
    expect(alertText(r)).toContain('Aguarde 42 segundos');
  });

  it('falha de rede na checagem não prende ninguém: segue para salvar', () => {
    const r = render({ data: { ...VALID, hasCnpj: true, cnpj: CNPJ } });
    r.checkCnpjAvailability.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );
    createAccount(r);

    expect(r.saveStep).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('ignora cliques enquanto algo está em voo', () => {
    const r = render();
    r.loading.set(true);
    r.fixture.detectChanges();
    (r.fixture.componentInstance as unknown as { onCreateAccount: () => void }).onCreateAccount();

    expect(r.saveStep).not.toHaveBeenCalled();
  });

  it('erro de validação do /finish cai no campo da mesma tela', () => {
    const r = render();
    r.finish.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { message: 'CPF inválido.', fieldErrors: { cpf: 'CPF inválido.' } },
          }),
      ),
    );
    createAccount(r);

    expect(fieldServerError(r, 'cpf')).toBe('CPF inválido.');
    expect(r.host.querySelector('app-step-welcome')).toBeNull();
  });
});

/**
 * Bem-vindo, Passo 2 de 4 (OnbUnBemVindo). A conta já existe: as ações só navegam.
 */
describe('OnboardingContainer — depois de criar a conta', () => {
  const ACTIVE: AccessStatus = {
    status: 'TRIAL_ACTIVE',
    trialEndsAt: '2026-12-21T14:00:00',
    graceEndsAt: null,
    plan: {
      id: 'p',
      code: 'TRIAL',
      name: 'TRIAL',
      period: 'MONTHLY',
      price: 0,
      maxVehicles: 5,
      maxDrivers: null,
    },
    blocked: false,
    reason: null,
  };

  function created(options: Options = {}): Rendered {
    const r = render(options);
    createAccount(r);
    vi.runAllTimers();
    r.fixture.detectChanges();
    return r;
  }

  it('abre o bem-vindo no Passo 2 de 4, sem navegar e sem "Criar conta"', () => {
    const r = created();
    const bar = r.host.querySelector('[role="progressbar"]');

    expect(bar?.getAttribute('aria-label')).toBe('Passo 2 de 4');
    expect(squash(r.host.textContent)).toContain('Cadastrar o 1º carro');
    expect(r.host.querySelector('app-step-welcome')).not.toBeNull();
    expect(r.host.querySelector('[data-onboarding-create]')).toBeNull();
    expect(r.navigate).not.toHaveBeenCalled();
  });

  it('o foco vai para o título do bem-vindo', () => {
    const r = created();
    TestBed.tick();

    expect(document.activeElement?.textContent?.trim()).toBe('Sua conta está pronta');
  });

  it('a linha do teste passa a ser a da assinatura real', () => {
    const r = created({ accessStatus: ACTIVE });

    expect(r.invalidate).toHaveBeenCalled();
    expect(r.load).toHaveBeenCalled();
    expect(squash(r.host.querySelector('[data-trial-line]')?.textContent)).toBe(
      'Teste grátis até 21/12, com até 5 veículos.',
    );
  });

  it('"Cadastrar o 1º carro" vai ao formulário com a faixa de ativação, sem pulo', () => {
    const r = created();
    button(r.host, 'Cadastrar o 1º carro')!.click();

    expect(r.navigate).toHaveBeenCalledWith(['/veiculos', 'novo'], {
      queryParams: { ativacao: '1' },
    });
    expect(r.skip).not.toHaveBeenCalled();
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('"Pular por enquanto" registra o pulo e vai ao painel', () => {
    const r = created();
    button(r.host, 'Pular por enquanto')!.click();

    expect(r.skip).toHaveBeenCalledTimes(1);
    expect(r.navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('fallback sem token (409 "já finalizado") também abre o bem-vindo', () => {
    const r = render();
    r.finish.mockReturnValue(of(null));
    r.getMe.mockReturnValue(of(void 0));
    r.sessionStore['selectedCompanyId'] = 'c-1';
    createAccount(r);
    vi.runAllTimers();
    r.fixture.detectChanges();

    expect(r.host.querySelector('app-step-welcome')).not.toBeNull();
    expect(r.navigate).not.toHaveBeenCalled();
  });
});

/**
 * FIX-0291 — o plano escolhido na landing chega ate aqui. O que se mostra e INTENCAO, nao
 * assinatura — nada disto vai no corpo de nenhuma requisicao.
 */
describe('OnboardingContainer — plano escolhido na landing (FIX-0291)', () => {
  function intentText(r: Rendered): string | null {
    const el = r.host.querySelector('[data-plan-intent]');
    return el ? squash(el.textContent) : null;
  }

  it('mostra de volta o plano que a pessoa escolheu', () => {
    expect(intentText(render({ intent: 'PRO' }))).toContain('Você escolheu o plano Pro');
  });

  it('sem escolha, nao inventa bloco nenhum', () => {
    expect(intentText(render({ intent: null }))).toBeNull();
  });

  /** `consume()` LE E APAGA: uma segunda chamada devolveria `null` no meio do fluxo. */
  it('consome a intencao UMA vez por montagem', () => {
    expect(render({ intent: 'STARTER' }).consume).toHaveBeenCalledTimes(1);
  });
});

/**
 * Motorista independente (fase 1, canvas "Motorista independente" v2 de 11/12): com a liberação,
 * o primeiro acesso pergunta "Dono de locadora ou Motorista" antes de qualquer passo.
 */
describe('OnboardingContainer — motorista independente', () => {
  function fillDriverForm(r: Rendered): void {
    const set = (id: string, value: string) => {
      const el = r.host.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)!;
      el.value = value;
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
    };
    set('obd-name', 'Marcos Silva');
    set('obd-cpf', '529.982.247-25');
    set('obd-phone', '(11) 98888-7777');
    set('obd-cnh', 'A1B2C3D4E5F');
    set('obd-cnh-category', 'B');
    set('obd-cnh-expiry', '2030-05-10');
    r.fixture.detectChanges();
  }

  function chooseDriver(r: Rendered): void {
    r.host.querySelector<HTMLButtonElement>('[data-choose="driver"]')!.click();
    r.fixture.detectChanges();
    vi.runAllTimers();
    r.fixture.detectChanges();
  }

  it('sem a liberação, nada muda: abre direto o formulário da locadora', () => {
    const r = render();
    expect(r.host.querySelector('app-step-choose')).toBeNull();
    expect(r.host.querySelector('app-step-account')).not.toBeNull();
    expect(r.host.querySelector('[data-onboarding-back]')).toBeNull();
  });

  it('com a liberação, começa pela escolha, sem barra de passos e sem rodapé', () => {
    const r = render({ independentDriver: true });
    expect(r.host.querySelector('app-step-choose')).not.toBeNull();
    expect(r.host.querySelector('app-onboarding-path-bar')).toBeNull();
    expect(r.host.querySelector('[data-onboarding-create]')).toBeNull();
  });

  it('"Sou dono de locadora" segue o caminho de 4 passos, com "Voltar"', () => {
    const r = render({ independentDriver: true });
    r.host.querySelector<HTMLButtonElement>('[data-choose="rental"]')!.click();
    r.fixture.detectChanges();
    expect(r.host.querySelector('app-step-account')).not.toBeNull();
    expect(squash(r.host.querySelector('app-onboarding-path-bar')?.textContent)).toContain('Passo 1 de 4');

    r.host.querySelector<HTMLButtonElement>('[data-onboarding-back]')!.click();
    r.fixture.detectChanges();
    expect(r.host.querySelector('app-step-choose')).not.toBeNull();
  });

  it('"Sou motorista" abre "Seus dados" no Passo 1 de 2, sem a linha do teste da locadora', () => {
    const r = render({ independentDriver: true });
    chooseDriver(r);
    expect(r.host.querySelector('app-step-driver-account')).not.toBeNull();
    const bar = squash(r.host.querySelector('app-onboarding-path-bar')?.textContent);
    expect(bar).toContain('Seus dados');
    expect(bar).toContain('Passo 1 de 2');
    expect(r.host.querySelector('[data-trial-line]')).toBeNull();
  });

  it('com campo faltando, não chama nada', () => {
    const r = render({ independentDriver: true });
    chooseDriver(r);
    createAccount(r);
    expect(r.finishDriver).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('"Criar conta" cria a conta de motorista, grava a sessão e mostra a conta pronta', () => {
    const r = render({ independentDriver: true });
    chooseDriver(r);
    fillDriverForm(r);
    createAccount(r);

    expect(r.finishDriver).toHaveBeenCalledWith({
      name: 'Marcos Silva',
      cpf: '52998224725',
      phone: '11988887777',
      licenseNumber: 'A1B2C3D4E5F',
      licenseCategory: 'B',
      licenseExpiry: '2030-05-10',
    });
    expect(r.saveStep).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.applyFinishResponse).toHaveBeenCalledWith(FINISH_DRIVER_OK);
    expect(r.host.querySelector('app-step-driver-done')).not.toBeNull();
    expect(squash(r.host.querySelector('app-onboarding-path-bar')?.textContent)).toContain('Passo 2 de 2');
  });

  it('"Ir para o meu painel" vai para a casa do motorista', () => {
    const r = render({ independentDriver: true });
    chooseDriver(r);
    fillDriverForm(r);
    createAccount(r);
    r.host.querySelector<HTMLButtonElement>('[data-driver-done]')!.click();
    expect(r.navigateByUrl).toHaveBeenCalledWith('/meu-painel', { replaceUrl: true });
  });

  it('409 "já tem conta de motorista" aparece na tela e não avança', () => {
    const r = render({ independentDriver: true });
    r.finishDriver.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Você já tem uma conta de motorista.' },
          }),
      ),
    );
    chooseDriver(r);
    fillDriverForm(r);
    createAccount(r);

    expect(alertText(r)).toContain('Você já tem uma conta de motorista.');
    expect(r.host.querySelector('app-step-driver-done')).toBeNull();
  });
});
