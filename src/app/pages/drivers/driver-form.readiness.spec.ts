import type { HttpContext } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { EMPTY, Subject, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverForm } from './driver-form';
import { DriverService } from '../../services/driver.service';
import { CepService } from '../../services/cep.service';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import type { DriverResponse, UpdateDriverRequest } from '../../types/driver.types';
import { PHONES, UNFIT_PHONES, acceptsPaste, putPhone, typePhone } from '../../utils/phone-cases.testing';

/**
 * Trava no aluguel (dono, 08/12; prancha AlugFaltaCompletar): editing a driver accepts an
 * incomplete record (CNH and address empty-or-complete, like registering), the rental's
 * "Completar" opens the form on the block with "Voltar para o aluguel depois de salvar", and
 * saving goes back to the rental — only to `/alugueis/novo…`, never anywhere else.
 */
describe.each(LOOKS)('DriverForm — trava no aluguel ($look)', ({ next }) => {
  const complete = {
    id: 'drv-9',
    createdDate: '2025-01-01T00:00:00Z',
    modifyDate: null,
    companyId: 'co-1',
    userId: null,
    name: 'João Pedro Alves',
    rg: '123456789',
    nationality: 'brasileiro',
    maritalStatus: null,
    document: { type: 'CPF', value: '52998224725' },
    address: { street: 'Rua A', number: '10', complement: null, district: 'Centro', cep: '01001000', city: 'SP', uf: 'SP' },
    contact: { email: 'a@b.com', phone: '11987654321' },
    licenseNumber: '04512378910',
    licenseCategory: 'B',
    licenseExpiry: '2030-01-01',
    status: 'AVAILABLE',
    isAppDriver: false,
    thirdPartyContacts: [],
  } as unknown as DriverResponse;
  /** Pending onboarding: no address, no CNH (null from the API). */
  const incomplete = {
    ...complete,
    address: null,
    licenseNumber: null,
    licenseCategory: null,
    licenseExpiry: null,
  } as unknown as DriverResponse;

  interface Internals {
    form: {
      patchValue: (v: unknown) => void;
      valid: boolean;
      controls: Record<string, { errors: Record<string, unknown> | null; controls?: Record<string, { errors: unknown }> }>;
    };
    submit: () => void;
    addressRequired: () => boolean;
    licenseRequired: () => boolean;
  }

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  const cardAfter = (line: Element) =>
    next ? line.nextElementSibling?.id : line.nextElementSibling?.getAttribute('aria-labelledby');

  function setup(driver: DriverResponse, query: Record<string, string> = {}) {
    const saved = { ...driver } as DriverResponse;
    const update = vi.fn().mockReturnValue(of(saved));
    // Como em produção: a resposta chega depois de a tela abrir.
    const read = new Subject<DriverResponse>();
    TestBed.configureTestingModule({
      imports: [DriverForm],
      providers: [
        ...lookProviders(next),
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: (k: string) => (k === 'id' ? driver.id : null) },
              queryParamMap: { get: (k: string) => query[k] ?? null },
            },
          },
        },
        {
          provide: DriverService,
          useValue: { getOne: vi.fn().mockReturnValue(read), listDocuments: vi.fn().mockReturnValue(of([])), create: vi.fn().mockReturnValue(EMPTY), update },
        },
        { provide: CepService, useValue: { lookup: vi.fn().mockReturnValue(of(null)) } },
      ],
    });
    const router = TestBed.inject(Router);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();
    read.next(driver);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { update, navigate, navigateByUrl, fixture, el, c: fixture.componentInstance as unknown as Internals };
  }

  it.runIf(next)('os exemplos dos campos são os do desenho', () => {
    const { el } = setup(incomplete);
    const example = (id: string) => el.querySelector<HTMLInputElement>(id)!.placeholder;
    expect(example('#motorista-rg')).toBe('00.000.000-0');
    expect(example('#motorista-nacionalidade')).toBe('Brasileira');
    expect(example('input[type=email]')).toBe('nome@exemplo.com');
  });

  it('só o visual novo cala o aviso geral da leitura', () => {
    setup(complete);
    const read = TestBed.inject(DriverService).getOne as unknown as { mock: { calls: [string, HttpContext?][] } };
    expect(read.mock.calls[0][1]?.get(OWNED_HTTP_ERRORS) ?? false).toBe(next);
  });

  // O servidor só aceita DDD + número (10 ou 11 dígitos): o +55 sai, o número nunca é cortado.
  it.each([
    ['+55 11 98412-3377', '(11) 98412-3377', '11984123377'],
    ['5511984123377', '(11) 98412-3377', '11984123377'],
    ['+55 11 3265-4321', '(11) 3265-4321', '1132654321'],
    ['11984123377', '(11) 98412-3377', '11984123377'],
    ['1132654321', '(11) 3265-4321', '1132654321'],
    ['551132654321', '(11) 3265-4321', '1132654321'],
    ['55999999999', '(55) 99999-9999', '55999999999'],
  ])('telefone gravado %s: abre inteiro e, intocado, salva o mesmo número', (stored, shown, sent) => {
    const { update, c, el } = setup({ ...complete, contact: { email: 'a@b.com', phone: stored } } as DriverResponse);
    expect(el.querySelector<HTMLInputElement>('#motorista-phone')!.value).toBe(shown);
    c.submit();
    expect((update.mock.calls[0][1] as UpdateDriverRequest).contact.phone).toBe(sent);
  });

  const withPhone = (phone: string) => ({ ...complete, contact: { email: 'a@b.com', phone } }) as DriverResponse;
  const phoneField = (el: HTMLElement) => el.querySelector<HTMLInputElement>('#motorista-phone')!;

  it.each(PHONES)('telefone trocado por %s: mostra %s e salva %s', (typed, shown, digits) => {
    const { update, c, el, fixture } = setup(withPhone('+55 11 98412-3377'));
    expect(acceptsPaste(phoneField(el))).toBe(true);
    putPhone(phoneField(el), typed);
    fixture.detectChanges();
    expect(phoneField(el).value).toBe(shown);
    c.submit();
    expect((update.mock.calls[0][1] as UpdateDriverRequest).contact.phone).toBe(digits);
  });

  it('telefone digitado tecla a tecla com o 55 na frente salva o número certo', () => {
    const { update, c, el, fixture } = setup(withPhone('11987654321'));
    putPhone(phoneField(el), '');
    typePhone(phoneField(el), '5511984123378', () => fixture.detectChanges());
    expect(phoneField(el).value).toBe('(11) 98412-3378');
    c.submit();
    expect((update.mock.calls[0][1] as UpdateDriverRequest).contact.phone).toBe('11984123378');
  });

  it.each(['+1 415 555 0100', '119841233771'])('telefone gravado %s não cabe: inteiro na tela, salvar pede a correção', (stored) => {
    const { update, c, el, fixture } = setup(withPhone(stored));
    expect(phoneField(el).value).toBe(stored);
    c.submit();
    fixture.detectChanges();
    expect(update).not.toHaveBeenCalled();
    expect(el.querySelector('#motorista-phone-error')).not.toBeNull();
  });

  it.each(UNFIT_PHONES)('telefone trocado por %s não salva', (typed) => {
    const { update, c, el } = setup(withPhone('11987654321'));
    putPhone(phoneField(el), typed);
    expect(phoneField(el).value.replace(/\D/g, '')).toBe(typed.replace(/\D/g, ''));
    c.submit();
    expect(update).not.toHaveBeenCalled();
  });

  it('edição de motorista sem CNH e sem endereço salva, e o PUT deixa os dois blocos fora', () => {
    const { update, c } = setup(incomplete);
    expect(c.addressRequired()).toBe(false);
    expect(c.licenseRequired()).toBe(false);
    c.submit();
    expect(update).toHaveBeenCalledTimes(1);
    const payload = update.mock.calls[0][1] as UpdateDriverRequest;
    expect('address' in payload).toBe(false);
    expect('licenseNumber' in payload).toBe(false);
    expect('licenseCategory' in payload).toBe(false);
    expect('licenseExpiry' in payload).toBe(false);
  });

  it('bloco começado na edição: tudo ou nada, e os asteriscos acompanham', () => {
    const { update, c, fixture, el } = setup(incomplete);
    c.form.patchValue({ address: { cep: '01001-000' } });
    fixture.detectChanges();
    expect(c.addressRequired()).toBe(true);
    expect(c.licenseRequired()).toBe(false);
    expect(el.querySelector('#motorista-cep')!.getAttribute('aria-required')).toBe('true');
    expect(el.querySelector('#motorista-cnh')!.getAttribute('aria-required')).not.toBe('true');
    c.submit();
    expect(update).not.toHaveBeenCalled();
  });

  describe('PUT: omitido = manter, vazio explícito = limpar (review 08/12 M5)', () => {
    it('nada mexido: RG, endereço e CNH ficam fora do PUT (nada se apaga sem querer)', () => {
      const { update, c } = setup(complete);
      c.form.patchValue({ name: 'João Pedro Alves Filho' });
      c.submit();
      const payload = update.mock.calls[0][1] as UpdateDriverRequest;
      expect(payload.name).toBe('João Pedro Alves Filho');
      expect('rg' in payload).toBe(false);
      expect('address' in payload).toBe(false);
      expect('licenseNumber' in payload).toBe(false);
      expect('licenseCategory' in payload).toBe(false);
      expect('licenseExpiry' in payload).toBe(false);
    });

    it('mexeu: o bloco vai inteiro, com o valor novo', () => {
      const { update, c } = setup(complete);
      c.form.patchValue({ address: { number: '20' }, licenseCategory: 'AB' });
      c.submit();
      const payload = update.mock.calls[0][1] as UpdateDriverRequest;
      expect(payload.address).toEqual(expect.objectContaining({ cep: next ? '01001-000' : '01001000', number: '20', uf: 'SP' }));
      expect(payload.licenseNumber).toBe('04512378910');
      expect(payload.licenseCategory).toBe('AB');
      expect(payload.licenseExpiry).toBe('2030-01-01');
      expect('rg' in payload).toBe(false);
    });

    it('esvaziou de propósito: endereço null, CNH vazia e RG vazio limpam', () => {
      const { update, c, fixture } = setup(complete);
      c.form.patchValue({
        rg: '',
        address: { cep: '', street: '', number: '', complement: '', district: '', city: '', uf: '' },
        licenseNumber: '',
        licenseCategory: '',
        licenseExpiry: '',
      });
      // The marks (`[required]` on each field) follow the block on change detection, as in the app.
      fixture.detectChanges();
      c.submit();
      expect(update).toHaveBeenCalledTimes(1);
      const payload = update.mock.calls[0][1] as UpdateDriverRequest;
      expect(payload.address).toBeNull();
      expect(payload.licenseNumber).toBe('');
      expect(payload.licenseCategory).toBeNull();
      expect(payload.licenseExpiry).toBeNull();
      expect(payload.rg).toBe('');
    });
  });

  it('RG é opcional na edição: sem asterisco e o formulário salva sem ele', () => {
    const { update, c, el } = setup({ ...complete, rg: null } as unknown as DriverResponse);
    expect(el.querySelector('#motorista-rg')!.getAttribute('aria-required')).not.toBe('true');
    c.submit();
    expect(update).toHaveBeenCalledTimes(1);
    expect('rg' in (update.mock.calls[0][1] as object)).toBe(false);
  });

  it('veio do "Completar" com ?abrir=cnh: a linha de volta fica logo acima da CNH e, ao salvar, volta ao aluguel', () => {
    const { c, el, navigateByUrl, navigate } = setup(complete, { abrir: 'cnh', voltar: '/alugueis/novo' });
    const line = el.querySelector('[data-testid="return-to-rental"]')!;
    expect(line.textContent?.trim()).toBe('Voltar para o aluguel depois de salvar');
    expect(el.querySelectorAll('[data-testid="return-to-rental"]')).toHaveLength(1);
    expect(cardAfter(line)).toBe('motorista-card-cnh');
    c.submit();
    expect(navigateByUrl).toHaveBeenCalledWith('/alugueis/novo');
    expect(navigate).not.toHaveBeenCalledWith(['/motoristas', 'drv-9']);
  });

  it('?abrir=endereco: a linha fica acima do Endereço', () => {
    const { el } = setup(complete, { abrir: 'endereco', voltar: '/alugueis/novo?vehicleId=veh-1' });
    const line = el.querySelector('[data-testid="return-to-rental"]')!;
    expect(cardAfter(line)).toBe('motorista-card-endereco');
  });

  it.each(['https://evil.example', '//evil.example/alugueis/novo', '/admin', '/alugueis/novo/../../admin'])(
    '"voltar" fora do aluguel (%s) é ignorado: sem linha e o salvar vai ao detalhe',
    (voltar) => {
      const { c, el, navigateByUrl, navigate } = setup(complete, { voltar });
      expect(el.querySelector('[data-testid="return-to-rental"]')).toBeNull();
      c.submit();
      expect(navigateByUrl).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/motoristas', 'drv-9']);
    },
  );

  it('documento gravado inválido: o campo fica editável e o PUT leva a correção', () => {
    const { update, c, el } = setup({ ...complete, document: { type: 'CPF', value: '11111111112' } } as DriverResponse);
    const input = el.querySelector<HTMLInputElement>('#motorista-doc-valor')!;
    expect(input.disabled).toBe(false);
    expect(el.textContent).not.toContain('Documento não pode ser alterado após a criação.');
    c.form.patchValue({ document: { type: 'CPF', value: '52998224725' } });
    c.submit();
    const payload = update.mock.calls[0][1] as UpdateDriverRequest;
    expect(payload.document).toEqual({ type: 'CPF', value: '52998224725' });
  });

  it('documento gravado válido: continua travado e o PUT não leva documento', () => {
    const { update, c, el } = setup(complete);
    expect(el.querySelector<HTMLInputElement>('#motorista-doc-valor')!.disabled).toBe(true);
    expect(el.textContent).toContain('Documento não pode ser alterado após a criação.');
    c.submit();
    expect('document' in (update.mock.calls[0][1] as object)).toBe(false);
  });

  /** Os formatos exatos de `PiiMask.maskDocument`: é assim que a API devolve o CPF/CNPJ gravado. */
  describe('documento mascarado pela API', () => {
    const masked = (type: 'CPF' | 'CNPJ', value: string) => ({ ...complete, document: { type, value } }) as DriverResponse;
    const field = (el: HTMLElement) => el.querySelector<HTMLInputElement>('#motorista-doc-valor')!;

    it.each([
      ['CPF', '***.***.**X-25'],
      ['CNPJ', '**.***.***/****-81'],
    ] as const)('%s gravado: travado, sem "inválido", e salvar outro dado não manda o documento', (type, value) => {
      const { update, c, el } = setup(masked(type, value));
      expect(field(el).disabled).toBe(true);
      expect(field(el).value).toBe(value);
      expect(el.textContent).toContain('Documento não pode ser alterado após a criação.');
      expect(el.textContent).not.toContain('CPF inválido');
      expect(el.textContent).not.toContain('11 dígitos');
      c.form.patchValue({ name: 'João Pedro Alves Neto' });
      c.submit();
      expect(update).toHaveBeenCalledTimes(1);
      const payload = update.mock.calls[0][1] as UpdateDriverRequest;
      expect(payload.name).toBe('João Pedro Alves Neto');
      expect('document' in payload).toBe(false);
    });

    it('veio do aluguel por outro dado (sem "documento" no link): continua travado', () => {
      const { c, el, update } = setup(masked('CPF', '***.***.**X-25'), { voltar: '/alugueis/novo' });
      expect(field(el).disabled).toBe(true);
      c.submit();
      expect('document' in (update.mock.calls[0][1] as object)).toBe(false);
    });

    it('o aluguel disse que o documento é inválido: abre vazio, recusa um inválido e o PUT leva a correção', () => {
      const { update, c, el } = setup(masked('CPF', '***.***.**X-12'), { abrir: 'documento', voltar: '/alugueis/novo' });
      expect(field(el).disabled).toBe(false);
      expect(field(el).value).toBe('');
      field(el).value = '529.982.247-24';
      field(el).dispatchEvent(new Event('input'));
      c.submit();
      expect(update).not.toHaveBeenCalled();
      field(el).value = '529.982.247-25';
      field(el).dispatchEvent(new Event('input'));
      c.submit();
      expect((update.mock.calls[0][1] as UpdateDriverRequest).document).toEqual({ type: 'CPF', value: '52998224725' });
    });

    it('o aluguel disse que o CNPJ é inválido: o PUT leva o CNPJ corrigido', () => {
      const { update, c, el } = setup(masked('CNPJ', '**.***.***/****-82'), { abrir: 'documento', voltar: '/alugueis/novo' });
      expect(field(el).value).toBe('');
      field(el).value = '11222333000181';
      field(el).dispatchEvent(new Event('input'));
      c.submit();
      expect((update.mock.calls[0][1] as UpdateDriverRequest).document).toEqual({ type: 'CNPJ', value: '11222333000181' });
    });

    it('aberto só pelo link e deixado vazio: salvar outro dado funciona e o PUT não leva o documento', () => {
      const { update, c, el, fixture } = setup(masked('CPF', '***.***.**X-12'), { abrir: 'documento', voltar: '/alugueis/novo' });
      c.form.patchValue({ name: 'João Pedro Alves Neto' });
      c.submit();
      fixture.detectChanges();
      expect(el.textContent).not.toContain('Informe o CPF ou o CNPJ.');
      expect(update).toHaveBeenCalledTimes(1);
      const payload = update.mock.calls[0][1] as UpdateDriverRequest;
      expect(payload.name).toBe('João Pedro Alves Neto');
      expect('document' in payload).toBe(false);
    });

    it.runIf(next)('aberto pelo link: o Resumo diz que o documento falta para alugar, até ser digitado', () => {
      const { el, fixture } = setup(masked('CPF', '***.***.**X-12'), { abrir: 'documento', voltar: '/alugueis/novo' });
      const notes = () => [...el.querySelectorAll('[data-form-note]')].map((n) => [...n.children].map((p) => p.textContent).join(': '));
      expect(notes()).toEqual(['Falta para alugar: Número do documento']);
      field(el).value = '529.982.247-25';
      field(el).dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(notes()).toEqual([]);
    });

    it.each([
      ['de tamanho errado', '*******12'],
      ['terminada em letras', '***.***.**X-AB'],
    ])('máscara %s já diz que o documento não vale: abre vazio sem depender do aluguel', (_, value) => {
      const { el } = setup(masked('CPF', value));
      expect(field(el).disabled).toBe(false);
      expect(field(el).value).toBe('');
    });
  });

  it.each([{}, { abrir: 'documento' }])('sem documento gravado (null) %j: continua obrigatório e o PUT leva o digitado', (query) => {
    const none = { ...complete, document: { type: null, value: null } } as unknown as DriverResponse;
    const { update, c, el } = setup(none, query as Record<string, string>);
    const input = el.querySelector<HTMLInputElement>('#motorista-doc-valor')!;
    c.submit();
    expect(update).not.toHaveBeenCalled();
    input.value = '529.982.247-25';
    input.dispatchEvent(new Event('input'));
    c.submit();
    expect((update.mock.calls[0][1] as UpdateDriverRequest).document).toEqual({ type: 'CPF', value: '52998224725' });
  });

  it.each([{}, { voltar: '/alugueis/novo' }])('o salvar que termina depois de sair da tela %j não puxa a pessoa de volta', (query) => {
    const answer = new Subject<DriverResponse>();
    const { update, c, fixture, navigate, navigateByUrl } = setup(complete, query as Record<string, string>);
    update.mockReturnValue(answer);
    c.submit();
    fixture.destroy();
    answer.next(complete);
    expect(update).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('CNH vencida: "Venceu em … Com a CNH vencida, o aluguel não pode ser criado."', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T12:00:00-03:00'));
    const { c, fixture, el } = setup({ ...complete, licenseExpiry: '2026-11-10' } as DriverResponse);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="cnh-expired"]')!.textContent?.trim()).toBe(
      'Venceu em 10/11/2026. Com a CNH vencida, o aluguel não pode ser criado.',
    );
    c.form.patchValue({ licenseExpiry: '2031-01-01' });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="cnh-expired"]')).toBeNull();
  });
});
