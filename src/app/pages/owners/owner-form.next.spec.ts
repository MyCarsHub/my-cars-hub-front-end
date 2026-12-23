import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, of } from 'rxjs';
import { describe, expect, it } from 'vitest';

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

  function mount(owner: Partial<Owner> | null, read?: Observable<never>) {
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(owner ? { id: 'o1' } : {}) } } },
        { provide: OwnersService, useValue: { get: () => read ?? of({ owner, vehicles: [] }) } },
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

  it('abrindo a edição, blocos no lugar dos campos, nunca um formulário vazio', () => {
    const { el } = mount({ id: 'o1' }, NEVER);
    expect(el.querySelector('app-form-loading')).not.toBeNull();
    expect(el.querySelector('form')).toBeNull();
  });
});
