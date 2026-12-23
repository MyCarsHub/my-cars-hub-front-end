import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { StepAccount } from './step-account';
import { of, Subject } from 'rxjs';
import { OnboardingService, type CnpjLookupResponse } from '../onboarding.service';
import type { OnboardingData } from '../onboarding.types';
import { PHONES, UNFIT_PHONES, acceptsPaste, putPhone } from '../../../utils/phone-cases.testing';

const NOT_FOUND: CnpjLookupResponse = { found: false, legalName: null, tradeName: null, address: null, status: null };
/** Public CNPJ lookup (FIX-0948); each test that cares re-arms it. */
const lookupCnpj = vi.fn((_cnpj: string) => of(NOT_FOUND));

/**
 * CPF é sempre STRING: um `Number('012...')` derrubaria o zero à esquerda e mandaria
 * um documento diferente para o backend. As validações locais são de forma + dígito
 * verificador (mod 11), ambas sobre string.
 */
describe('StepAccount — CPF no onboarding', () => {
  /** CPF válido pelo mod 11 e começando com zero. */
  const CPF_WITH_LEADING_ZERO = '012.345.678-90';

  let fixture: ComponentFixture<StepAccount>;
  let component: StepAccount;
  let emitted: Partial<OnboardingData>[];

  function cpfInput(): HTMLInputElement {
    const input = fixture.nativeElement.querySelector('#ob-cpf');
    if (!(input instanceof HTMLInputElement)) throw new Error('campo de CPF ausente');
    return input;
  }

  function lastEmitted(): Partial<OnboardingData> {
    return emitted[emitted.length - 1];
  }

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StepAccount],
      providers: [{ provide: OnboardingService, useValue: { lookupCnpj } }],
    });
    fixture = TestBed.createComponent(StepAccount);
    component = fixture.componentInstance;

    emitted = [];
    component.formChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(PHONES)('telefone %s mostra %s e emite %s', (typed, shown, digits) => {
    const input = fixture.nativeElement.querySelector('#ob-phone') as HTMLInputElement;
    expect(acceptsPaste(input)).toBe(true);
    putPhone(input, typed);
    expect(input.value).toBe(shown);
    expect(component.form.controls.phoneNumber.valid).toBe(true);
    expect(lastEmitted().phoneNumber).toBe(digits);
  });

  it.each(UNFIT_PHONES)('telefone %s não vale', (typed) => {
    putPhone(fixture.nativeElement.querySelector('#ob-phone') as HTMLInputElement, typed);
    expect(component.form.controls.phoneNumber.errors).toEqual({ pattern: expect.anything() });
  });

  it('preserva o zero à esquerda do CPF até o valor emitido', () => {
    component.form.get('cpf')?.setValue(CPF_WITH_LEADING_ZERO);

    expect(component.form.get('cpf')?.errors).toBeNull();
    expect(lastEmitted().cpf).toBe('01234567890');
    expect(typeof lastEmitted().cpf).toBe('string');
    expect(lastEmitted().cpf?.startsWith('0')).toBe(true);
  });

  it('mascara mantendo o zero inicial e o cursor na posição editada', () => {
    const input = cpfInput();
    input.value = '01234567890';
    input.setSelectionRange(3, 3);
    input.dispatchEvent(new Event('input'));

    expect(component.form.get('cpf')?.value).toBe('012.345.678-90');
    expect(input.selectionStart).toBe(3);
  });

  it('recusa CPF com menos de 11 dígitos pela validação de forma', () => {
    component.form.get('cpf')?.setValue('012.345');

    expect(component.form.get('cpf')?.errors?.['cpfShape']).toBe(true);
  });

  it('recusa letras no CPF — elas não sobrevivem à normalização', () => {
    component.form.get('cpf')?.setValue('01a.345.678-90');

    // As letras somem, sobram 10 dígitos → forma inválida.
    expect(component.form.get('cpf')?.errors?.['cpfShape']).toBe(true);
  });

  it('recusa dígito verificador errado com a mensagem de CPF inválido', () => {
    component.form.get('cpf')?.setValue('012.345.678-91');

    expect(component.form.get('cpf')?.errors?.['cpfInvalid']).toBe(true);
    expect(component.form.get('cpf')?.errors?.['cpfShape']).toBeUndefined();
  });

  /**
   * Voltar reidrata o passo com os dígitos crus do backend (`52998224725`); a máscara
   * precisa ser reaplicada na hidratação — e o valor mascarado continua válido.
   */
  it('reidrata CPF e telefone COM máscara e o formulário permanece válido', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StepAccount],
      providers: [{ provide: OnboardingService, useValue: { lookupCnpj } }],
    });
    const local = TestBed.createComponent(StepAccount);
    local.componentRef.setInput('initialData', {
      name: 'Ada Lovelace',
      cpf: '52998224725',
      phoneNumber: '11987654321',
      companyName: 'Locadora Alfa',
    });
    local.detectChanges();

    const form = local.componentInstance.form;
    expect(form.get('cpf')?.value).toBe('529.982.247-25');
    expect(form.get('phoneNumber')?.value).toBe('(11) 98765-4321');
    expect(form.valid).toBe(true);
  });
});

