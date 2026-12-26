import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiErrorService } from '../../../../services/api-error.service';
import { VehiclesService } from '../../../../services/vehicles.service';
import type { GerenciaSummary } from '../../../../types/gerencia-summary.types';
import type { Vehicle, VehicleDocument } from '../../../../types/vehicle.types';
import { VehicleSections } from './vehicle-sections';
import { provideUiNextOn } from '../../../../services/ui-next.testing';
import { everyTestAsOwner } from '../../../../services/staff-access.testing';

everyTestAsOwner();

/** "Comece por aqui" só pede o CRLV quando a lista de anexos diz que ele falta. */
describe.each([
  { look: 'visual de hoje', on: false },
  { look: 'visual novo', on: true },
])('VehicleSections: o CRLV do carro novo ($look)', ({ on }) => {
  const vehicle = {
    id: 'veh-1',
    plate: 'RTA4B21',
    brand: 'Fiat',
    model: 'Argo',
    sale: null,
  } as unknown as Vehicle;
  const fresh = {
    fines: { openCount: 0, openAmountCents: 0 },
    maintenances: { openCount: 0, nextServiceDate: null },
    dates: { nextMaintenanceDate: null },
    finance: {
      totalRentalRevenueCents: 0,
      totalRentalReceivedCents: 0,
      purchasePriceMissing: false,
      financed: false,
    },
  } as unknown as GerenciaSummary;

  function render(docs: Partial<VehicleDocument>[], summary: GerenciaSummary = fresh) {
    const listDocuments = vi.fn(() => of(docs as VehicleDocument[]));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [VehicleSections],
      providers: [
        ...(on ? [provideUiNextOn()] : []),
        provideRouter([]),
        { provide: VehiclesService, useValue: { listDocuments } },
        { provide: ApiErrorService, useValue: { claim: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(VehicleSections);
    fixture.componentRef.setInput('vehicle', vehicle);
    fixture.componentRef.setInput('summary', summary);
    fixture.detectChanges();
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, listDocuments };
  }

  it('sem CRLV anexado: "Envie o CRLV" abre os documentos', () => {
    const { el } = render([{ kind: 'PHOTO' }]);
    const start = el.querySelector('[data-section="Comece por aqui"]');
    expect(start?.textContent).toContain('Envie o CRLV');
    expect(start?.querySelector('a[data-row="documents"]')?.getAttribute('href')).toBe(
      '/veiculos/veh-1/documentos',
    );
  });

  it('com o CRLV anexado: a linha não pede o que já existe', () => {
    const { el } = render([{ kind: 'CRLV' }]);
    expect(el.textContent).not.toContain('Envie o CRLV');
    expect(el.querySelector('[data-section="Comece por aqui"]')).not.toBeNull();
  });

  it('carro que já alugou não lê os anexos', () => {
    const rented = {
      ...fresh,
      finance: { ...fresh.finance, totalRentalRevenueCents: 100, totalRentalReceivedCents: 100 },
    } as GerenciaSummary;
    const { el, listDocuments } = render([], rented);
    expect(listDocuments).not.toHaveBeenCalled();
    expect(el.querySelector('[data-section="Comece por aqui"]')).toBeNull();
  });
});
