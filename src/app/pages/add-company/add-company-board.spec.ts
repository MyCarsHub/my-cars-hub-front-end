import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { AddCompany } from './add-company';

/** Visual novo: a página única usa a validação e o envio do caminho em passos. */
describe('AddCompany no visual novo', () => {
  function open() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideUiNextOn()],
    });
    const fixture = TestBed.createComponent(AddCompany);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne((r) => r.url.startsWith(environment.apiUrl))
      .flush([{ planCode: 'PRO', name: 'Pro', fullPrice: 149.9, discountedPrice: 134.91, discountPercent: 10 }]);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('mostra tudo numa página, com o plano e o recibo', () => {
    const { el } = open();
    expect(el.querySelector('app-add-company-board')).not.toBeNull();
    expect(el.textContent).toContain('Outra locadora minha');
    expect(el.textContent).toContain('Locadora de terceiro');
    expect(el.querySelector('#ac-name')).not.toBeNull();
    expect(el.textContent).toContain('Pro');
  });

  it('enviar vazio não cria nada e pede a escolha', () => {
    const { fixture, el } = open();
    el.querySelector<HTMLButtonElement>('[data-testid="ac-next"]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Falta escolher');
    TestBed.inject(HttpTestingController).verify();
  });

  it('sem os dados da locadora não envia', () => {
    const { fixture, el } = open();
    el.querySelector<HTMLInputElement>('input[name="acb-ownership"][value="SELF"]')!.click();
    el.querySelector<HTMLInputElement>('input[name="acb-plan"]')!.click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="ac-next"]')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Nome da empresa é obrigatório.');
    TestBed.inject(HttpTestingController).verify();
  });

  function fillData(el: HTMLElement): void {
    for (const [id, value] of Object.entries({
      'ac-name': 'Rota Sul', 'ac-cep': '06653020', 'ac-street': 'Rua A', 'ac-number': '1',
      'ac-city': 'Itapevi', 'ac-uf': 'SP', 'ac-owner-cpf': '529.982.247-25',
    })) {
      const input = el.querySelector<HTMLInputElement>('#' + id)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
  }

  function thirdParty(payer: 'OWNER' | 'ME') {
    const view = open();
    view.el.querySelector<HTMLInputElement>('input[name="acb-ownership"][value="THIRD_PARTY"]')!.click();
    view.fixture.detectChanges();
    view.el.querySelector<HTMLInputElement>(`input[name="acb-payer"][value="${payer}"]`)!.click();
    view.el.querySelector<HTMLInputElement>('input[name="acb-plan"]')!.click();
    view.fixture.detectChanges();
    return view;
  }

  const receipt = (el: HTMLElement) =>
    el.querySelector('[data-testid="ac-summary"]')!.textContent!.replace(/\s+/g, ' ');

  it('o dono paga: o recibo não cobra você e a nota sai no nome da locadora', () => {
    const { el } = thirdParty('OWNER');
    expect(receipt(el)).toContain('R$ 0,00');
    expect(receipt(el)).toContain('O dono paga R$ 134,91/mês');
    expect(receipt(el)).toContain('No nome da locadora');
    expect(receipt(el)).not.toContain('No seu nome');
    expect(receipt(el)).toContain('O dono informa o cartão');
  });

  it('eu pago: o recibo cobra você', () => {
    const { el } = thirdParty('ME');
    expect(receipt(el)).toContain('R$ 134,91');
    expect(receipt(el)).toContain('No seu nome');
  });

  it('e-mail do dono inválido recebe o foco', () => {
    const { fixture, el } = thirdParty('OWNER');
    document.body.appendChild(el);
    fillData(el);
    el.querySelector<HTMLButtonElement>('[data-testid="ac-next"]')!.click();
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('ac-owner-email');
    el.remove();
  });

  it('a falha do envio aparece junto do botão de enviar', () => {
    const { fixture, el } = thirdParty('OWNER');
    fillData(el);
    const email = el.querySelector<HTMLInputElement>('#ac-owner-email')!;
    email.value = 'dono@exemplo.com';
    email.dispatchEvent(new Event('input'));
    el.querySelector<HTMLButtonElement>('[data-testid="ac-next"]')!.click();
    TestBed.inject(HttpTestingController)
      .expectOne(`${environment.apiUrl}/companies/additional`)
      .flush({}, { status: 500, statusText: 'x' });
    fixture.detectChanges();
    const bar = el.querySelector('[data-testid="ac-next"]')!.parentElement!;
    expect(bar.querySelector('app-alert-banner')).not.toBeNull();
    expect(el.querySelector('[data-testid="ac-summary"] app-alert-banner')).not.toBeNull();
  });
});
