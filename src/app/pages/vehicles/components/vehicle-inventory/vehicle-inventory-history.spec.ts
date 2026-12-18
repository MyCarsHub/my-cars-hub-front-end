import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { beforeEach, describe, expect, it } from 'vitest';

import { words } from '../../../../components/inventory/inventory.testing';
import { InventoryEvent } from '../../../../types/inventory.types';
import { PagedResponse } from '../../../../types/paged.types';
import { environment } from '../../../../../environments/environment';
import { INVENTORY_HISTORY_PAGE, VehicleInventoryHistory } from './vehicle-inventory-history';

const API = environment.apiUrl;
const HISTORY = `${API}/vehicles/v1/inventory/history`;

function event(over: Partial<InventoryEvent> = {}): InventoryEvent {
  return {
    id: 'e1', itemId: 'i1', itemName: 'Estepe', source: 'CHECKOUT', rentalId: 'r1', inspectionId: null,
    oldStatus: 'PRESENT', oldQuantity: 1, oldNote: null, newStatus: 'MISSING', newQuantity: 0, newNote: null,
    actorUserId: 'u1', actorName: 'Ana', createdAt: '2026-12-17T16:40:00Z',
    ...over,
  };
}

function page(content: InventoryEvent[], p: number, total: number): PagedResponse<InventoryEvent> {
  return { content, page: p, size: INVENTORY_HISTORY_PAGE, total };
}

describe('VehicleInventoryHistory', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function mount() {
    const fixture = TestBed.createComponent(VehicleInventoryHistory);
    fixture.componentRef.setInput('vehicleId', 'v1');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: () => el };
  }

  it('lê a primeira página e mostra antes → depois em chips, por dia, de onde e quem', () => {
    const { fixture, host } = mount();
    http
      .expectOne(`${HISTORY}?page=0&size=${INVENTORY_HISTORY_PAGE}`)
      .flush(page([event(), event({ id: 'e2', source: 'MANUAL', oldStatus: null, oldQuantity: null, newStatus: 'PRESENT', newQuantity: 1, newNote: 'no porta-malas', actorName: null })], 0, 2));
    fixture.detectChanges();
    const rows = Array.from(host().querySelectorAll('[data-history-row]')).map(words);
    expect(rows).toEqual([
      'Estepe presente (1) → faltando Presente 1× Faltando 13:40 · Devolução · Ana',
      'Estepe não conferido → presente (1) Não conferido Presente 1× «no porta-malas» 13:40 · Edição manual',
    ]);
    // Agrupado por dia, no fuso da operação.
    expect(host().querySelector('section h3')!.textContent).toContain('17 de dez');
    expect(host().querySelector('[data-history-more]')).toBeNull();
  });

  it('«Ver mais» busca a próxima página e some quando chega ao total', () => {
    const { fixture, host } = mount();
    http.expectOne(`${HISTORY}?page=0&size=${INVENTORY_HISTORY_PAGE}`).flush(page([event()], 0, 2));
    fixture.detectChanges();
    (host().querySelector('[data-history-more]') as HTMLButtonElement).click();
    http.expectOne(`${HISTORY}?page=1&size=${INVENTORY_HISTORY_PAGE}`).flush(page([event({ id: 'e2' })], 1, 2));
    fixture.detectChanges();
    expect(host().querySelectorAll('[data-history-row]').length).toBe(2);
    expect(host().querySelector('[data-history-more]')).toBeNull();
    http.verify();
  });

  it('vazio e erro têm texto próprio', () => {
    const empty = mount();
    http.expectOne(`${HISTORY}?page=0&size=${INVENTORY_HISTORY_PAGE}`).flush(page([], 0, 0));
    empty.fixture.detectChanges();
    expect(empty.host().querySelector('[data-history-empty]')).not.toBeNull();
    empty.fixture.destroy();

    const broken = mount();
    http
      .expectOne(`${HISTORY}?page=0&size=${INVENTORY_HISTORY_PAGE}`)
      .flush({ message: 'Falhou.' }, { status: 500, statusText: 'Server Error' });
    broken.fixture.detectChanges();
    expect(broken.host().textContent).toContain('Falhou.');
    (broken.host().querySelector('[data-history-retry]') as HTMLButtonElement).click();
    http.expectOne(`${HISTORY}?page=0&size=${INVENTORY_HISTORY_PAGE}`).flush(page([event()], 0, 1));
    broken.fixture.detectChanges();
    expect(broken.host().querySelectorAll('[data-history-row]').length).toBe(1);
    expect(broken.host().querySelector('[data-history-retry]')).toBeNull();
  });
});
