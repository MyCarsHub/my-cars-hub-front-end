import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openListPage } from '../components/lists/list-page.testing';
import { PermissionSet, STAFF_SETS, jwt, signInStaff } from '../services/staff-access.testing';
import { MaintenancesList } from './maintenances/maintenances-list';
import { RentalsList } from './rentals/rentals-list';
import { VehiclesList } from './vehicles/vehicles-list';

/**
 * The three lists for a person of the team, with the real services: what the server would refuse is
 * not asked, a number they cannot see has no card, and an action they cannot do is not offered.
 */

@Component({
  imports: [MaintenancesList],
  template: '<app-maintenances-list vehicleIdPrefilter="v1" />',
})
class OneCar {}

const ROWS: Record<string, unknown> = {
  '/vehicles': {
    id: 'v1',
    plate: 'TST1A11',
    type: 'CAR',
    brand: 'Fiat',
    model: 'Argo',
    yearModel: 2023,
    licensingExpiration: null,
    status: 'AVAILABLE',
    createdDate: '2026-01-01',
    sold: false,
  },
  '/rentals': {
    id: 'r1',
    vehicleId: 'v1',
    driverId: 'd1',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    totalAmount: 120000,
    caucaoAmount: 0,
    status: 'RESERVED',
    billingFrequency: 'WEEKLY',
    automaticCharge: false,
    vehiclePlate: 'TST1A11',
    driverName: 'pessoa exemplo',
  },
  '/maintenances': {
    id: 'm1',
    vehicleId: 'v1',
    type: 'PREVENTIVE',
    description: 'Troca de óleo',
    status: 'SCHEDULED',
    serviceDate: '2026-12-26',
    hodometerReading: null,
    costCents: 28000,
    nextServiceDate: null,
    createdDate: '2026-12-01T10:00:00Z',
  },
  '/drivers': { id: 'd1', name: 'pessoa exemplo', phone: '11999990000', status: 'WORKING' },
};

const own = (set: PermissionSet): PermissionSet => ({ ...STAFF_SETS['Sem nada'], ...set });

