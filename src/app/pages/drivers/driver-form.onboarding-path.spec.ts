import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CepService } from '../../services/cep.service';
import { stubMedia } from '../../components/core/bottom-sheet/sheet.testing';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverForm } from './driver-form';

/**
 * Auditoria do caminho até o 1º aluguel (15/12): #1 (a CNH é necessária para alugar) e #9
 * (CEP com máscara e busca aos 8 dígitos; teclado numérico no CPF).
 */
describe.each(LOOKS)('DriverForm — caminho até o 1º aluguel ($look)', ({ next }) => {
  let harness: RouterTestingHarness;
  let lookup: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    // No computador a data é digitada; no celular ela abre o calendário da folha.
    if (next) stubMedia('64rem');
    lookup = vi.fn().mockReturnValue(
      of({ street: 'Praça da Sé', district: 'Sé', city: 'São Paulo', uf: 'SP' }),
    );
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next),
        provideRouter([{ path: 'motoristas/novo', component: DriverForm }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CepService, useValue: { lookup } },
      ],
    });
    harness = await RouterTestingHarness.create();
    await TestBed.inject(Router).navigateByUrl('/motoristas/novo');
    harness.detectChanges();
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  const dom = () => harness.fixture.nativeElement as HTMLElement;
  const byId = <T extends HTMLElement>(id: string) => dom().querySelector(`#${id}`) as T;

  async function type(el: HTMLInputElement | HTMLSelectElement, value: string): Promise<void> {
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  function labelled(label: string): HTMLInputElement {
    const tag = Array.from(dom().querySelectorAll('label')).find((el) => el.textContent?.trim().startsWith(label));
    const input = tag && dom().querySelector<HTMLInputElement>(`#${tag.htmlFor}`);
    if (!input) throw new Error(`no field labelled ${label}`);
    return input;
  }

  describe('#1 CNH necessária para alugar', () => {
    it('o cartão da CNH diz que ela é necessária para alugar, e os três campos apontam para a frase', () => {
      const hint = dom().querySelector('[data-testid="cnh-required-hint"]');
      expect(hint?.textContent?.trim()).toBe(
        next
          ? 'Pode cadastrar sem. A CNH só é pedida na hora de alugar.'
          : 'Necessária para alugar: número, categoria e validade.',
      );
      expect(hint?.id).toBe('motorista-cnh-required');
      // A data do visual novo é o campo comum, que só aponta para a própria ajuda.
      for (const id of ['motorista-cnh', 'motorista-categoria', ...(next ? [] : ['motorista-vencimento'])]) {
        expect(byId(id).getAttribute('aria-describedby')).toContain('motorista-cnh-required');
      }
      expect(dom().textContent).not.toContain('completa a CNH e o endereço no primeiro');
      if (next) return; // The same sentence, already checked above.
      expect(dom().querySelector('[data-testid="invite-info"]')?.textContent).toContain(
        'A CNH é necessária para alugar',
      );
    });
  });

  describe('#9 CEP e documento', () => {
    it('o CEP abre o teclado numérico e pede o autocomplete de CEP', () => {
      const cep = byId<HTMLInputElement>('motorista-cep');
      expect(cep.getAttribute('inputmode')).toBe('numeric');
      expect(cep.getAttribute('autocomplete')).toBe('postal-code');
    });

    it('mascara enquanto digita e, aos 8 dígitos, preenche o endereço sem sair do campo', async () => {
      const cep = byId<HTMLInputElement>('motorista-cep');
      await type(cep, '0100');
      expect(lookup).not.toHaveBeenCalled();
      await type(cep, '01001000');
      expect(cep.value).toBe('01001-000');
      expect(lookup).toHaveBeenCalledWith('01001000');
      expect(labelled('Rua').value).toBe('Praça da Sé');
      expect(labelled('Bairro').value).toBe('Sé');
      expect(labelled('Cidade').value).toBe('São Paulo');
      expect(byId<HTMLSelectElement>('motorista-uf').value).toBe('SP');
    });

    it('o que o CEP não traz fica como a pessoa deixou', async () => {
      lookup.mockReturnValue(of({ street: '', district: '', city: 'Itapevi', uf: 'SP' }));
      await type(labelled('Rua'), 'Rua das Flores');
      await type(byId('motorista-cep'), '06650000');
      expect(labelled('Rua').value).toBe('Rua das Flores');
      expect(labelled('Cidade').value).toBe('Itapevi');
    });

    it('CPF (o padrão) abre o teclado numérico; CNPJ, o de texto', async () => {
      const doc = byId<HTMLInputElement>('motorista-doc-valor');
      expect(doc.getAttribute('inputmode')).toBe('numeric');
      await type(byId('motorista-doc-tipo'), 'CNPJ');
      expect(doc.getAttribute('inputmode')).toBe('text');
    });

    it('dado do motorista não puxa o autopreenchimento do dono', () => {
      expect(labelled('Nome completo').getAttribute('autocomplete')).toBe('off');
      expect(labelled('E-mail').getAttribute('autocomplete')).toBe('off');
      expect(labelled('E-mail').getAttribute('inputmode')).toBe('email');
      expect(byId('motorista-phone').getAttribute('autocomplete')).toBe('off');
    });

    it('#14 RG aceita até 15 dígitos (o limite do back); até 10 segue a máscara', async () => {
      const rg = byId<HTMLInputElement>('motorista-rg');
      expect(rg.getAttribute('maxlength')).toBe('15');
      await type(rg, '123456789');
      expect(rg.value).toBe('12.345.678-9');
      await type(rg, '1234567890123456');
      expect(rg.value).toBe('123456789012345');
      expect(dom().querySelector('#motorista-rg-error')).toBeNull();
    });

    it('mensagem de campo vazio diz o que falta, não o formato', async () => {
      const email = labelled('E-mail');
      await type(email, 'x');
      await type(email, '');
      expect(dom().textContent).toContain('Informe o e-mail.');
    });
  });
});
