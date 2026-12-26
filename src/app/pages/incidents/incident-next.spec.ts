import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { DockStore } from '../../components/core/dock/dock.store';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { VehicleIncident } from '../../types/vehicle-incident.types';
import type { IncidentAttachments } from './form/incident-attachments';
import { IncidentDetail } from './incident-detail';
import { IncidentForm } from './incident-form';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const INCIDENT: VehicleIncident = {
  id: 'a', createdDate: '2026-12-07T13:00:00', modifyDate: null, companyId: 'co', vehicleId: 'v1', rentalId: null,
  driverId: null, insuranceId: null, incidentType: 'COLLISION', incidentTypeLabel: 'Colisão',
  occurredAt: '2026-12-07T12:00:41', location: null, description: 'Batida leve', atFaultParty: 'THIRD_PARTY',
  estimatedCostCents: 380000, actualCostCents: null, deductibleCents: 350000, indemnifiedAmountCents: null, netCostCents: 350000,
  insuranceClaimNumber: 'SIN-0001', insuranceStatus: 'FILED', insuranceStatusLabel: '', resolutionStatus: 'OPEN',
  resolutionStatusLabel: 'Em aberto', resolvedAt: null, thirdPartyName: 'Terceiro Exemplo', thirdPartyDocument: null,
  thirdPartyPhone: null, thirdPartyPlate: null, notes: 'Nota da equipe', vehicleTakenOutOfService: null, paidBy: 'COMPANY',
};

describe('Sinistro no visual novo', () => {
  function setup(id: string | null): HttpTestingController {
    const map = convertToParamMap(id ? { id } : {});
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(), provideRouter([]), provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: map, queryParamMap: convertToParamMap({}) }, paramMap: of(map) } },
      ],
    });
    return TestBed.inject(HttpTestingController);
  }
  const el = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const steps = (f: ComponentFixture<unknown>) => [...el(f).querySelectorAll<HTMLElement>('[data-step]')].map((b) => b.dataset['step']);

  function detail(body: Partial<VehicleIncident> = {}): ComponentFixture<IncidentDetail> {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentDetail);
    f.detectChanges();
    http.expectOne((r) => r.url.endsWith('/vehicle-incidents/a')).flush({ ...INCIDENT, ...body });
    f.detectChanges();
    return f;
  }

  it('todo passo possível tem um botão, e "resolvido" é a ação da página', () => {
    const f = detail();
    expect(steps(f)).toEqual(['IN_REPAIR', 'WRITTEN_OFF', 'APPROVED', 'DENIED']);
    expect(TestBed.inject(DockStore).offer()?.label()).toBe('Marcar resolvido');
    el(f).querySelector<HTMLElement>('[data-resolve]')!.click();
    f.detectChanges();
    expect(document.querySelector('#incident-actual-cost')).not.toBeNull();
    expect(document.querySelector<HTMLButtonElement>('[data-confirm]')!.disabled).toBe(true);
  });

  it('com desfecho não há mais o que marcar no carro, e o seguro continua', () => {
    const f = detail({ resolutionStatus: 'RESOLVED', insuranceStatus: 'APPROVED', resolvedAt: '2026-12-10T09:00:00' });
    expect(steps(f)).toEqual(['PAID']);
    expect(el(f).querySelector('[data-resolve]')).toBeNull();
    expect(TestBed.inject(DockStore).offer()).toBeNull();
    expect(el(f).textContent).toContain('10/12/2026, às 09:00');
  });

  it('as notas internas e o terceiro continuam no detalhe', () => {
    const text = el(detail()).textContent;
    expect(text).toContain('Nota da equipe');
    expect(text).toContain('Terceiro Exemplo');
    expect(text).toContain('07/12/2026, às 12:00');
  });

  it('o cadastro abre em 0%, com a etapa 2 por fazer', () => {
    setup(null);
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    const bar = el(f).querySelector('app-step-progress')!;
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    expect(bar.textContent).toContain('0% concluído');
  });

  it('valor escrito errado avisa e não envia', () => {
    const f = detail();
    el(f).querySelector<HTMLElement>('[data-step=APPROVED]')!.click();
    f.detectChanges();
    const input = document.querySelector<HTMLInputElement>('#incident-deductible')!;
    expect(input.value).toBe('3.500,00');
    input.value = '35x';
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
    expect(document.querySelector<HTMLButtonElement>('[data-confirm]')!.disabled).toBe(true);
    expect(document.body.textContent).toContain('Escreva o valor assim');
  });

  it('o anexo que falha não registra outro sinistro: salvar de novo manda só ele', () => {
    const http = setup(null);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    const page = f.componentInstance as unknown as { form: { patchValue(v: object): void }; files: IncidentAttachments; submit(): void };
    page.form.patchValue({ vehicleId: 'v1', occurredAt: '2026-12-07T12:00', description: 'Batida' });
    page.files.pick('DAMAGE_PHOTO', new File(['a'], 'dano.jpg', { type: 'image/jpeg' }));
    page.files.pick('REPAIR_QUOTE', new File(['b'], 'orcamento.pdf', { type: 'application/pdf' }));
    page.submit();
    http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/vehicle-incidents')).flush(INCIDENT);
    const upload = () => http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/vehicle-incidents/a/documents'));
    upload().flush({});
    upload().flush({ message: 'x' }, { status: 500, statusText: 'x' });
    f.detectChanges();
    expect(go).not.toHaveBeenCalled();
    expect(el(f).textContent).toContain('O sinistro foi registrado.');
    page.submit();
    http.expectOne((r) => r.method === 'PUT').flush(INCIDENT);
    const again = upload();
    expect((again.request.body as FormData).get('kind')).toBe('REPAIR_QUOTE');
    again.flush({});
    expect(go).toHaveBeenCalledWith(['/sinistros', 'a']);
  });

  it('dia e hora em dois campos viram um valor só, e a edição os mostra', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    http.expectOne((r) => r.url.endsWith('/vehicle-incidents/a')).flush(INCIDENT);
    f.detectChanges();
    const hour = el(f).querySelector<HTMLInputElement>('input[type=time]')!;
    expect(hour.value).toBe('12:00');
    hour.value = '18:30';
    hour.dispatchEvent(new Event('input'));
    const form = (f.componentInstance as unknown as { form: { getRawValue(): { occurredAt: string } } }).form;
    expect(form.getRawValue().occurredAt).toBe('2026-12-07T18:30');
    hour.value = '';
    hour.dispatchEvent(new Event('input'));
    expect(form.getRawValue().occurredAt).toBe('');
  });
});