/**
 * FIX-0285 — backspace comendo um dígito a mais.
 *
 * A reprodução precisa ser de COMPONENTE, não de unidade: o defeito só aparece
 * quando o campo tem `formControlName` junto do `(input)`, porque aí o
 * `DefaultValueAccessor` do Angular já gravou o valor pós-edição no controle
 * antes do nosso handler rodar. Um teste que chama a máscara direto passando o
 * valor antigo à mão nunca vê o bug — e é por isso que ele sobreviveu.
 */
describe('StepAccount — backspace no CPF (FIX-0285)', () => {
  let fixture: ComponentFixture<StepAccount>;

  function cpfInput(): HTMLInputElement {
    const input = fixture.nativeElement.querySelector('#ob-cpf');
    if (!(input instanceof HTMLInputElement)) throw new Error('campo de CPF ausente');
    return input;
  }

  /** Emula o navegador: remove o caractere antes do caret e avisa o Angular. */
  function backspaceAt(input: HTMLInputElement, caret: number): void {
    input.value = input.value.slice(0, caret - 1) + input.value.slice(caret);
    input.setSelectionRange(caret - 1, caret - 1);
    input.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward' }));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StepAccount],
      providers: [{ provide: OnboardingService, useValue: { lookupCnpj } }],
    });
    fixture = TestBed.createComponent(StepAccount);
    fixture.componentRef.setInput('initialData', { cpf: '01234567890' });
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('apaga UM dígito quando o backspace cai sobre um dígito', () => {
    const input = cpfInput();
    expect(input.value).toBe('012.345.678-90');

    backspaceAt(input, input.value.length);

    expect(fixture.componentInstance.form.get('cpf')?.value).toBe('012.345.678-9');
    expect(input.value).toBe('012.345.678-9');
  });

  it('apaga o dígito à esquerda — e só ele — quando o backspace cai sobre o separador', () => {
    const input = cpfInput();

    // Caret logo após o '-' de `012.345.678-90`: a tecla remove a pontuação, e a
    // máscara a recolocaria, então quem deve cair é o dígito vizinho (o '8').
    backspaceAt(input, 12);

    expect(fixture.componentInstance.form.get('cpf')?.value).toBe('012.345.679-0');
  });
});

/**
 * O telefone é pedido na tela da conta (o backend o grava em `users` ao salvar o
 * passo, para quem abandona depois continuar alcançável) e todo campo tem fonte
 * de 16px: abaixo disso o iOS dá zoom no foco e desloca o formulário.
 */
