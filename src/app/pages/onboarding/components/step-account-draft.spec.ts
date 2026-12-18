import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../services/session.service';
import { StepAccount } from './step-account';
import { of } from 'rxjs';
import { OnboardingService, type CnpjLookupResponse } from '../onboarding.service';
import { ONBOARDING_DRAFT_PREFIX, StepAccountDraftStore } from './step-account-draft';

const NOT_FOUND: CnpjLookupResponse = { found: false, legalName: null, tradeName: null, address: null, status: null };
/** Public CNPJ lookup (FIX-0948); each test that cares re-arms it. */
const lookupCnpj = vi.fn((_cnpj: string) => of(NOT_FOUND));

const KEY = `${ONBOARDING_DRAFT_PREFIX}:u-1`;

/** Auditoria 15/12, #15 (item 1.4): recarregar no meio do passo 1 não apaga o que foi digitado. */
describe('StepAccount — rascunho no sessionStorage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StepAccount],
      providers: [{ provide: OnboardingService, useValue: { lookupCnpj } }],
    });
    TestBed.inject(SessionService).setItem('id', 'u-1');
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  function mount() {
    const fixture = TestBed.createComponent(StepAccount);
    fixture.detectChanges();
    return fixture;
  }

  it('grava o que foi digitado, por usuário', () => {
    const fixture = mount();
    fixture.componentInstance.form.patchValue({ companyName: 'Locadora Silva', phoneNumber: '(11) 98765-4321' });
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    expect(saved['companyName']).toBe('Locadora Silva');
    expect(saved['phoneNumber']).toBe('(11) 98765-4321');
  });

  it('recarregou: o rascunho volta por cima do que veio do servidor, e o que está vazio nele não apaga', () => {
    const first = mount();
    first.componentInstance.form.patchValue({ companyName: 'Locadora Silva', cpf: '012.345.678-90' });

    const second = TestBed.createComponent(StepAccount);
    second.componentRef.setInput('initialData', { name: 'Maria', companyName: 'Antiga' });
    second.detectChanges();
    const value = second.componentInstance.form.getRawValue();
    expect(value.companyName).toBe('Locadora Silva');
    expect(value.cpf).toBe('012.345.678-90');
    expect(value.name).toBe('Maria');
  });

  it('o passo sai da tela (conta criada): o rascunho é apagado', () => {
    const fixture = mount();
    fixture.componentInstance.form.patchValue({ companyName: 'Locadora Silva' });
    expect(sessionStorage.getItem(KEY)).not.toBeNull();
    fixture.destroy();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('rascunho corrompido ou sem usuário: ignorado, sem quebrar', () => {
    sessionStorage.setItem(KEY, '{nao-json');
    const store = new StepAccountDraftStore(TestBed.inject(SessionService));
    expect(store.read()).toBeNull();
    sessionStorage.clear();
    store.write({ name: 'a', cpf: '', phoneNumber: '', companyName: '', hasCnpj: false, cnpj: '' });
    expect(sessionStorage.length).toBe(0);
  });

  it('o exemplo do nome da empresa é de locadora', () => {
    const fixture = mount();
    const html = (fixture.nativeElement as HTMLElement).innerHTML;
    expect(html).toContain('Ex: Locadora Silva');
  });
});
