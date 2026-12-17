import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { invItem, invOf, words } from '../../../../components/inventory/inventory.testing';
import { NotificationService } from '../../../../services/notification.service';
import { environment } from '../../../../../environments/environment';
import { VehicleInventorySection } from './vehicle-inventory-section';

const API = environment.apiUrl;
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('VehicleInventorySection', () => {
  let http: HttpTestingController;
  const success = vi.fn();

  beforeEach(() => {
    success.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: NotificationService, useValue: { success, error: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function mount(locked = false) {
    const fixture = TestBed.createComponent(VehicleInventorySection);
    fixture.componentRef.setInput('vehicleId', 'v1');
    fixture.componentRef.setInput('locked', locked);
    fixture.detectChanges();
    http.expectOne(`${API}/vehicles/v1/inventory`).flush(
      invOf([
        invItem(),
        invItem({ itemId: 'i2', name: 'Macaco', status: 'MISSING', quantity: 0 }),
        invItem({ itemId: 'i3', name: 'Tag de pedágio', status: null, quantity: null }),
        invItem({ itemId: 'i4', name: 'Desligado', itemActive: false, status: null, quantity: null }),
      ]),
    );
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('mostra cada item com o chip do estado e o resumo; desligado sem estado fica de fora', () => {
    const { host } = mount();
    const rows = Array.from(host.querySelectorAll('[data-inventory-item]')).map(words);
    expect(rows).toEqual(['Estepe 1× Presente', 'Macaco Faltando', 'Tag de pedágio Não conferido']);
    expect(host.querySelector('[data-inventory-summary]')!.textContent).toContain('2 de 3 conferidos · 1 faltando');
  });

  it('Conferir itens → muda um item → salva MANUAL só com o que mudou', async () => {
    const { fixture, host } = mount();
    (host.querySelector('[data-inventory-edit]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await flush();
    const row = host.querySelector('[data-item="i3"]') as HTMLElement;
    Array.from(row.querySelectorAll<HTMLButtonElement>('[role=radio]')).find((b) => b.textContent?.trim() === 'Presente')!.click();
    fixture.detectChanges();
    (host.querySelector('[data-inventory-save]') as HTMLButtonElement).click();
    const req = http.expectOne(`${API}/vehicles/v1/inventory`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      source: 'MANUAL',
      rentalId: null,
      inspectionId: null,
      items: [{ itemId: 'i3', status: 'PRESENT', quantity: 1, note: null }],
    });
    req.flush(invOf([invItem(), invItem({ itemId: 'i3', name: 'Tag de pedágio' })]));
    fixture.detectChanges();
    expect(success).toHaveBeenCalledWith('Inventário atualizado.');
  });

  it('carro vendido: só leitura (sem Conferir itens), mas com o histórico', () => {
    const { host } = mount(true);
    expect(host.querySelector('[data-inventory-edit]')).toBeNull();
    expect(host.querySelector('[data-inventory-history]')).not.toBeNull();
  });

  it('histórico paginado: 20 por vez e «Ver mais» pede a página seguinte', async () => {
    const { fixture, host } = mount();
    (host.querySelector('[data-inventory-history]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const event = (id: string) => ({
      id, itemId: 'i1', itemName: 'Estepe', source: 'CHECKOUT', oldStatus: 'PRESENT', newStatus: 'MISSING',
      oldQuantity: 1, newQuantity: 0, oldNote: null, newNote: null, rentalId: 'r', inspectionId: null,
      actorUserId: 'u', actorName: 'Ana', createdAt: '2026-12-17T16:40:00Z',
    });
    http.expectOne(`${API}/vehicles/v1/inventory/history?page=0&size=20`).flush({ content: [event('e1')], page: 0, size: 20, total: 2 });
    fixture.detectChanges();
    await flush();
    const rows = () => host.querySelectorAll('[data-history-row]');
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('presente (1) → faltando');
    expect(rows()[0].textContent).toContain('17/12/2026 · 13:40 · Devolução · Ana');
    (host.querySelector('[data-history-more]') as HTMLButtonElement).click();
    http.expectOne(`${API}/vehicles/v1/inventory/history?page=1&size=20`).flush({ content: [event('e2')], page: 1, size: 20, total: 2 });
    fixture.detectChanges();
    expect(rows().length).toBe(2);
    expect(host.querySelector('[data-history-more]')).toBeNull();
  });
});
