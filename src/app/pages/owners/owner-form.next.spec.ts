import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { DockStore } from '../../components/core/dock/dock.store';
import { LayoutStore } from '../../components/core/layouts/layout.store';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { OwnersService } from '../../services/owners.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { Owner } from '../../types/owner.types';
import { OwnerForm } from './owner-form';

describe('OwnerForm no visual novo', () => {
  it('a taxa ganha o próprio cartão, uma vez só, e a barra salva', () => {
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        { provide: OwnersService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(OwnerForm);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('[data-owner-fee]')).toHaveLength(1);
    const card = el.querySelector('[data-owner-fee]')!.closest('app-page-card')!;
    expect(card.textContent).toContain('Sua taxa de administração');
    expect(card.querySelector('[data-owner-pix]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-form-save]')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Informe o nome completo ou a razão social.');
  });

  let get: ReturnType<typeof vi.fn<(id: string, context?: HttpContext) => Observable<unknown>>>;

  function mount(owner: Partial<Owner> | null, read?: Observable<never>) {
    get = vi.fn((_id: string, _context?: HttpContext) => read ?? of({ owner, vehicles: [] }));
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(owner ? { id: 'o1' } : {}) } } },
        { provide: OwnersService, useValue: { get } },
      ],
    });
    const fixture = TestBed.createComponent(OwnerForm);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = (selector: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const summary = () => el.querySelector('[data-form-summary]')!.textContent!.replace(/\s+/g, ' ');
    return { el, fixture, type, summary };
  }

  it('o Resumo diz o que falta, e só o CNPJ já basta', () => {
    const { type, summary } = mount(null);
    expect(summary()).toContain('Nome, CPF ou CNPJ, telefone, chave Pix, taxa e autorização do proprietário');
    type('[data-owner-name]', 'Lima Frotas');
    type('[data-owner-cnpj]', '11.222.333/0001-81');
    type('[data-owner-phone]', '(11) 98412-3377');
    expect(summary()).toContain('Falta para salvarChave Pix, taxa e autorização do proprietário');
  });

  it('a porcentagem mostra quanto fica e quanto vai', () => {
    const { el, type } = mount(null);
    expect(el.querySelector('[data-fee-example]')).toBeNull();
    type('[data-owner-fee]', '12,5');
    expect(el.querySelector('[data-fee-example]')!.textContent!.replace(/\s+/g, ' ')).toContain(
      'De R$ 1.000,00 recebidos, você fica com R$ 125,00 e repassa R$ 875,00.',
    );
  });

  it('edição: o gravado não falta, e tirar o único documento volta a faltar', () => {
    const { el, fixture, summary } = mount({
      id: 'o1', fullName: 'Lima Frotas', phone: '11984123377', cpfMasked: null, cnpjMasked: '**.***.***/****-81',
      pixKeyMasked: 'f***@exemplo.test', feeType: 'PERCENT', feeValue: 1500, payoutFrequency: 'MONTHLY', vehicleCount: 2,
      consentAt: '2026-06-04T10:00:00',
    });
    expect(summary()).toContain('Carros2');
    expect(summary()).toContain('04/06/2026');
    expect(summary()).not.toContain('Falta para salvar');
    expect(el.querySelector('[data-testid="create-progress"]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-owner-cnpj-remove]')!.click();
    fixture.detectChanges();
    expect(summary()).toContain('Falta para salvarCPF ou CNPJ');
  });

  const head = (el: HTMLElement) => el.querySelector('header')!.textContent!.replace(/\s+/g, ' ').trim();

  it.each([
    ['lendo', NEVER],
    ['falhou', throwError(() => new HttpErrorResponse({ status: 500 }))],
  ])('edição que ainda não abriu (%s): título curto e nada do cadastro novo', (_, read) => {
    const { el, fixture } = mount({ id: 'o1' }, read);
    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Editar proprietário');
    TestBed.inject(DockStore).head.set('form');
    fixture.detectChanges();
    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Proprietário');
    expect(head(el)).not.toContain('Dono de um ou mais carros');
  });

  it('aberta, a edição tem o título do desenho e o nome da pessoa', () => {
    const { el } = mount({ id: 'o1', fullName: 'Lima Frotas', pixKeyMasked: 'f***@exemplo.test' });
    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Editar proprietário');
    expect(head(el)).toContain('Lima Frotas');
    expect(el.querySelector('[data-owner-pix]')!.closest('app-form-field')!.textContent).toContain(
      'O Pix é feito por você, no seu banco.',
    );
  });

  it('o e-mail diz para que serve, e a administradora mostra o nome da locadora', () => {
    const { el, fixture } = mount(null);
    const store = TestBed.inject(LayoutStore);
    store.selectedTenant.set({ ...store.selectedTenant(), id: 'c1', name: 'Locadora Exemplo' });
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-email]')!.closest('app-form-field')!.textContent).toContain(
      'Para onde vai a prestação de contas.',
    );
    expect(el.querySelector<HTMLInputElement>('[data-owner-administrator]')!.placeholder).toBe('Locadora Exemplo');
  });

  it('a falha da leitura é da página: nenhum aviso geral repete', () => {
    mount({ id: 'o1', fullName: 'Lima Frotas' });
    expect(get.mock.calls[0][1]?.get(OWNED_HTTP_ERRORS)).toBe(true);
  });

  it('abrindo a edição, blocos no lugar dos campos, nunca um formulário vazio', () => {
    const { el } = mount({ id: 'o1' }, NEVER);
    expect(el.querySelector('app-form-loading')).not.toBeNull();
    expect(el.querySelector('form')).toBeNull();
  });
});
