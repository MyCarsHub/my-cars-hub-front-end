import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { SessionService } from '../../services/session.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { Owner, OwnerRequest } from '../../types/owner.types';
import { OwnerForm } from './owner-form';
import { PHONES, UNFIT_PHONES, acceptsPaste, typePhone } from '../../utils/phone-cases.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const CPF_MASK = '***.***.**X-56';
const CNPJ_MASK = '**.***.***/****-81';
const PIX_MASK = 'a***@exemplo.com';
const SAVED_HINT = 'Preencha só para trocar.';

/** Edição do proprietário: a leitura só traz máscaras, então vazio NUNCA pode apagar (FIX-0981). */
describe.each(LOOKS)('OwnerForm — edição não apaga o que está gravado ($look)', ({ next }) => {
  function setup(over: Partial<Owner> = {}, read?: Observable<never>, id: string | null = 'o1') {
    TestBed.resetTestingModule();
    const update = vi.fn().mockReturnValue(of({ id: 'o1' }));
    const create = vi.fn().mockReturnValue(of({ id: 'o1' }));
    const owner: Owner = {
      id: 'o1', createdDate: null, fullName: 'Antônio Ribeiro', phone: '11984123377', email: null,
      cpfMasked: CPF_MASK, cnpjMasked: CNPJ_MASK, pixKeyMasked: PIX_MASK, feeType: 'PERCENT',
      feeValue: 1500, payoutFrequency: 'MONTHLY', administratorName: null,
      consentAt: '2026-03-02T10:00:00', vehicleCount: 1, complete: true, address: null, ...over,
    };
    TestBed.configureTestingModule({
      imports: [OwnerForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } },
        },
        {
          provide: OwnersService,
          useValue: { create, update, get: () => read ?? of({ owner, vehicles: [] }) },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerForm);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const click = (selector: string) => {
      (el.querySelector(selector) as HTMLElement).click();
      fixture.detectChanges();
    };
    const type = (selector: string, value: string) => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const save = (): OwnerRequest => {
      click('[data-owner-save], [data-form-save]');
      expect(update).toHaveBeenCalledTimes(1);
      return update.mock.calls[0][1] as OwnerRequest;
    };
    return { el, fixture, click, type, save, update, create };
  }

  function description(el: HTMLElement, selector: string): string {
    const ids = el.querySelector(selector)?.getAttribute('aria-describedby')?.split(' ') ?? [];
    return ids.map((id) => el.querySelector(`[id="${id}"]`)?.textContent ?? '').join(' ');
  }

  it('mudar só o telefone mantém CPF, CNPJ e Pix (null)', () => {
    const { type, save } = setup();
    type('[data-owner-phone]', '(11) 98888-7777');
    expect(save()).toEqual(
      expect.objectContaining({ phone: '11988887777', cpf: null, cnpj: null, pixKey: null }),
    );
  });

  it('"Remover CNPJ" avisa o que vai acontecer e só então manda vazio', () => {
    const { el, click, save } = setup();
    click('[data-owner-cnpj-remove]');
    expect(description(el, '[data-owner-cnpj]')).toContain('será apagado quando você salvar');
    expect(el.querySelector('[role=status]')?.textContent).toContain('será apagado');
    expect(save().cnpj).toBe('');
  });

  it('remover pode ser desfeito antes de salvar', () => {
    const { el, click, save } = setup();
    click('[data-owner-cnpj-remove]');
    click('[data-owner-cnpj-remove]');
    expect(description(el, '[data-owner-cnpj]')).toContain(SAVED_HINT);
    expect(save().cnpj).toBeNull();
  });

  it('CNPJ novo é enviado, mesmo depois de pedir para remover', () => {
    const { click, type, save } = setup();
    click('[data-owner-cnpj-remove]');
    type('[data-owner-cnpj]', '11.222.333/0001-81');
    expect(save().cnpj).toBe('11222333000181');
  });

  it('remover limpa um CNPJ inválido digitado e deixa salvar', () => {
    const { click, type, save } = setup();
    type('[data-owner-cnpj]', '11.111');
    click('[data-owner-cnpj-remove]');
    expect(save().cnpj).toBe('');
  });

  it('sem CNPJ gravado não oferece remover e manda null', () => {
    const { el, save } = setup({ cnpjMasked: null });
    expect(el.querySelector('[data-owner-cnpj-remove]')).toBeNull();
    expect(save().cnpj).toBeNull();
  });

  it('CPF, CNPJ e Pix gravados aparecem no campo vazio, com a dica ligada a ele', () => {
    const { el } = setup();
    for (const [selector, mask] of [
      ['[data-owner-cpf]', CPF_MASK],
      ['[data-owner-cnpj]', CNPJ_MASK],
      ['[data-owner-pix]', PIX_MASK],
    ]) {
      const input = el.querySelector(selector) as HTMLInputElement;
      expect(input.value, selector).toBe('');
      expect(input.placeholder, selector).toBe(mask);
      expect(description(el, selector), selector).toContain(SAVED_HINT);
    }
  });

  it('só com CNPJ gravado: salva sem pedir CPF e mantém o CNPJ (null)', () => {
    const { el, save } = setup({ cpfMasked: null });
    expect(el.querySelector('[data-owner-cpf]')?.getAttribute('aria-required')).toBeNull();
    expect(save()).toEqual(expect.objectContaining({ cpf: null, cnpj: null }));
  });

  it('remover o único documento é recusado; desfazer libera e mantém o gravado', () => {
    const { el, click, save, update } = setup({ cpfMasked: null });
    click('[data-owner-cnpj-remove]');
    click('[data-owner-save], [data-form-save]');
    expect(update).not.toHaveBeenCalled();
    expect(description(el, '[data-owner-cnpj]')).toContain('Para remover o CNPJ, informe o CPF');
    click('[data-owner-cnpj-remove]');
    expect(save()).toEqual(expect.objectContaining({ cpf: null, cnpj: null }));
  });

  it('trocar o único documento: digitar o CPF libera a remoção do CNPJ', () => {
    const { click, type, save } = setup({ cpfMasked: null });
    click('[data-owner-cnpj-remove]');
    click('[data-owner-save], [data-form-save]');
    type('[data-owner-cpf]', '529.982.247-25');
    expect(save()).toEqual(expect.objectContaining({ cpf: '52998224725', cnpj: '' }));
  });

  it.each([
    ['sair da tela', (f: ComponentFixture<OwnerForm>) => f.destroy()],
    ['trocar de empresa', () => TestBed.inject(SessionService).setItem('selectedCompanyId', 'empresa-b')],
  ])('o salvar que termina depois de %s não avisa nem puxa a pessoa de volta', (_, leave) => {
    const answer = new Subject<{ id: string }>();
    const { click, update, fixture } = setup();
    update.mockReturnValue(answer);
    click('[data-owner-save], [data-form-save]');
    leave(fixture);
    answer.next({ id: 'o1' });
    expect(update).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(NotificationService).success).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    sessionStorage.clear();
  });

  it('o erro que chega depois de sair fica para o aviso geral, não some', () => {
    const answer = new Subject<{ id: string }>();
    const { click, update, fixture } = setup();
    const claim = vi.spyOn(TestBed.inject(ApiErrorService), 'claim');
    update.mockReturnValue(answer);
    click('[data-owner-save], [data-form-save]');
    fixture.destroy();
    answer.error(new HttpErrorResponse({ status: 500 }));
    expect(claim).not.toHaveBeenCalled();
  });

  it.each([
    ['com +55', '+55 11 98412-3377', '(11) 98412-3377'],
    ['de 12 dígitos', '551132654321', '(11) 3265-4321'],
    ['do DDD 55', '55999999999', '(55) 99999-9999'],
    ['de fora, sem formato', '+1 415 555 0100', '+1 415 555 0100'],
    ['com 55 e sem o mais', '5511984123377', '(11) 98412-3377'],
    ['fixo', '1133000003', '(11) 3300-0003'],
    ['celular', '11984123377', '(11) 98412-3377'],
  ])('telefone gravado %s: abre inteiro e, intocado, volta exatamente como estava', (_, stored, shown) => {
    const { el, save } = setup({ phone: stored });
    expect(el.querySelector<HTMLInputElement>('[data-owner-phone]')!.value).toBe(shown);
    expect(el.textContent).not.toContain('telefone.');
    expect(save().phone).toBe(stored);
  });

  it.each(PHONES)('telefone trocado por %s: mostra %s e salva %s', (typed, shown, digits) => {
    const { el, type, save } = setup({ phone: '+55 11 98412-3377' });
    expect(acceptsPaste(el.querySelector<HTMLInputElement>('[data-owner-phone]')!)).toBe(true);
    type('[data-owner-phone]', typed);
    expect(el.querySelector<HTMLInputElement>('[data-owner-phone]')!.value).toBe(shown);
    expect(save().phone).toBe(digits);
  });

  it('telefone digitado tecla a tecla com o 55 na frente salva o número certo', () => {
    const { el, type, save } = setup();
    type('[data-owner-phone]', '');
    typePhone(el.querySelector<HTMLInputElement>('[data-owner-phone]')!, '5511984123378');
    expect(save().phone).toBe('11984123378');
  });

  it.each(UNFIT_PHONES)('telefone trocado por %s não salva', (typed) => {
    const { el, type, click, update } = setup();
    type('[data-owner-phone]', typed);
    click('[data-owner-save], [data-form-save]');
    expect(update).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Telefone com DDD');
  });

  it('telefone gravado com +55 e corrigido: vai o número certo, sem o código do país', () => {
    const { type, save } = setup({ phone: '+55 11 98412-3377' });
    type('[data-owner-phone]', '+55 11 98412-3378');
    expect(save().phone).toBe('11984123378');
  });

  it('se a leitura falha, não abre um formulário em branco que gravaria por cima', () => {
    const { el } = setup({}, throwError(() => new Error('offline')));
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Não foi possível carregar');
  });

  function fillNew(type: (selector: string, value: string) => void, click: (s: string) => void) {
    type('[data-owner-name]', 'Antônio Ribeiro');
    type('[data-owner-phone]', '(11) 98412-3377');
    type('[data-owner-pix]', 'antonio@exemplo.com');
    type('[data-owner-fee]', '15');
    click('input[data-owner-consent], [data-owner-consent] input');
  }

  it.each([
    ['CPF', '[data-owner-cpf]', '529.982.247-25', { cpf: '52998224725', cnpj: null }],
    ['CNPJ', '[data-owner-cnpj]', '11.222.333/0001-81', { cpf: null, cnpj: '11222333000181' }],
  ])('cadastro só com %s: o outro vai null e nada diz "Gravado"', (_, field, value, documents) => {
    const { el, click, type, create } = setup({}, undefined, null);
    expect(el.textContent).not.toContain(SAVED_HINT);
    expect(el.querySelector('[data-owner-cnpj-remove]')).toBeNull();
    fillNew(type, click);
    type(field, value);
    click('[data-owner-save], [data-form-save]');
    expect(create).toHaveBeenCalledWith(expect.objectContaining(documents));
  });

  it('cadastro sem documento é recusado; digitar só o CNPJ limpa o erro e salva', () => {
    const { el, click, type, create } = setup({}, undefined, null);
    expect(description(el, '[data-owner-cpf]')).toContain('CPF, CNPJ ou os dois');
    fillNew(type, click);
    click('[data-owner-save], [data-form-save]');
    expect(create).not.toHaveBeenCalled();
    expect(description(el, '[data-owner-cpf]')).toContain('Informe o CPF ou o CNPJ');
    type('[data-owner-cnpj]', '11.222.333/0001-81');
    expect(description(el, '[data-owner-cpf]')).not.toContain('Informe o CPF ou o CNPJ');
    click('[data-owner-save], [data-form-save]');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('o erro de um CPF digitado errado não some ao preencher o CNPJ', () => {
    const { el, click, type, create } = setup({}, undefined, null);
    fillNew(type, click);
    type('[data-owner-cpf]', '111.111.111-11');
    type('[data-owner-cnpj]', '11.222.333/0001-81');
    click('[data-owner-save], [data-form-save]');
    expect(create).not.toHaveBeenCalled();
    expect(description(el, '[data-owner-cpf]')).toContain('CPF inválido');
  });
});