describe('StepAccount — telefone no primeiro passo', () => {
  let fixture: ComponentFixture<StepAccount>;
  let emitted: Partial<OnboardingData>[];

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StepAccount],
      providers: [{ provide: OnboardingService, useValue: { lookupCnpj } }],
    });
    fixture = TestBed.createComponent(StepAccount);
    emitted = [];
    fixture.componentInstance.formChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('pede o telefone como obrigatório e o emite só com dígitos', () => {
    const control = fixture.componentInstance.form.get('phoneNumber');
    expect(fixture.nativeElement.querySelector('#ob-phone')).toBeTruthy();
    expect(control?.hasError('required')).toBe(true);

    control?.setValue('(11) 98765-4321');

    expect(control?.valid).toBe(true);
    expect(emitted[emitted.length - 1].phoneNumber).toBe('11987654321');
  });

  it('todo campo de texto da tela usa fonte de 16px (text-base), nunca text-sm', () => {
    fixture.componentInstance.form.controls.hasCnpj.setValue(true);
    fixture.detectChanges();
    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input:not([type="checkbox"])'),
    );
    // nome, CPF, telefone, empresa e CNPJ
    expect(inputs.length).toBe(5);
    for (const input of inputs) {
      expect(input.classList.contains('text-base')).toBe(true);
      expect(input.classList.contains('text-sm')).toBe(false);
    }
  });
});

/** Nome, CPF, telefone e empresa válidos — o que sobra para julgar é o CNPJ. */
const VALID_REST: OnboardingData = {
  name: 'Ada Lovelace',
  cpf: '52998224725',
  phoneNumber: '11987654321',
  companyName: 'Locadora Alfa',
};

/**
 * CNPJ é ALFANUMÉRICO desde julho de 2026 (12 posições alfanuméricas + 2 dígitos
 * verificadores numéricos). A tela da conta precisa aceitá-lo, e o
 * valor emitido para o backend é sempre STRING — nunca convertido para número.
 */
describe('StepAccount — CNPJ no onboarding', () => {
  let fixture: ComponentFixture<StepAccount>;
  let component: StepAccount;
  let emitted: Partial<OnboardingData>[];
  let validity: boolean[];

  function render(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StepAccount],
      providers: [{ provide: OnboardingService, useValue: { lookupCnpj } }],
    });
    fixture = TestBed.createComponent(StepAccount);
    component = fixture.componentInstance;
    // Os outros campos já válidos: a validade emitida passa a depender só do CNPJ.
    fixture.componentRef.setInput('initialData', VALID_REST);

    emitted = [];
    validity = [];
    component.formChange.subscribe((value) => emitted.push(value));
    component.isValid.subscribe((value) => validity.push(value));

    fixture.detectChanges();
    component.form.get('hasCnpj')?.setValue(true);
    fixture.detectChanges();
  }

  function cnpjInput(): HTMLInputElement {
    const input = fixture.nativeElement.querySelector('#ob-cnpj');
    if (!(input instanceof HTMLInputElement)) throw new Error('campo de CNPJ ausente');
    return input;
  }

  function lastEmitted(): Partial<OnboardingData> {
    return emitted[emitted.length - 1];
  }

  beforeEach(() => {
    vi.useFakeTimers();
    render();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('aceita um CNPJ alfanumérico e o emite em maiúsculo, sem máscara', () => {
    component.form.get('cnpj')?.setValue('12.abc.345/01de-35');

    expect(component.form.get('cnpj')?.valid).toBe(true);
    expect(lastEmitted().cnpj).toBe('12ABC34501DE35');
    expect(typeof lastEmitted().cnpj).toBe('string');
    expect(validity[validity.length - 1]).toBe(true);
  });

  it('continua aceitando um CNPJ puramente numérico', () => {
    component.form.get('cnpj')?.setValue('12.345.678/0001-95');

    expect(component.form.get('cnpj')?.valid).toBe(true);
    expect(lastEmitted().cnpj).toBe('12345678000195');
  });

  it('preserva zeros à esquerda — o documento nunca vira número', () => {
    component.form.get('cnpj')?.setValue('00.000.000/0001-91');

    expect(lastEmitted().cnpj).toBe('00000000000191');
    expect(lastEmitted().cnpj?.startsWith('00')).toBe(true);
  });

  it('recusa comprimentos inválidos com a mensagem de shape', () => {
    component.form.get('cnpj')?.setValue('12.345');

    expect(component.form.get('cnpj')?.errors?.['cnpjShape']).toBe(true);
    expect(validity[validity.length - 1]).toBe(false);
  });

  it('recusa dígitos verificadores não numéricos', () => {
    component.form.get('cnpj')?.setValue('12ABC34501DEAB');

    expect(component.form.get('cnpj')?.errors?.['cnpjShape']).toBe(true);
  });

  it('recusa mod 11 errado sem gastar um round-trip', () => {
    component.form.get('cnpj')?.setValue('12.345.678/0001-96');

    expect(component.form.get('cnpj')?.errors?.['cnpjInvalid']).toBe(true);
    expect(component.form.get('cnpj')?.errors?.['cnpjShape']).toBeUndefined();
    expect(validity[validity.length - 1]).toBe(false);
  });

  it('mascara no layout de CNPJ mesmo com poucos caracteres e mantém o cursor', () => {
    const input = cnpjInput();
    input.value = '12abc34501de35';
    input.setSelectionRange(4, 4);
    input.dispatchEvent(new Event('input'));

    expect(component.form.get('cnpj')?.value).toBe('12.ABC.345/01DE-35');
    expect(input.selectionStart).toBe(5);
  });

  it('emite CNPJ vazio quando o usuário diz que não tem CNPJ', () => {
    component.form.get('cnpj')?.setValue('12.345.678/0001-95');
    component.form.get('hasCnpj')?.setValue(false);

    expect(lastEmitted().cnpj).toBe('');
    expect(validity[validity.length - 1]).toBe(true);
  });

  /** Voltar reidrata com o documento cru do backend — a máscara é reaplicada. */
  it('reidrata o CNPJ COM máscara e o campo permanece válido', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StepAccount],
      providers: [{ provide: OnboardingService, useValue: { lookupCnpj } }],
    });
    const local = TestBed.createComponent(StepAccount);
    local.componentRef.setInput('initialData', { hasCnpj: true, cnpj: '12345678000195' });
    local.detectChanges();

    const form = local.componentInstance.form;
    expect(form.get('cnpj')?.value).toBe('12.345.678/0001-95');
    expect(form.get('cnpj')?.valid).toBe(true);
  });
});

