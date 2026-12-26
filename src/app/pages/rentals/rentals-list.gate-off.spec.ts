import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { everyTestAsOwner } from '../../services/staff-access.testing';

import { UiNext } from '../../services/ui-next.service';
import { RentalsList } from './rentals-list';

const row = (status: string, automaticCharge = false) => ({
  id: `r-${status}-${automaticCharge}`,
  vehicleId: 'v-1',
  vehiclePlate: 'TST1A11',
  driverId: 'd-1',
  driverName: 'Beatriz Modelo',
  startDate: '2026-01-01',
  endDate: '2026-01-10',
  totalAmount: 1000,
  caucaoAmount: 0,
  status,
  billingFrequency: 'DAILY',
  automaticCharge,
});

/** Chave desligada: o menu da linha é o de sempre, no cartão do celular e na tabela. */
everyTestAsOwner();

describe('RentalsList: menu with the new look off', () => {
  let fixture: ComponentFixture<RentalsList>;
  let http: HttpTestingController;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RentalsList);
    fixture.detectChanges();
    const rows = [row('RESERVED'), row('RESERVED', true), row('ACTIVE'), row('COMPLETED')];
    for (const r of http.match((q) => q.method === 'GET')) {
      const content = r.request.url.endsWith('/rentals') ? rows : [];
      r.flush({ content, totalElements: content.length, number: 0, size: 20 });
    }
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  const EXPECTED = [
    ['Editar', 'Iniciar aluguel', 'Cancelar', 'Excluir'],
    ['Editar', 'Cancelar', 'Excluir'],
    ['Editar', 'Excluir'],
    ['Excluir'],
  ];

  it.each(['article', 'tbody tr'])(
    '%s: the same items, nothing asked, no white label',
    (record) => {
      expect(TestBed.inject(UiNext).on()).toBe(false);
      expect(
        root().querySelector('app-rental-row-actions, [data-round], app-menu-cover'),
      ).toBeNull();
      const records = Array.from(root().querySelectorAll(record));
      expect(records).toHaveLength(EXPECTED.length);
      records.forEach((el, i) => {
        el.querySelector<HTMLElement>('app-actions-menu button')!.click();
        fixture.detectChanges();
        const items = Array.from(
          document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]'),
        );
        expect(items.map((item) => item.textContent!.trim())).toEqual(EXPECTED[i]);
        for (const item of items) expect(item.className).not.toContain('text-white');
        expect(document.querySelector('[role="menu"]')!.className).not.toContain('text-white');
        el.querySelector<HTMLElement>('app-actions-menu button')!.click();
        fixture.detectChanges();
      });
      expect(http.match(() => true)).toHaveLength(0);
    },
  );

  it("Excluir: today's words, and the request leaves at the confirmation", () => {
    fixture.componentInstance['askAction']('delete', row('COMPLETED') as never);
    fixture.detectChanges();
    expect(fixture.componentInstance['dialogMessage']()).toContain(
      'Esta ação não pode ser desfeita.',
    );
    fixture.componentInstance['confirmDialog']();
    expect(http.match((q) => q.method === 'DELETE')).toHaveLength(1);
  });
});
