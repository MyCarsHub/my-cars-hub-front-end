import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { OwnerAddress, OwnerRequest } from '../../types/owner.types';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { OwnerForm } from './owner-form';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/** O cadastro não pede endereço nem administradora; o que já está gravado sobrevive à edição. */
describe.each(LOOKS)('OwnerForm — sem endereço nem administradora ($look)', ({ next }) => {
  const STORED: OwnerAddress = {
    cep: '01310-100', street: 'Avenida Paulista', number: '1000', complement: null,
    district: 'Bela Vista', city: 'São Paulo', uf: 'SP',
  };

  function setup(id: string | null) {
    TestBed.resetTestingModule();
    const create = vi.fn().mockReturnValue(of({ id: 'o1' }));
    const update = vi.fn().mockReturnValue(of({ id: 'o1' }));
    const owner = {
      id: 'o1', fullName: 'Antônio Ribeiro', phone: '11984123377', email: null, pixKeyMasked: '*******0001',
      cpfMasked: '***.***.**X-56', cnpjMasked: null, feeType: 'PERCENT', feeValue: 1500,
      payoutFrequency: 'MONTHLY', administratorName: 'Lima Frotas', consentAt: '2026-03-02T10:00:00', address: STORED,
    };
    TestBed.configureTestingModule({
      imports: [OwnerForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } },
        },
        {
          provide: OwnersService,
          useValue: { create, update, get: vi.fn().mockReturnValue(of({ owner, vehicles: [] })) },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerForm);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, create, update };
  }

  it.each([
    ['cadastro', null],
    ['edição', 'o1'],
  ])('%s: nem os campos nem os títulos aparecem, e o aceite continua', (_, id) => {
    const { el } = setup(id);
    expect(el.querySelector('app-address-fields')).toBeNull();
    expect(el.querySelector('[data-owner-administrator]')).toBeNull();
    for (const gone of ['Endereço', 'Administradora', 'Relatório e contrato']) {
      expect(el.textContent).not.toContain(gone);
    }
    expect(el.querySelector('[data-owner-consent]')).not.toBeNull();
  });

  it('edição de quem tem os dois gravados: o envio mantém os dois', () => {
    const { el, update } = setup('o1');
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    expect(update).toHaveBeenCalledTimes(1);
    const sent = update.mock.calls[0][1] as OwnerRequest;
    // Contrato do backend: endereço `null` mantém; administradora `null` APAGA, então volta a gravada.
    expect(sent.address).toBeNull();
    expect(sent.administratorName).toBe('Lima Frotas');
  });
});
