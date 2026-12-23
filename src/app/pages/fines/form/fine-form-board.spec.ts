import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { FineForm } from '../fine-form';

const STORED = {
  id: 'a', createdDate: '2026-12-01T09:00:00', vehicleId: 'v1', driverId: null, infractionCode: null, description: 'Avançar o sinal',
  infractionDate: '2026-11-11T14:30:00', location: null, amountCents: 13016, points: 4, severity: 'MEDIA', dueDate: null,
  status: 'PENDING', paidDate: null, notes: null, paidBy: 'DRIVER', rentalId: null, rental: null, source: 'MANUAL',
};

function open(id: string | null) {
  const params = new BehaviorSubject(convertToParamMap(id ? { id } : {}));
  TestBed.configureTestingModule({
    providers: [
      provideUiNextOn(), provideRouter([]), provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { get snapshot() { return { paramMap: params.value, queryParamMap: convertToParamMap({}) }; }, paramMap: params },
      },
    ],
  });
  const fixture = TestBed.createComponent(FineForm);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, params, http: TestBed.inject(HttpTestingController), text: () => (el.textContent ?? '').replace(/\s+/g, ' ') };
}

describe('Formulário da multa no visual novo', () => {
  it('cadastro: sem Situação nem Origem, e diz que quem paga vem depois', () => {
    const { text } = open(null);
    expect(text()).toContain('Quem paga você decide depois, na multa.');
    expect(text()).not.toContain('Situação');
    expect(text()).not.toContain('Origem');
  });

  it('edição: Situação e Origem aparecem, o carro fica travado com o motivo', () => {
    const { fixture, http, text } = open('a');
    http.expectOne((r) => r.url.endsWith('/fines/a')).flush(STORED);
    fixture.detectChanges();
    expect(text()).toContain('Situação');
    expect(text()).toContain('Cadastro manual');
    expect(text()).toContain('O veículo não pode ser alterado.');
    expect(text()).toContain('Quem paga: o motorista. Para mudar, abra a multa.');
  });

  it('a resposta atrasada de outra multa não preenche a que está aberta', () => {
    const { fixture, http, params } = open('a');
    const slow = http.expectOne((r) => r.url.endsWith('/fines/a'));
    params.next(convertToParamMap({ id: 'b' }));
    if (!slow.cancelled) slow.flush(STORED);
    http.expectOne((r) => r.url.endsWith('/fines/b')).flush({ ...STORED, id: 'b', description: 'Rodízio municipal' });
    fixture.detectChanges();
    const form = (fixture.componentInstance as unknown as { form: { getRawValue(): { description: string } } }).form;
    expect(form.getRawValue().description).toBe('Rodízio municipal');
  });

  it('leitura falhou: oferece tentar de novo', () => {
    const { fixture, el, http } = open('a');
    http.expectOne((r) => r.url.endsWith('/fines/a')).flush({ message: 'x' }, { status: 500, statusText: 'x' });
    fixture.detectChanges();
    expect(el.querySelector('app-load-failed')).not.toBeNull();
  });
});
