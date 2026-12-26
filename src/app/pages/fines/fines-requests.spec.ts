import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import type { Fine } from '../../types/fine.types';
import type { FineAppeal } from '../../types/fine-appeal.types';
import { FineAppealResultSheet } from './detail/fine-appeal-result-sheet';
import { FineAppealSheet } from './detail/fine-appeal-sheet';
import { FineDetail } from './fine-detail';
import { FineForm } from './fine-form';
import { FineResponsibilitySheet } from './responsibility/fine-responsibility-sheet';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const APPEAL: FineAppeal = {
  id: 'ap', fineId: 'a', instance: 'JARI', agency: null, protocolNumber: null, filedDate: '2026-11-20', deadline: null,
  result: 'PENDING', resultDate: null, createdDate: '2026-11-20T10:00:00', documents: [],
};
const FINE: Fine = {
  id: 'a', createdDate: '2026-12-01T09:00:00', modifyDate: null, companyId: 'co', vehicleId: 'v1', driverId: 'd1',
  infractionCode: '745-50', description: 'Avançar o sinal', infractionDate: '2026-11-11T14:30:00', location: 'Av. Exemplo, 1000',
  amountCents: 13016, points: 4, severity: 'MEDIA', dueDate: '2099-12-17', status: 'PENDING', paidDate: null,
  notes: 'Nota', paidBy: 'COMPANY', rentalId: 'r1',
  rental: { id: 'r1', driverId: 'd1', status: 'ACTIVE', startDate: '2026-10-10', endDate: '2027-01-16' },
};

interface FormPage {
  form: { patchValue(v: Record<string, unknown>): void; getRawValue(): Record<string, unknown> };
}

