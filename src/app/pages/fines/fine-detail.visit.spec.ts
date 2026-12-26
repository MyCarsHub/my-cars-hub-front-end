import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, EMPTY, Subject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DriverService } from '../../services/driver.service';
import { FineLookupService } from '../../services/fine-lookup.service';
import { FinesService } from '../../services/fines.service';
import { OwnersService } from '../../services/owners.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { VehiclesService } from '../../services/vehicles.service';
import type { Fine } from '../../types/fine.types';
import { FineDetail } from './fine-detail';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

function fine(over: Partial<Fine> = {}): Fine {
  return {
    id: 'a', createdDate: '2026-12-01T09:00:00', modifyDate: null, companyId: 'co', vehicleId: 'v1', driverId: 'd1',
    infractionCode: null, description: 'Avançar o sinal', infractionDate: '2026-11-11T14:30:00', location: null,
    amountCents: 13016, points: 4, severity: 'MEDIA', dueDate: '2099-12-17', status: 'PENDING', paidDate: null,
    notes: null, paidBy: 'DRIVER', rentalId: 'r1',
    rental: { id: 'r1', driverId: 'd1', status: 'ACTIVE', startDate: '2026-10-10', endDate: '2027-01-16' },
    ...over,
  };
}

interface Page {
  confirmDelete(): void;
  askDelete(): void;
  onFineUpdated(f: Fine): void;
  onNextAction(action: 'charge'): void;
}

describe.each(LOOKS)('FineDetail, respostas e toques fora de hora ($look)', ({ next }) => {
  let finesApi: { getOne: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const names: Record<string, string> = { d1: 'Anderson Exemplo', d2: 'Beatriz Modelo' };

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ id: 'a' }));
    finesApi = { getOne: vi.fn(() => of(fine())), remove: vi.fn(() => new Subject()) };
    TestBed.configureTestingModule({
      imports: [FineDetail],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: { get snapshot() { return { paramMap: params.value, queryParamMap: convertToParamMap({}) }; }, paramMap: params },
        },
        { provide: FinesService, useValue: finesApi },
        { provide: FineLookupService, useValue: { vehicle: () => EMPTY, usage: () => EMPTY } },
        { provide: VehiclesService, useValue: { getOne: () => EMPTY } },
        { provide: OwnersService, useValue: { get: () => EMPTY } },
        { provide: DriverService, useValue: { getOne: vi.fn((id: string) => of({ id, name: names[id] })) } },
      ],
    });
  });

  function open() {
    const fixture = TestBed.createComponent(FineDetail);
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as Page;
    return { fixture, page, text: () => (fixture.nativeElement as HTMLElement).textContent ?? '' };
  }

  it('dois toques em Excluir fazem um pedido só', () => {
    const { page } = open();
    page.askDelete();
    page.confirmDelete();
    page.confirmDelete();
    expect(finesApi.remove).toHaveBeenCalledTimes(1);
  });

  it('a resposta da multa anterior não aparece na que está aberta', () => {
    const slow = new Subject<Fine>();
    finesApi.getOne.mockImplementation((id: string) =>
      id === 'a' ? slow : of(fine({ id: 'b', description: 'Rodízio municipal' })),
    );
    const { fixture, text } = open();
    params.next(convertToParamMap({ id: 'b' }));
    fixture.detectChanges();
    slow.next(fine({ description: 'Avançar o sinal' }));
    fixture.detectChanges();
    expect(finesApi.getOne.mock.lastCall?.[0]).toBe('b');
    expect(text()).toContain('Rodízio municipal');
    expect(text()).not.toContain('Avançar o sinal');
  });

  it('a folha da cobrança diz o motorista do aluguel, que é quem o servidor cobra', () => {
    finesApi.getOne.mockReturnValue(of(fine({
      driverId: 'd1',
      rental: { id: 'r1', driverId: 'd2', status: 'ACTIVE', startDate: '2026-10-10', endDate: '2027-01-16' },
    })));
    const { fixture, page } = open();
    page.onNextAction('charge');
    fixture.detectChanges();
    fixture.detectChanges();
    const dialog = (fixture.nativeElement as HTMLElement).ownerDocument.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Beatriz Modelo');
    expect(dialog?.textContent).not.toContain('Anderson Exemplo');
  });

  it('o motorista que a decisão trouxe aparece com o nome', () => {
    finesApi.getOne.mockReturnValue(of(fine({ driverId: null, rental: null })));
    const { fixture, page, text } = open();
    page.onFineUpdated(fine({ driverId: 'd2', rental: null }));
    fixture.detectChanges();
    expect(text()).toContain('Beatriz Modelo');
  });
});
