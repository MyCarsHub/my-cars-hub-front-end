import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { Owner, OwnerRequest } from '../../types/owner.types';
import { OwnerForm } from './owner-form';

const CPF_MASK = '***.***.**X-56';
const CNPJ_MASK = '**.***.***/****-81';
const PIX_MASK = 'a***@exemplo.com';
const SAVED_HINT = 'Preencha só para trocar.';

/** Edição do proprietário: a leitura só traz máscaras, então vazio NUNCA pode apagar (FIX-0981). */
describe('OwnerForm — edição não apaga o que está gravado', () => {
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
      click('[data-owner-save]');
      expect(update).toHaveBeenCalledTimes(1);
      return update.mock.calls[0][1] as OwnerRequest;
    };
    return { el, click, type, save, update, create };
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

  it('cadastro rápido só com CNPJ: o CPF que falta é pedido na tela, sem mandar', () => {
    const { el, click, update } = setup({ cpfMasked: null });
    expect(el.querySelector('[data-owner-cpf]')?.getAttribute('aria-required')).toBe('true');
    click('[data-owner-save]');
    expect(update).not.toHaveBeenCalled();
    expect(description(el, '[data-owner-cpf]')).toContain('Informe o CPF');
  });

  it('se a leitura falha, não abre um formulário em branco que gravaria por cima', () => {
    const { el } = setup({}, throwError(() => new Error('offline')));
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Não foi possível carregar');
  });

  it('cadastro continua igual: sem CNPJ vai null e nada diz "Gravado"', () => {
    const { el, click, type, create } = setup({}, undefined, null);
    expect(el.textContent).not.toContain(SAVED_HINT);
    expect(el.querySelector('[data-owner-cnpj-remove]')).toBeNull();
    type('[data-owner-name]', 'Antônio Ribeiro');
    type('[data-owner-cpf]', '529.982.247-25');
    type('[data-owner-phone]', '(11) 98412-3377');
    type('[data-owner-pix]', 'antonio@exemplo.com');
    type('[data-owner-fee]', '15');
    click('[data-owner-consent]');
    click('[data-owner-save]');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ cpf: '52998224725', cnpj: null, pixKey: 'antonio@exemplo.com' }),
    );
  });
});