/** Cada escrita das telas de multa sai igual nos dois visuais: mesmo método, endereço e corpo. */
describe.each(LOOKS)('Multas, o que vai ao servidor ($look)', ({ next }) => {
  function setup(id: string | null = null): HttpTestingController {
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next), provideRouter([]), provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}), queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
    return TestBed.inject(HttpTestingController);
  }
  const dom = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  /** As folhas podem morar fora do componente: procura no documento. */
  function click(f: ComponentFixture<unknown>, selector: string): void {
    const el = dom(f).querySelector<HTMLElement>(selector) ?? document.querySelector<HTMLElement>(selector);
    expect(el, selector).not.toBeNull();
    el!.click();
    f.detectChanges();
  }
  /** Escolhe a opção pelo valor: botão de hoje ou rádio nativo do visual novo. */
  function pick(f: ComponentFixture<unknown>, attr: string, value: string): void {
    click(f, next ? `input[type=radio][value="${value}"]` : `[${attr}="${value}"]`);
  }
  function writes(http: HttpTestingController) {
    return http.match((r) => r.method !== 'GET').map((t) => ({ method: t.request.method, url: t.request.url.replace(/^.*\/v1/, ''), body: t.request.body as unknown }));
  }
  function answerFine(http: HttpTestingController, f: ComponentFixture<unknown>): void {
    http.expectOne((r) => r.method === 'GET' && r.url.endsWith('/fines/a')).flush(FINE);
    f.detectChanges();
  }

  it('cadastrar', () => {
    const http = setup();
    const f = TestBed.createComponent(FineForm);
    f.detectChanges();
    (f.componentInstance as unknown as FormPage).form.patchValue({
      vehicleId: 'v1', description: ' Avançar o sinal ', infractionDate: '2026-11-11T14:30', amountReais: '130,16', severity: 'MEDIA',
    });
    f.detectChanges();
    click(f, 'button[type=submit]');
    click(f, 'button[type=submit]');
    expect(writes(http)).toEqual([{
      method: 'POST', url: '/fines',
      body: {
        vehicleId: 'v1', driverId: null, infractionCode: null, description: 'Avançar o sinal', infractionDate: '2026-11-11T14:30:00',
        location: null, amountCents: 13016, points: 4, severity: 'MEDIA', dueDate: null, status: 'PENDING', paidDate: null, notes: null,
      },
    }]);
  });

  it('editar, e o que foi digitado fica quando o servidor recusa', () => {
    const http = setup('a');
    const f = TestBed.createComponent(FineForm);
    f.detectChanges();
    answerFine(http, f);
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ status: 'PAID', paidDate: '2026-12-10', notes: 'Outra' });
    f.detectChanges();
    click(f, 'button[type=submit]');
    const [put] = http.match((r) => r.method === 'PUT');
    expect(put.request.body).toEqual({
      driverId: 'd1', infractionCode: '745-50', description: 'Avançar o sinal', infractionDate: '2026-11-11T14:30:00',
      location: 'Av. Exemplo, 1000', amountCents: 13016, points: 4, severity: 'MEDIA', dueDate: '2099-12-17', status: 'PAID',
      paidDate: '2026-12-10', notes: 'Outra',
    });
    const typed = page.form.getRawValue();
    put.flush({ message: 'Falhou' }, { status: 500, statusText: 'x' });
    f.detectChanges();
    expect(page.form.getRawValue()).toEqual(typed);
    expect(dom(f).querySelector('app-alert-banner')).not.toBeNull();
  });

  it('marcar como paga e excluir', () => {
    const http = setup('a');
    const f = TestBed.createComponent(FineDetail);
    f.detectChanges();
    answerFine(http, f);
    const page = f.componentInstance as unknown as { openPay(): void; payDate: { set(v: string): void }; askDelete(): void; confirmDelete(): void };
    page.openPay();
    page.payDate.set('2026-12-10');
    f.detectChanges();
    click(f, '[data-action="confirm-pay"]');
    page.askDelete();
    page.confirmDelete();
    const sent = writes(http);
    expect(sent.map((w) => `${w.method} ${w.url}`)).toEqual(['POST /fines/a/pay', 'DELETE /fines/a']);
    expect(sent[0].body).toEqual({ paidDate: '2026-12-10' });
  });

  it('quem paga: a locadora, e a cobrança do motorista', () => {
    const http = setup();
    const f = TestBed.createComponent(FineResponsibilitySheet);
    f.componentRef.setInput('fine', FINE);
    f.componentRef.setInput('driverName', 'Anderson Exemplo');
    f.detectChanges();
    pick(f, 'data-option', 'COMPANY');
    click(f, '[data-action="confirm-pick"]');
    http.expectOne((r) => r.method === 'PUT').flush({ message: 'x' }, { status: 500, statusText: 'x' });
    f.detectChanges();
    pick(f, 'data-option', 'DRIVER');
    (f.componentInstance as unknown as FormPage).form.patchValue({ amountReais: '100,00' });
    f.detectChanges();
    const due = (f.componentInstance as unknown as FormPage).form.getRawValue()['dueDate'];
    click(f, '[data-action="confirm-charge"]');
    expect(writes(http)).toEqual([
      { method: 'PUT', url: '/fines/a/responsibility', body: { paidBy: 'DRIVER', charge: { amountCents: 10000, dueDate: due } } },
    ]);
  });

  it('só registrar o motorista, sem cobrança', () => {
    const http = setup();
    const f = TestBed.createComponent(FineResponsibilitySheet);
    f.componentRef.setInput('fine', FINE);
    f.detectChanges();
    pick(f, 'data-option', 'DRIVER');
    click(f, '[data-action="skip-charge"]');
    expect(writes(http)).toEqual([{ method: 'PUT', url: '/fines/a/responsibility', body: { paidBy: 'DRIVER' } }]);
  });

  it('registrar recurso e a resposta do órgão', () => {
    const http = setup();
    const f = TestBed.createComponent(FineAppealSheet);
    f.componentRef.setInput('fine', FINE);
    f.detectChanges();
    (f.componentInstance as unknown as FormPage).form.patchValue({ instance: 'JARI', filedDate: '2026-11-20', deadline: '2026-12-30', protocolNumber: ' 123 ' });
    f.detectChanges();
    click(f, '[data-action="confirm-appeal"]');
    const g = TestBed.createComponent(FineAppealResultSheet);
    g.componentRef.setInput('fine', FINE);
    g.componentRef.setInput('appeal', APPEAL);
    g.detectChanges();
    pick(g, 'data-result', 'REJECTED');
    click(g, '[data-action="confirm-result"]');
    const sent = writes(http);
    expect(sent[0]).toEqual({
      method: 'POST', url: '/fines/a/appeals',
      body: { instance: 'JARI', agency: null, protocolNumber: '123', filedDate: '2026-11-20', deadline: '2026-12-30' },
    });
    expect(sent[1].body).toEqual({ result: 'REJECTED', resultDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
  });
});
