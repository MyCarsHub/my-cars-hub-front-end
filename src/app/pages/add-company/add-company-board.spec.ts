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
});
