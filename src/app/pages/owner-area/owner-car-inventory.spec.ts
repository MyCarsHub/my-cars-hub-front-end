import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { words } from '../../components/inventory/inventory.testing';
import { environment } from '../../../environments/environment';
import { OwnerCarInventory } from './owner-car-inventory';

const API = environment.apiUrl;

describe('OwnerCarInventory (área do proprietário)', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  it('só carrega ao abrir, e mostra o estado de cada item sem nada para editar', () => {
    const fixture = TestBed.createComponent(OwnerCarInventory);
    fixture.componentRef.setInput('vehicleId', 'v9');
    fixture.detectChanges();
    http.expectNone(`${API}/owner-area/vehicles/v9/inventory`);
    const host = fixture.nativeElement as HTMLElement;
    const toggle = host.querySelector('[data-owner-inventory-toggle]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    http.expectOne(`${API}/owner-area/vehicles/v9/inventory`).flush([
      { itemId: 'a', name: 'Estepe', status: 'PRESENT', quantity: 1, updatedAt: '2026-12-17T16:40:00Z' },
      { itemId: 'b', name: 'Macaco', status: 'MISSING', quantity: 0, updatedAt: null },
      { itemId: 'c', name: 'Tapetes', status: 'DAMAGED', quantity: 4, updatedAt: null },
    ]);
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    // Mesmos ladrilhos do carro, só leitura: faltando sobe e o selo «4×» só acima de 1.
    const tiles = Array.from(host.querySelectorAll('[data-inventory-tile]')).map(words);
    expect(tiles).toEqual(['Macaco Faltando', '4× Tapetes Avariado', 'Estepe Presente']);
    expect(host.querySelector('[data-inventory-tile] button')).toBeNull();
    expect(host.querySelector('[data-owner-inventory-head]')!.textContent).toContain('3 de 3 conferidos');
    expect(host.querySelector('[data-owner-inventory-head]')!.textContent).toContain('Conferido em 17 de dez');
    expect(toggle.textContent).toContain('1 faltando · 1 avariado');
    expect(host.querySelectorAll('input, textarea').length).toBe(0);
  });
});