/**
 * Passo 1 de 4 numa tela só (canvas "Onboarding: passos unificados (07/12)", OnbUnConta):
 * dados pessoais e empresa juntos, o nome do Google já preenchido.
 */
describe('StepAccount — uma tela, nome do Google', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function render(initialData: OnboardingData, googleName: string) {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StepAccount],
      providers: [{ provide: OnboardingService, useValue: { lookupCnpj } }],
    });
    const fixture = TestBed.createComponent(StepAccount);
    fixture.componentRef.setInput('initialData', initialData);
    fixture.componentRef.setInput('googleName', googleName);
    const emitted: Partial<OnboardingData>[] = [];
    const validity: boolean[] = [];
    fixture.componentInstance.formChange.subscribe((v) => emitted.push(v));
    fixture.componentInstance.isValid.subscribe((v) => validity.push(v));
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement, emitted, validity };
  }

  it('mostra os cinco pedidos da prancha: nome, CPF, telefone, empresa e a caixa do CNPJ', () => {
    const { host } = render({}, '');
    for (const id of ['#ob-name', '#ob-cpf', '#ob-phone', '#ob-company-name', '#ob-has-cnpj']) {
      expect(host.querySelector(id)).not.toBeNull();
    }
    expect(host.querySelector('#ob-cnpj')).toBeNull();
    expect(host.querySelector('h2')?.textContent?.trim()).toBe('Seus dados e a empresa');
    expect(host.textContent).toContain(
      'Sem CNPJ, a empresa fica no seu CPF. O telefone é para o suporte falar com você.',
    );
  });

  it('preenche o nome com o do Google e diz de onde veio', () => {
    const { fixture, host } = render({}, 'Marcos Silva');

    expect(fixture.componentInstance.form.controls.name.value).toBe('Marcos Silva');
    expect(host.querySelector('#ob-name-google')?.textContent?.trim()).toBe(
      'Veio da sua conta Google.',
    );
    expect(host.querySelector('#ob-name')?.getAttribute('aria-describedby')).toContain(
      'ob-name-google',
    );
  });

  it('a dica some quando a pessoa troca o nome', () => {
    const { fixture, host } = render({}, 'Marcos Silva');
    fixture.componentInstance.form.controls.name.setValue('Marcos S.');
    fixture.detectChanges();

    expect(host.querySelector('#ob-name-google')).toBeNull();
  });

  it('o nome já salvo no onboarding vence o do Google', () => {
    const { fixture, host } = render({ name: 'Marcos da Silva' }, 'Marcos Silva');

    expect(fixture.componentInstance.form.controls.name.value).toBe('Marcos da Silva');
    expect(host.querySelector('#ob-name-google')).toBeNull();
  });

  it('sem nome do Google o campo fica vazio, sem dica', () => {
    const { fixture, host } = render({}, '');

    expect(fixture.componentInstance.form.controls.name.value).toBe('');
    expect(host.querySelector('#ob-name-google')).toBeNull();
  });

  it('emite tudo o que as três telas antigas emitiam, no mesmo formato', () => {
    const { fixture, emitted, validity } = render({}, 'Ada Lovelace');
    const form = fixture.componentInstance.form;
    form.controls.cpf.setValue('529.982.247-25');
    form.controls.phoneNumber.setValue('(11) 98765-4321');
    form.controls.companyName.setValue('Locadora Alfa');

    expect(emitted[emitted.length - 1]).toEqual({
      name: 'Ada Lovelace',
      cpf: '52998224725',
      phoneNumber: '11987654321',
      companyName: 'Locadora Alfa',
      hasCnpj: false,
      cnpj: '',
    });
    expect(validity[validity.length - 1]).toBe(true);
  });

  it('a validade inicial sai depois da hidratação, já com os dados preenchidos', () => {
    const { validity } = render(VALID_REST, '');
    vi.runAllTimers();

    expect(validity[validity.length - 1]).toBe(true);
  });
});