describe('lists of a person of the team, new look', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  async function open(page: Type<unknown>, set: PermissionSet | 'OWNER', empty = false) {
    if (set === 'OWNER')
      sessionStorage.setItem('token', jwt({ sub: 'u1', role: 'OWNER', companyId: 'c1' }));
    else signInStaff(set);
    const asked: string[] = [];
    const list = await openListPage(page, '/lista', [
      provideHttpClient(),
      provideHttpClientTesting(),
    ]);
    const http = TestBed.inject(HttpTestingController);
    for (let round = 0; round < 4; round++) {
      for (const request of http.match(() => true)) {
        const path = request.request.url.replace(/^.*\/v1/, '');
        asked.push(path);
        const row = empty ? undefined : ROWS[path];
        const content = row ? [row] : [];
        request.flush({ content, page: 0, size: 20, total: content.length });
      }
      await list.settle();
    }
    return {
      ...list,
      asked: [...new Set(asked)].sort(),
      cards: [...list.el.querySelectorAll<HTMLElement>('[data-kpi]')].map((c) => c.dataset['kpi']),
      creates: list.el.querySelectorAll('app-list-create, [dataListEmptyAction]').length,
      items: () => (list.el.querySelector('[data-card] app-actions-menu') ? list.menuOf(0) : []),
    };
  }

  describe('Aluguéis', () => {
    it('yard: no money asked, no card, no Novo, and a menu with what they open', async () => {
      const page = await open(RentalsList, STAFF_SETS.Oficina);
      expect(page.asked).toEqual(['/drivers', '/rentals', '/vehicles']);
      expect(page.cards).toEqual([]);
      expect(page.creates).toBe(0);
      expect(page.items()).toEqual(['WhatsApp', 'Contrato', 'Vistoria']);
    });

    it('only rentals: neither the cars nor the drivers are read, and the sheet has no such filter', async () => {
      const page = await open(RentalsList, own({ RENTALS: 'VIEW' }));
      expect(page.asked).toEqual(['/rentals']);
      expect(page.items()).toEqual(['Contrato']);
      expect(page.asked.filter((path) => path.startsWith('/drivers/'))).toEqual([]);
      (page.harness.routeDebugElement!.componentInstance as RentalsList)['openFilters']();
      await page.settle();
      expect(document.querySelectorAll('app-filter-sheet select')).toHaveLength(0);
    });

    it('Financeiro sees the numbers and changes no rental', async () => {
      const page = await open(RentalsList, STAFF_SETS.Financeiro);
      expect(page.asked).toContain('/dashboard/summary');
      expect(page.cards).toHaveLength(4);
      expect(page.creates).toBe(0);
      expect(page.items()).toEqual([
        'Cobranças',
        'WhatsApp',
        'Contrato',
        'Vistoria',
        'Nova anotação',
      ]);
    });

    it('Administrativo creates and edits; canceling and deleting have their own keys', async () => {
      const page = await open(RentalsList, STAFF_SETS.Administrativo);
      expect(page.creates).toBe(1);
      expect(page.items()).toEqual([
        'Cobranças',
        'WhatsApp',
        'Contrato',
        'Vistoria',
        'Editar',
        'Iniciar aluguel',
        'Nova anotação',
      ]);
      TestBed.resetTestingModule();
      const cancels = await open(RentalsList, {
        ...STAFF_SETS.Administrativo,
        RENTAL_CANCEL: 'ON',
        RECORD_DELETE: 'ON',
      });
      expect(cancels.items()).toContain('Cancelar');
      // Deleting a rental also cancels charges: that key is still missing.
      expect(cancels.items()).not.toContain('Excluir');
    });
  });

  describe('Veículos', () => {
    it('yard: the cards that count cars stay, the panel is not asked and nothing is changed', async () => {
      const page = await open(VehiclesList, STAFF_SETS.Oficina);
      expect(page.asked).toEqual(['/rentals', '/vehicles']);
      expect(page.cards).toEqual(['fleet', 'rented', 'available', 'maintenance']);
      expect(page.creates).toBe(0);
      expect(page.items()).toEqual([]);
      expect(page.el.querySelector('app-vehicles-pending')).toBeNull();
    });

    it('without rentals, who has each car is not asked', async () => {
      const page = await open(VehiclesList, own({ VEHICLES: 'VIEW' }));
      expect(page.asked).toEqual(['/vehicles']);
    });

    it('who changes cars edits and moves them; deleting has its own key', async () => {
      const page = await open(VehiclesList, STAFF_SETS.Administrativo);
      expect(page.creates).toBe(1);
      expect(page.items()).toEqual(['Editar', 'Marcar em manutenção', 'Marcar inativo']);
    });
  });

  describe('Manutenções', () => {
    it('yard: the three counts without the cost, and no deleting', async () => {
      const page = await open(MaintenancesList, STAFF_SETS.Oficina);
      expect(page.asked).toEqual(['/maintenances', '/vehicles']);
      expect(page.cards).toEqual(['inProgress', 'done', 'scheduled']);
      expect(page.creates).toBe(1);
      expect(page.items()).toEqual(['Concluir', 'Editar', 'Cancelar manutenção']);
    });

    it('of one car: the counts of the car, without the summary that would be refused', async () => {
      const page = await open(OneCar, STAFF_SETS.Oficina);
      expect(page.asked).toEqual(['/maintenances', '/vehicles']);
      expect(page.cards).toEqual(['inProgress', 'done', 'scheduled']);
    });

    it('Financeiro corrects the cost and nothing else', async () => {
      const page = await open(MaintenancesList, STAFF_SETS.Financeiro);
      expect(page.cards).toHaveLength(4);
      expect(page.creates).toBe(0);
      expect(page.items()).toEqual(['Editar']);
    });

    it('only maintenances: the cars are not read', async () => {
      const page = await open(MaintenancesList, own({ MAINTENANCE: 'VIEW' }));
      expect(page.asked).toEqual(['/maintenances']);
      expect(page.items()).toEqual([]);
    });
  });

  it.each([
    ['Aluguéis', RentalsList],
    ['Veículos', VehiclesList],
    ['Manutenções', MaintenancesList],
  ])('%s, empty: only who creates is invited to create the first', async (_name, page) => {
    const looks = await open(page, STAFF_SETS.Financeiro, true);
    expect(looks.creates).toBe(0);
    TestBed.resetTestingModule();
    const creates = await open(page, STAFF_SETS.Administrativo, true);
    expect(creates.creates).toBe(2);
  });

  it('Veículos, empty: the sentence speaks of registering only to who registers', async () => {
    const looks = await open(VehiclesList, STAFF_SETS.Financeiro, true);
    expect(looks.el.textContent).toContain('Nenhum veículo cadastrado.');
    expect(looks.el.textContent).not.toContain('Você ainda não cadastrou');
    TestBed.resetTestingModule();
    const owner = await open(VehiclesList, 'OWNER', true);
    expect(owner.el.textContent).toContain('Você ainda não cadastrou nenhum veículo.');
  });

  it.each([
    ['Aluguéis', RentalsList, 9],
    ['Veículos', VehiclesList, 4],
    ['Manutenções', MaintenancesList, 4],
  ])('%s, owner: four cards, the panel read and the whole menu', async (_name, page, items) => {
    const owner = await open(page, 'OWNER');
    expect(owner.asked).toContain('/dashboard/summary');
    expect(owner.cards).toHaveLength(4);
    expect(owner.creates).toBe(1);
    expect(owner.items()).toHaveLength(items);
  });
});
