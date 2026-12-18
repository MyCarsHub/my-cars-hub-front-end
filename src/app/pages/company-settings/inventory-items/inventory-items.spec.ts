import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../../services/notification.service';
import { InventoryItem } from '../../../types/inventory.types';
import { environment } from '../../../../environments/environment';
import { InventoryItems } from './inventory-items';

const API = environment.apiUrl;
const item = (over: Partial<InventoryItem>): InventoryItem => ({
  id: 'a', code: null, name: 'Estepe', defaultQuantity: 1, sortOrder: 10, active: true, ...over,
});

describe('InventoryItems (Configurações → Inventário)', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function mount() {
    const fixture = TestBed.createComponent(InventoryItems);
    fixture.detectChanges();
    http.expectOne(`${API}/inventory-items?includeInactive=true`).flush([
      item({ id: 'b', name: 'Macaco', sortOrder: 20 }),
      item({ id: 'a', name: 'Estepe', sortOrder: 10 }),
      item({ id: 'c', name: 'Chave reserva', defaultQuantity: 2, sortOrder: 30, active: false }),
    ]);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  const names = (host: HTMLElement, sel: string) =>
    Array.from(host.querySelectorAll(`${sel} b`)).map((b) => b.textContent!.trim());

  it('ligados na ordem do catálogo; desligados à parte com o chip', () => {
    const { host } = mount();
    expect(names(host, '[data-item-row]')).toEqual(['Estepe', 'Macaco']);
    expect(names(host, '[data-item-row-off]')).toEqual(['Chave reserva']);
    expect(host.querySelector('[data-item-row-off]')!.textContent).toContain('Desligado');
  });

  it('Novo item: valida e cria com o nome e a quantidade', () => {
    const { fixture, host } = mount();
    (host.querySelector('[data-item-new]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (host.querySelector('[data-item-save]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.textContent).toContain('Dê um nome ao item.');
    const name = host.querySelector('[data-item-name]') as HTMLInputElement;
    name.value = 'Cabo de carregamento';
    name.dispatchEvent(new Event('input'));
    const qty = host.querySelector('[data-item-qty]') as HTMLInputElement;
    qty.value = '2';
    qty.dispatchEvent(new Event('input'));
    (host.querySelector('[data-item-save]') as HTMLButtonElement).click();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${API}/inventory-items`);
    expect(req.request.body).toEqual({ name: 'Cabo de carregamento', defaultQuantity: 2, sortOrder: null });
    req.flush(item({ id: 'd', name: 'Cabo de carregamento', defaultQuantity: 2, sortOrder: 40 }));
    fixture.detectChanges();
    expect(names(host, '[data-item-row]')).toEqual(['Estepe', 'Macaco', 'Cabo de carregamento']);
  });

  it('Desligar chama o DELETE e move o item para Desligados; Religar volta com PUT active', () => {
    const { fixture, host } = mount();
    (host.querySelector('[data-item-row] [aria-haspopup=menu]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (host.querySelector('[data-item-disable]') as HTMLButtonElement).click();
    http.expectOne((r) => r.method === 'DELETE' && r.url === `${API}/inventory-items/a`).flush(null);
    fixture.detectChanges();
    expect(names(host, '[data-item-row-off]')).toEqual(['Estepe', 'Chave reserva']);
    (host.querySelector('[data-item-row-off] [aria-haspopup=menu]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (host.querySelector('[data-item-enable]') as HTMLButtonElement).click();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === `${API}/inventory-items/a`);
    expect(put.request.body).toEqual({ name: 'Estepe', defaultQuantity: 1, active: true, sortOrder: 10 });
  });

  it('erro do servidor ao criar fica na folha, que continua aberta', async () => {
    const { fixture, host } = mount();
    (host.querySelector('[data-item-new]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    const name = host.querySelector('[data-item-name]') as HTMLInputElement;
    name.value = 'Estepe';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (host.querySelector('[data-item-save]') as HTMLButtonElement).click();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${API}/inventory-items`);
    req.flush({ message: 'Já existe um item com esse nome.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(host.querySelector('app-inventory-item-sheet')!.textContent).toContain('Já existe um item com esse nome.');
    expect(host.querySelector('[data-item-save]')!.hasAttribute('disabled')).toBe(false);
  });
});

