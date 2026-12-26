import { type Type } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { DriverForm } from '../../pages/drivers/driver-form';
import { MaintenanceForm } from '../../pages/maintenances/maintenance-form';
import { NotificationService } from '../../services/notification.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const MAINTENANCE = {
  id: 'a', vehicleId: 'v1', type: 'OIL', description: 'Troca de óleo', serviceDate: '2026-11-21', items: [],
  labourCostCents: 14000, discountCents: 0, surchargeCents: 0, status: 'SCHEDULED', paidBy: 'COMPANY',
};
const DRIVER = {
  id: 'a', name: 'João Exemplo', status: 'AVAILABLE', document: { type: 'CPF', value: '52998224725' },
  contact: { email: 'joao@exemplo.com', phone: '11900000008' }, thirdPartyContacts: [],
};
const CASES: readonly { name: string; form: Type<unknown>; read: RegExp; body: object }[] = [
  { name: 'manutenção', form: MaintenanceForm, read: /\/maintenances\/a$/, body: MAINTENANCE },
  { name: 'motorista', form: DriverForm, read: /\/drivers\/a$/, body: DRIVER },
];

/** Salvar sai da tela e a saída interrompe o arquivo: enquanto ele sobe, a edição espera. */
describe.each(CASES)('Edição com um arquivo subindo: $name', ({ form, read, body }) => {
  it('salvar espera o arquivo, diz por quê, e depois salva', () => {
    const map = convertToParamMap({ id: 'a' });
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(), provideRouter([]), provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: map, queryParamMap: convertToParamMap({}) }, paramMap: of(map) } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const info = vi.spyOn(TestBed.inject(NotificationService), 'info');
    const f = TestBed.createComponent(form);
    const dom = f.nativeElement as HTMLElement;
    f.detectChanges();
    http.expectOne((r) => read.test(r.url)).flush(body);
    f.detectChanges();
    http.match((r) => r.url.endsWith('/a/documents')).forEach((r) => r.flush([]));
    f.detectChanges();

    const picker = dom.querySelector<HTMLInputElement>('app-documents-card input[type=file]')!;
    dom.querySelector<HTMLButtonElement>('app-documents-card button')!.click();
    Object.defineProperty(picker, 'files', { value: [new File(['x'], 'nota.pdf', { type: 'application/pdf' })] });
    picker.dispatchEvent(new Event('change'));
    f.detectChanges();
    const upload = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/a/documents'));

    const save = () => dom.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    save();
    f.detectChanges();
    expect(http.match((r) => r.method === 'PUT')).toHaveLength(0);
    expect(upload.cancelled).toBe(false);
    expect(info).toHaveBeenCalledWith('Um arquivo ainda está subindo. Salve quando ele terminar.');
    expect(dom.querySelector('app-sticky-action-bar')!.textContent).toContain('Enviando o arquivo');

    upload.flush({ id: 'd', kind: 'OTHER', fileName: 'nota.pdf', sizeBytes: 1, contentType: 'application/pdf', createdDate: '2026-12-01T09:00:00' });
    f.detectChanges();
    expect(dom.querySelector('app-sticky-action-bar')!.textContent).not.toContain('Enviando o arquivo');
    save();
    expect(http.match((r) => r.method === 'PUT')).toHaveLength(1);
  });
});
