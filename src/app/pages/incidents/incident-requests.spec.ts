import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, Router, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import type { VehicleIncident } from '../../types/vehicle-incident.types';
import { IncidentDetail } from './incident-detail';
import { IncidentForm } from './incident-form';
import { IncidentStatusCard } from './incident-status-card';

const INCIDENT: VehicleIncident = {
  id: 'a', createdDate: '2026-12-07T13:00:00', modifyDate: null, companyId: 'co', vehicleId: 'v1', rentalId: null,
  driverId: 'd1', insuranceId: null, incidentType: 'COLLISION', incidentTypeLabel: 'Colisão',
  occurredAt: '2026-12-07T12:00:41', location: 'Rua Exemplo, 200', description: 'Batida leve', atFaultParty: 'THIRD_PARTY',
  estimatedCostCents: 380000, actualCostCents: null, deductibleCents: 350000, indemnifiedAmountCents: null, netCostCents: 350000,
  insuranceClaimNumber: 'SIN-0001', insuranceStatus: 'APPROVED', insuranceStatusLabel: 'Aprovado', resolutionStatus: 'IN_REPAIR',
  resolutionStatusLabel: 'Em reparo', resolvedAt: null, thirdPartyName: 'Terceiro Exemplo', thirdPartyDocument: null,
  thirdPartyPhone: null, thirdPartyPlate: 'TST9Z99', notes: 'Nota', vehicleTakenOutOfService: null, paidBy: 'COMPANY',
};

interface FormPage {
  form: { patchValue(v: Record<string, unknown>): void; getRawValue(): Record<string, unknown> };
}
interface DetailPage {
  askDelete(): void;
  confirmDelete(): void;
}
interface Card {
  resolutionOptions(): { target: string }[];
  insuranceOptions(): { target: string }[];
  openTransition(option: unknown): void;
  confirm(): void;
}