describe('StepAccount — busca pública do CNPJ (FIX-0948)', () => {
  let fixture: ComponentFixture<StepAccount>;
  let component: StepAccount;
  let host: HTMLElement;
  /** Literal on purpose: the spec must also run against the pre-debounce component. */
  const DEBOUNCE = 300;
  const FOUND: CnpjLookupResponse = {
    found: true,
    legalName: 'LOCADORA SILVA LTDA',
    tradeName: 'SILVA',
    address: null,
    status: 'ATIVA',
  };
  const FOUND_B: CnpjLookupResponse = { ...FOUND, legalName: 'OUTRA LOCADORA LTDA' };
  const CNPJ_A = '12.345.678/0001-95';
  const CNPJ_B = '11.222.333/0001-81';

  function type(value: string): void {
    const input = host.querySelector('#ob-cnpj');
    if (!(input instanceof HTMLInputElement)) throw new Error('campo de CNPJ ausente');
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function settle(ms = DEBOUNCE): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  function lookupLine(): string {
    return (host.querySelector('#ob-cnpj-lookup')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  function companyName(): string {
    return component.form.controls.companyName.value;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    lookupCnpj.mockReset();
    lookupCnpj.mockImplementation(() => of(NOT_FOUND));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StepAccount],
      providers: [{ provide: OnboardingService, useValue: { lookupCnpj } }],
    });
    fixture = TestBed.createComponent(StepAccount);
    component = fixture.componentInstance;
    host = fixture.nativeElement;
    fixture.componentRef.setInput('initialData', { ...VALID_REST, companyName: '' });
    fixture.detectChanges();
    component.form.controls.hasCnpj.setValue(true);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('espera o usuário parar de digitar e então preenche o nome vazio, com a dica', () => {
    lookupCnpj.mockImplementation(() => of(FOUND));

    type('12.345.678/0001-9');
    type(CNPJ_A);
    settle(DEBOUNCE - 1);
    expect(lookupCnpj).not.toHaveBeenCalled();

    settle(1);
    expect(lookupCnpj).toHaveBeenCalledTimes(1);
    expect(lookupCnpj).toHaveBeenCalledWith('12345678000195');
    expect(companyName()).toBe('LOCADORA SILVA LTDA');
    expect(lookupLine()).toBe('Achamos: LOCADORA SILVA LTDA, ativa.');
    expect(host.querySelector('#ob-company-name-cnpj')?.textContent?.trim()).toBe('Preenchido pelo CNPJ');
  });

  it('dois CNPJs válidos seguidos dentro da espera viram UMA busca, a do último', () => {
    type(CNPJ_A);
    settle(100);
    type(CNPJ_B);
    settle();

    expect(lookupCnpj).toHaveBeenCalledTimes(1);
    expect(lookupCnpj).toHaveBeenCalledWith('11222333000181');
  });

  it('mostra "Buscando o CNPJ…" enquanto a busca roda', () => {
    const pending = new Subject<CnpjLookupResponse>();
    lookupCnpj.mockImplementation(() => pending.asObservable());

    type(CNPJ_A);
    settle();
    expect(lookupLine()).toBe('Buscando o CNPJ…');

    pending.next(FOUND);
    fixture.detectChanges();
    expect(lookupLine()).toContain('Achamos:');
  });

  it('nunca sobrescreve o nome que o usuário já digitou', () => {
    lookupCnpj.mockImplementation(() => of(FOUND));
    component.form.controls.companyName.setValue('Locadora do Zé');

    type(CNPJ_A);
    settle();

    expect(companyName()).toBe('Locadora do Zé');
    expect(lookupLine()).toBe('Achamos: LOCADORA SILVA LTDA, ativa.');
    expect(host.querySelector('#ob-company-name-cnpj')).toBeNull();
  });

  it('continua editável: depois de corrigir o nome, uma nova busca não o desfaz', () => {
    lookupCnpj.mockImplementation((cnpj: string) => of(cnpj === '12345678000195' ? FOUND : FOUND_B));
    type(CNPJ_A);
    settle();
    expect(companyName()).toBe('LOCADORA SILVA LTDA');

    component.form.controls.companyName.setValue('Silva Locações');
    type(CNPJ_B);
    settle();

    expect(lookupCnpj).toHaveBeenCalledTimes(2);
    expect(companyName()).toBe('Silva Locações');
  });

  it('o preenchimento anterior é trocado quando o usuário não mexeu no nome', () => {
    lookupCnpj.mockImplementation((cnpj: string) => of(cnpj === '12345678000195' ? FOUND : FOUND_B));
    type(CNPJ_A);
    settle();
    type(CNPJ_B);
    settle();

    expect(companyName()).toBe('OUTRA LOCADORA LTDA');
  });

  it('resposta A chegando depois de B: B vence, A é cancelada e ignorada', () => {
    const pendingA = new Subject<CnpjLookupResponse>();
    const pendingB = new Subject<CnpjLookupResponse>();
    lookupCnpj.mockImplementation((cnpj: string) =>
      (cnpj === '12345678000195' ? pendingA : pendingB).asObservable(),
    );

    type(CNPJ_A);
    settle();
    type(CNPJ_B);
    settle();
    expect(pendingA.observed).toBe(false);

    pendingB.next(FOUND_B);
    pendingA.next(FOUND);
    fixture.detectChanges();

    expect(companyName()).toBe('OUTRA LOCADORA LTDA');
    expect(lookupLine()).toBe('Achamos: OUTRA LOCADORA LTDA, ativa.');
  });

  it('desligar "possui CNPJ" no meio da busca cancela e nada é escrito', () => {
    const pending = new Subject<CnpjLookupResponse>();
    lookupCnpj.mockImplementation(() => pending.asObservable());
    type(CNPJ_A);
    settle();
    expect(pending.observed).toBe(true);

    component.form.controls.hasCnpj.setValue(false);
    settle(0);
    pending.next(FOUND);
    fixture.detectChanges();

    expect(pending.observed).toBe(false);
    expect(companyName()).toBe('');
  });

  it('quando não acha (ou a busca falha) só avisa em cinza e não mexe no nome', () => {
    component.form.controls.companyName.setValue('Minha Locadora');
    type(CNPJ_A);
    settle();

    expect(companyName()).toBe('Minha Locadora');
    expect(lookupLine()).toBe('Não achamos este CNPJ. Preencha o nome da empresa acima.');
    expect(host.querySelector('#ob-cnpj-lookup')?.className).not.toMatch(/red|danger/);
  });

  it('não chama a busca com dígito verificador errado nem repete o mesmo CNPJ', () => {
    type('12.345.678/0001-96');
    settle();
    expect(lookupCnpj).not.toHaveBeenCalled();

    type(CNPJ_A);
    settle();
    type(CNPJ_A);
    settle();
    expect(lookupCnpj).toHaveBeenCalledTimes(1);
  });
});
