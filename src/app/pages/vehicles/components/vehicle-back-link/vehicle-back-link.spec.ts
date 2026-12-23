import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiErrorService } from '../../../../services/api-error.service';
import { VehiclesService } from '../../../../services/vehicles.service';
import type { Vehicle } from '../../../../types/vehicle.types';
import { VehicleBackLink } from './vehicle-back-link';
import { provideUiNextOn } from '../../../../services/ui-next.testing';

/** FEAT-0700, parte 4: a volta das sub-páginas leva o nome do carro, não "Voltar à gerência". */
describe.each([
  { look: 'visual de hoje', on: false },
  { look: 'visual novo', on: true },
])('VehicleBackLink ($look)', ({ on }) => {
  function render(getOne: () => ReturnType<VehiclesService['getOne']>) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [VehicleBackLink],
      providers: [
        ...(on ? [provideUiNextOn()] : []),
        provideRouter([]),
        { provide: VehiclesService, useValue: { getOne: vi.fn(getOne) } },
        { provide: ApiErrorService, useValue: { claim: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(VehicleBackLink);
    fixture.componentRef.setInput('vehicleId', 'veh-1');
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    return { link };
  }

  it('o carro e a placa, levando à página dele', () => {
    const { link } = render(() =>
      of({ brand: 'Fiat', model: 'Argo', plate: 'ABC1D23' } as Vehicle),
    );
    expect(link.textContent).toContain('Fiat Argo · ABC-1D23');
    expect(link.getAttribute('href')).toBe('/veiculos/veh-1');
  });

  it('sem o carro, "Veículo" e o mesmo destino', () => {
    const { link } = render(() => throwError(() => new HttpErrorResponse({ status: 500 })));
    expect(link.textContent).toContain('Veículo');
    expect(link.getAttribute('href')).toBe('/veiculos/veh-1');
  });
});
