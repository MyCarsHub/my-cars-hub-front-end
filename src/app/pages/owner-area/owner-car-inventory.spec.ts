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
    const rows = Array.from(host.querySelectorAll('[data-owner-inventory-item]')).map(words);
    expect(rows).toEqual(['Estepe Conferido em 17/12/2026 · 13:40 1× Presente', 'Macaco Faltando', 'Tapetes 4× Avariado']);
    expect(toggle.textContent).toContain('1 faltando · 1 avariado');
    expect(host.querySelectorAll('input, textarea').length).toBe(0);
  });
});
