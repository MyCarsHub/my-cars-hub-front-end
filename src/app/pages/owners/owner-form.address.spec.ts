import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { OwnerAddress } from '../../types/owner.types';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { OwnerForm } from './owner-form';

/** "Endereço (opcional)" do proprietário, mapeado para `address` do `OwnerRequest`. */
describe.each(LOOKS)('OwnerForm — endereço (opcional) ($look)', ({ next }) => {
  const STORED: OwnerAddress = {
    cep: '01310-100', street: 'Avenida Paulista', number: '1000', complement: null,
    district: 'Bela Vista', city: 'São Paulo', uf: 'SP',
  };

  function setup(id: string | null, address: OwnerAddress | null = null) {
    TestBed.resetTestingModule();
    const create = vi.fn().mockReturnValue(of({ id: 'o1' }));
    const update = vi.fn().mockReturnValue(of({ id: 'o1' }));
    const owner = {
      id: 'o1', fullName: 'Antônio Ribeiro', phone: '11984123377', email: null, pixKeyMasked: '*******0001',
      cpfMasked: '***.***.**X-56', cnpjMasked: null, feeType: 'PERCENT', feeValue: 1500,
      payoutFrequency: 'MONTHLY', administratorName: null, consentAt: '2026-03-02T10:00:00', address,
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
          useValue: { create, update, get: vi.fn().mockReturnValue(of({ owner, vehicles: [] })) },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerForm);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, create, update };
  }

  function type(el: HTMLElement, selector: string, value: string): void {
    const input = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    input.value = value;
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input'));
  }

  function fillRequired(el: HTMLElement): void {
    type(el, '[data-owner-name]', 'Antônio Ribeiro');
    type(el, '[data-owner-cpf]', '529.982.247-25');
    type(el, '[data-owner-phone]', '(11) 98412-3377');
    type(el, '[data-owner-pix]', 'antonio@exemplo.com');
    type(el, '[data-owner-fee]', '15');
    (el.querySelector('input[data-owner-consent], [data-owner-consent] input') as HTMLInputElement).click();
  }

  it('mostra o bloco "Endereço (opcional)" com os sete campos em 16px', () => {
    const { el } = setup(null);
    expect(el.textContent).toContain(next ? 'Opcional. Aparece no contrato' : 'Endereço (opcional)');
    for (const f of ['cep', 'street', 'number', 'complement', 'district', 'city', 'uf']) {
      const field = el.querySelector(`[data-address-${f}]`);
      expect(field, f).not.toBeNull();
      expect(field?.className).toContain('text-base');
    }
  });

  it('cadastro sem endereço envia address null', () => {
    const { el, create } = setup(null);
    fillRequired(el);
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ address: null }));
  });

  it('cadastro com endereço envia o objeto, CEP só com dígitos e vazio como null', () => {
    const { el, create } = setup(null);
    fillRequired(el);
    type(el, '[data-address-cep]', '01310-100');
    type(el, '[data-address-street]', 'Avenida Paulista');
    type(el, '[data-address-number]', '1000');
    type(el, '[data-address-district]', 'Bela Vista');
    type(el, '[data-address-city]', 'São Paulo');
    type(el, '[data-address-uf]', 'SP');
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        address: {
          cep: '01310100', street: 'Avenida Paulista', number: '1000', complement: null,
          district: 'Bela Vista', city: 'São Paulo', uf: 'SP',
        },
      }),
    );
  });

  it('edição abre com o endereço gravado e, sem mexer, manda address null (o backend mantém)', () => {
    // O backend devolve só cidade/UF quando não consegue abrir o endereço cifrado: reenviar o que
    // veio da leitura gravaria isso por cima da rua, do número e do CEP.
    const { el, update } = setup('o1', STORED);
    expect((el.querySelector('[data-address-street]') as HTMLInputElement).value).toBe('Avenida Paulista');
    type(el, '[data-owner-administrator]', 'Lima Frotas');
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1].address).toBeNull();
    expect(update.mock.calls[0][1].administratorName).toBe('Lima Frotas');
  });

  it('edição que mexe no endereço manda o endereço inteiro do formulário', () => {
    const { el, update } = setup('o1', STORED);
    type(el, '[data-address-number]', '2000');
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    expect(update.mock.calls[0][1].address).toEqual(
      expect.objectContaining({ street: 'Avenida Paulista', number: '2000', cep: '01310100', city: 'São Paulo' }),
    );
  });

  it('edição: apagar todos os campos manda o endereço em branco (o backend limpa)', () => {
    const { el, update } = setup('o1', STORED);
    for (const f of ['cep', 'street', 'number', 'district', 'city']) type(el, `[data-address-${f}]`, '');
    type(el, '[data-address-uf]', '');
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    expect(update).toHaveBeenCalledWith(
      'o1',
      expect.objectContaining({
        address: { cep: '', street: '', number: '', complement: '', district: '', city: '', uf: '' },
      }),
    );
  });

  it('edição de quem não tinha endereço, sem preencher: address null (mantém)', () => {
    const { el, update } = setup('o1', null);
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    expect(update).toHaveBeenCalledWith('o1', expect.objectContaining({ address: null }));
  });
});
