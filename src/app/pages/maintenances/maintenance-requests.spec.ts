import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import type { Maintenance } from '../../types/maintenance.types';
import { MaintenanceDetail } from './maintenance-detail';
import { MaintenanceForm } from './maintenance-form';

const ITEM: Maintenance = {
  id: 'a', createdDate: '2026-12-01T09:00:00', modifyDate: null, companyId: 'co', vehicleId: 'v1', type: 'OIL',
  description: 'Troca de óleo', serviceDate: '2026-11-21', hodometerReading: 48000, costCents: 28000,
  items: [{ id: 'p', position: 1, name: 'Óleo 5W30', quantity: 3.5, unitPriceCents: 4000, totalCents: 14000 }],
  labourCostCents: 14000, discountCents: 0, surchargeCents: 0, surchargeNote: null, provider: 'Oficina Exemplo',
  invoiceNumber: 'NF-0001', nextServiceDate: '2027-02-19', nextServiceHodometer: 58000, status: 'SCHEDULED',
  notes: 'Nota', paidBy: 'COMPANY',
};

interface FormPage {
  form: { patchValue(v: Record<string, unknown>): void; getRawValue(): Record<string, unknown> };
  items: { at(i: number): { patchValue(v: Record<string, unknown>): void } };
  addItem(): void;
  onDocFilePicked(picked: { kind: string; file: File }): void;
}
interface DetailPage {
  askDelete(): void;
  confirmDelete(): void;
  askConclude(): void;
  confirmConclude(km: number): void;
  confirmCancel(): void;
}

/** O que as telas de manutenção mandam ao servidor é igual nos dois visuais, e um toque a mais não repete. */
describe.each(LOOKS)('Manutenção, o que vai ao servidor ($look)', ({ next }) => {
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
  function save(f: ComponentFixture<unknown>): void {
    dom(f).querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    f.detectChanges();
  }
  function writes(http: HttpTestingController) {
    return http.match((r) => r.method !== 'GET');
  }
  function answer(http: HttpTestingController, f: ComponentFixture<unknown>, id = 'a', body: Partial<Maintenance> = {}): void {
    http.expectOne((r) => r.method === 'GET' && r.url.endsWith(`/maintenances/${id}`)).flush({ ...ITEM, id, ...body });
    f.detectChanges();
  }
  const wire = (t: { request: { method: string; url: string; body: unknown } }) => ({
    method: t.request.method, url: t.request.url.replace(/^.*\/v1/, ''), body: t.request.body,
  });

  it('cadastrar com peças, duas vezes o botão, um pedido só', () => {
    const http = setup();
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    const page = f.componentInstance as unknown as FormPage;
    page.addItem();
    page.items.at(0).patchValue({ name: ' Óleo ', quantity: '3,5', unitPriceReais: '1.500,50' });
    page.form.patchValue({ vehicleId: 'v1', serviceDate: '2026-12-10', description: ' Revisão ', labourReais: '90,00', status: 'DONE', hodometerReading: '150.000' });
    f.detectChanges();
    save(f);
    save(f);
    expect(writes(http).map(wire)).toEqual([{
      method: 'POST', url: '/maintenances',
      body: {
        vehicleId: 'v1', type: 'PREVENTIVE', description: 'Revisão', serviceDate: '2026-12-10', hodometerReading: 150000,
        items: [{ name: 'Óleo', quantity: 3.5, unitPriceCents: 150050 }], labourCostCents: 9000, discountCents: 0,
        surchargeCents: 0, surchargeNote: null, provider: null, invoiceNumber: null, nextServiceDate: null,
        nextServiceHodometer: null, status: 'DONE', notes: null, paidBy: 'COMPANY',
      },
    }]);
  });

  it('a nota escolhida no cadastro sobe depois de salvar', () => {
    const http = setup();
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ vehicleId: 'v1', serviceDate: '2026-12-10', description: 'Revisão' });
    page.onDocFilePicked({ kind: 'NOTA_FISCAL', file: new File(['x'], 'nota.pdf', { type: 'application/pdf' }) });
    f.detectChanges();
    save(f);
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
    const [upload] = writes(http);
    expect(upload.request.url).toMatch(/\/maintenances\/novo\/documents$/);
    expect((upload.request.body as FormData).get('kind')).toBe('NOTA_FISCAL');
  });

  it('quem sai da tela com o cadastro no caminho não é levado de volta, e a nota ainda sobe', () => {
    const http = setup();
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ vehicleId: 'v1', serviceDate: '2026-12-10', description: 'Revisão' });
    page.onDocFilePicked({ kind: 'NOTA_FISCAL', file: new File(['x'], 'nota.pdf', { type: 'application/pdf' }) });
    f.detectChanges();
    save(f);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    f.destroy();
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
    writes(http).forEach((upload) => upload.flush({}));
    expect(go).not.toHaveBeenCalled();
  });

  it('editar, e o que foi digitado fica quando o servidor recusa', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ notes: 'Outra', paidBy: 'DRIVER' });
    f.detectChanges();
    save(f);
    const put = http.expectOne((r) => r.method === 'PUT');
    expect(wire(put)).toEqual({
      method: 'PUT', url: '/maintenances/a',
      body: {
        type: 'OIL', description: 'Troca de óleo', serviceDate: '2026-11-21', hodometerReading: 48000,
        items: [{ name: 'Óleo 5W30', quantity: 3.5, unitPriceCents: 4000 }], labourCostCents: 14000, discountCents: 0,
        surchargeCents: 0, surchargeNote: null, provider: 'Oficina Exemplo', invoiceNumber: 'NF-0001',
        nextServiceDate: '2027-02-19', nextServiceHodometer: 58000, status: 'SCHEDULED', notes: 'Outra', paidBy: 'DRIVER',
      },
    });
    const typed = page.form.getRawValue();
    put.flush({ message: 'Falhou' }, { status: 500, statusText: 'x' });
    f.detectChanges();
    expect(page.form.getRawValue()).toEqual(typed);
    expect(dom(f).querySelector('app-alert-banner')).not.toBeNull();
  });

  it('concluir, cancelar e excluir', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as DetailPage;
    page.confirmConclude(49000);
    http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/a/conclude')).flush(ITEM);
    page.confirmCancel();
    http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/a/cancel')).flush(ITEM);
    page.confirmDelete();
    expect(writes(http).map(wire)).toEqual([{ method: 'DELETE', url: '/maintenances/a', body: null }]);
  });

  it('dois toques em Excluir fazem um pedido só', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as DetailPage;
    page.askDelete();
    page.confirmDelete();
    page.confirmDelete();
    expect(writes(http)).toHaveLength(1);
  });

  it('o endereço muda de manutenção: abre a outra, e nada da primeira aparece nem age nela', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as DetailPage;
    page.confirmConclude(49000);
    const late = http.expectOne((r) => r.url.endsWith('/a/conclude'));
    params.next(convertToParamMap({ id: 'b' }));
    f.detectChanges();
    answer(http, f, 'b', { description: 'Pastilhas de freio' });
    late.flush({ ...ITEM, description: 'Troca de óleo' });
    f.detectChanges();
    expect(text(f)).toContain('Pastilhas de freio');
    expect(text(f)).not.toContain('Troca de óleo');
  });
});