/** O que as telas de sinistro mandam ao servidor é igual nos dois visuais, e um toque a mais não repete. */
describe.each(LOOKS)('Sinistro, o que vai ao servidor ($look)', ({ next }) => {
  const params = new BehaviorSubject(convertToParamMap({}));

  function setup(id: string | null = null): HttpTestingController {
    params.next(convertToParamMap(id ? { id } : {}));
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next), provideRouter([]), provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { get snapshot() { return { paramMap: params.value, queryParamMap: convertToParamMap({}) }; }, paramMap: params },
        },
      ],
    });
    return TestBed.inject(HttpTestingController);
  }
  const dom = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const text = (f: ComponentFixture<unknown>) => dom(f).textContent ?? '';
  const wire = (t: { request: { method: string; url: string; body: unknown } }) => ({
    method: t.request.method, url: t.request.url.replace(/^.*\/v1/, ''), body: t.request.body,
  });
  const writes = (http: HttpTestingController) => http.match((r) => r.method !== 'GET');
  function save(f: ComponentFixture<unknown>): void {
    dom(f).querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    f.detectChanges();
  }
  function answer(http: HttpTestingController, f: ComponentFixture<unknown>, id = 'a', body: Partial<VehicleIncident> = {}): void {
    http.expectOne((r) => r.method === 'GET' && r.url.endsWith(`/vehicle-incidents/${id}`)).flush({ ...INCIDENT, id, ...body });
    f.detectChanges();
  }
  function type(selector: string, value: string): void {
    const el = document.querySelector<HTMLInputElement>(selector)!;
    expect(el, selector).not.toBeNull();
    el.value = value;
    el.dispatchEvent(new Event('input'));
  }

  it('registrar, duas vezes o botão, um pedido só', () => {
    const http = setup();
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    (f.componentInstance as unknown as FormPage).form.patchValue({
      vehicleId: 'v1', occurredAt: '2026-12-07T12:00', description: ' Batida ', thirdPartyPlate: 'tst9z99', takeVehicleOutOfService: true,
    });
    f.detectChanges();
    save(f);
    save(f);
    expect(writes(http).map(wire)).toEqual([{
      method: 'POST', url: '/vehicle-incidents',
      body: {
        driverId: null, incidentType: 'COLLISION', occurredAt: '2026-12-07T12:00:00', location: null, description: 'Batida',
        atFaultParty: 'UNKNOWN', estimatedCostCents: null, deductibleCents: null, thirdPartyName: null, thirdPartyDocument: null,
        thirdPartyPhone: null, thirdPartyPlate: 'TST9Z99', notes: null, paidBy: 'COMPANY', vehicleId: 'v1', takeVehicleOutOfService: true,
      },
    }]);
  });

  it('editar, e o que foi digitado fica quando o servidor recusa', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ notes: 'Outra', occurredAt: '2026-12-07T12:05' });
    f.detectChanges();
    save(f);
    const put = http.expectOne((r) => r.method === 'PUT');
    expect(wire(put)).toEqual({
      method: 'PUT', url: '/vehicle-incidents/a',
      body: {
        driverId: 'd1', incidentType: 'COLLISION', occurredAt: '2026-12-07T12:05:00', location: 'Rua Exemplo, 200',
        description: 'Batida leve', atFaultParty: 'THIRD_PARTY', estimatedCostCents: 380000, deductibleCents: 350000,
        thirdPartyName: 'Terceiro Exemplo', thirdPartyDocument: null, thirdPartyPhone: null, thirdPartyPlate: 'TST9Z99',
        notes: 'Outra', paidBy: 'COMPANY',
      },
    });
    const typed = page.form.getRawValue();
    put.flush({ message: 'Falhou' }, { status: 500, statusText: 'x' });
    f.detectChanges();
    expect(page.form.getRawValue()).toEqual(typed);
    expect(dom(f).querySelector('app-alert-banner')).not.toBeNull();
  });

  it('encerrar pede o custo real, e o seguro indenizado pede o valor', () => {
    const http = setup();
    const f = TestBed.createComponent(IncidentStatusCard);
    f.componentRef.setInput('incident', INCIDENT);
    f.detectChanges();
    const card = f.componentInstance as unknown as Card;
    card.openTransition(card.resolutionOptions().find((o) => o.target === 'RESOLVED'));
    f.detectChanges();
    card.confirm();
    expect(writes(http)).toHaveLength(0);
    type('#incident-actual-cost', next ? '4.100,50' : '4100.5');
    type('#incident-notes', ' Pronto ');
    f.detectChanges();
    card.confirm();
    card.confirm();
    const [close, ...again] = writes(http);
    expect(again).toHaveLength(0);
    expect(wire(close)).toEqual({
      method: 'PATCH', url: '/vehicle-incidents/a/resolution-status',
      body: { status: 'RESOLVED', actualCostCents: 410050, notes: 'Pronto' },
    });
    close.flush(INCIDENT);
    f.detectChanges();
    card.openTransition(card.insuranceOptions().find((o) => o.target === 'PAID'));
    f.detectChanges();
    type('#incident-indemnified', next ? '3.000,00' : '3000');
    f.detectChanges();
    card.confirm();
    expect(writes(http).map(wire)).toEqual([{
      method: 'PATCH', url: '/vehicle-incidents/a/insurance-status',
      body: { status: 'PAID', insuranceClaimNumber: 'SIN-0001', indemnifiedAmountCents: 300000, deductibleCents: 350000 },
    }]);
  });

  it('quem sai da tela com o registro no caminho não é levado de volta', () => {
    const http = setup();
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    (f.componentInstance as unknown as FormPage).form.patchValue({ vehicleId: 'v1', occurredAt: '2026-12-07T12:00', description: 'Batida' });
    f.detectChanges();
    save(f);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const post = http.expectOne((r) => r.method === 'POST');
    f.destroy();
    expect(post.cancelled).toBe(false);
    post.flush(INCIDENT);
    expect(go).not.toHaveBeenCalled();
  });

  it('dois toques em Excluir fazem um pedido só', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentDetail);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as DetailPage;
    page.askDelete();
    page.confirmDelete();
    page.confirmDelete();
    expect(writes(http).map(wire)).toEqual([{ method: 'DELETE', url: '/vehicle-incidents/a', body: null }]);
  });

  it('o endereço muda de sinistro: abre o outro, sem o motorista do primeiro', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentDetail);
    f.detectChanges();
    answer(http, f);
    const driver = http.expectOne((r) => r.url.endsWith('/drivers/d1'));
    params.next(convertToParamMap({ id: 'b' }));
    f.detectChanges();
    answer(http, f, 'b', { driverId: null, location: 'Avenida Modelo, 10' });
    if (!driver.cancelled) driver.flush({ id: 'd1', name: 'Anderson Exemplo' });
    f.detectChanges();
    expect(text(f)).toContain('Avenida Modelo, 10');
    expect(text(f)).not.toContain('Anderson Exemplo');
  });
});
