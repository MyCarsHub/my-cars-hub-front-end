import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VEHICLE_FILTER_FALLBACK_LABEL } from '../../components/lists/vehicle-filter-chip/vehicle-query-filter';
import { ExpensesService } from '../../services/expenses.service';
import { NotificationService } from '../../services/notification.service';
import { VehiclesService } from '../../services/vehicles.service';
import { Expense } from '../../types/expense.types';
import { ExpensesList } from './expenses-list';
import { signInOwner } from '../../services/staff-access.testing';

/**
 * FEAT-0707: the vehicle page links to `/gastos?vehicleId=…`. The list asks the API for that
 * vehicle only, names it in a removable chip, and the chip's "×" drops the param and reloads.
 */
const VEHICLE = '0f8b6c1e-2d3a-4b5c-8d9e-1a2b3c4d5e6f';

const ROW: Expense = {
  id: 'e1',
  createdDate: null,
  modifyDate: null,
  companyId: 'c',
  vehicleId: VEHICLE,
  vehicleLabel: 'RIO2A18 · Fiat Argo',
  category: 'FUEL',
  categoryLabel: 'Abastecimento',
  description: 'Tanque cheio',
  expenseDate: '2026-11-08',
  amountCents: 23000,
};

describe('ExpensesList: filtro ?vehicleId= (FEAT-0707)', () => {
  let listMonth: ReturnType<typeof vi.fn>;
  let getOne: ReturnType<typeof vi.fn>;

  function signInAs(role: string): void {
    const payload = { role, exp: Math.floor(Date.now() / 1000) + 3600 };
    const b64 = btoa(JSON.stringify(payload))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    sessionStorage.setItem('token', `header.${b64}.signature`);
  }

  beforeEach(() => {
    sessionStorage.clear();
    signInOwner();
    TestBed.resetTestingModule();
    listMonth = vi.fn().mockReturnValue(of([ROW]));
    getOne = vi.fn().mockReturnValue(of({ plate: 'RIO2A18', brand: 'Fiat', model: 'Argo' }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'gastos', component: ExpensesList }]),
        provideNoopAnimations(),
        { provide: ExpensesService, useValue: { listMonth, remove: vi.fn() } },
        {
          provide: VehiclesService,
          useValue: { list: vi.fn().mockReturnValue(of({ content: [] })), getOne },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
  });

  afterEach(() => sessionStorage.clear());

  async function open(url: string) {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, ExpensesList);
    harness.detectChanges();
    return harness;
  }

  const root = (h: RouterTestingHarness) => h.routeNativeElement as HTMLElement;
  const chip = (h: RouterTestingHarness) =>
    root(h).querySelector<HTMLElement>('[data-vehicle-filter-chip]');
  const vehicleParam = () =>
    TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParamMap.get('vehicleId');

  it('com ?vehicleId= pede ao back-end só aquele veículo e mostra o chip com placa e modelo', async () => {
    const h = await open(`/gastos?vehicleId=${VEHICLE}`);

    expect(listMonth).toHaveBeenCalledTimes(1);
    expect(listMonth.mock.calls[0][1]).toBe(VEHICLE);
    expect(getOne).toHaveBeenCalledWith(VEHICLE);
    expect(chip(h)?.textContent).toContain('RIO-2A18 · Fiat Argo');
  });

  it('sem o parâmetro não filtra por veículo e não mostra o chip', async () => {
    const h = await open('/gastos');

    expect(listMonth.mock.calls[0][1]).toBeUndefined();
    expect(chip(h)).toBeNull();
  });

  it('o "×" do chip tira o parâmetro da URL e recarrega o mês inteiro', async () => {
    const h = await open(`/gastos?vehicleId=${VEHICLE}`);
    listMonth.mockClear();

    root(h).querySelector<HTMLButtonElement>('[data-vehicle-filter-clear]')!.click();
    await h.fixture.whenStable();
    h.detectChanges();

    expect(listMonth).toHaveBeenCalledTimes(1);
    expect(listMonth.mock.calls[0][1]).toBeUndefined();
    expect(vehicleParam()).toBeNull();
    expect(chip(h)).toBeNull();
  });

  it('o chip aparece mesmo sem gasto no mês, e o vazio fala do veículo', async () => {
    listMonth.mockReturnValue(of([]));
    const h = await open(`/gastos?vehicleId=${VEHICLE}`);

    expect(chip(h)).not.toBeNull();
    expect(root(h).querySelector('[data-expenses-empty]')?.textContent).toContain('deste veículo');
  });

  it('com veículo some o "Só da locadora" e a legenda do total diz que é só deste veículo', async () => {
    const h = await open(`/gastos?vehicleId=${VEHICLE}`);

    expect(root(h).querySelector('[data-kpi="company-wide"]')).toBeNull();
    expect(root(h).querySelector('[data-kpi="biggest"]')?.className).toContain('col-span-2');
    expect(root(h).querySelector('[data-kpi="total"]')?.textContent).toContain(
      '1 lançamento deste veículo em',
    );
  });

  it('sem veículo o "Só da locadora" continua e a legenda não fala de veículo', async () => {
    const h = await open('/gastos');

    expect(root(h).querySelector('[data-kpi="company-wide"]')).not.toBeNull();
    expect(root(h).querySelector('[data-kpi="total"]')?.textContent).not.toContain('deste veículo');
  });

  it('veículo de outra empresa (404): chip com o nome genérico, lista vazia, sem banner de erro', async () => {
    getOne.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    listMonth.mockReturnValue(of([]));
    const h = await open(`/gastos?vehicleId=${VEHICLE}`);

    expect(listMonth.mock.calls[0][1]).toBe(VEHICLE);
    expect(chip(h)?.textContent).toContain(VEHICLE_FILTER_FALLBACK_LABEL);
    expect(root(h).querySelector('[data-expenses-rows]')).toBeNull();
    expect(root(h).querySelector('app-alert-banner')).toBeNull();
  });

  it('id que não é UUID sai da URL e a lista não filtra', async () => {
    const h = await open('/gastos?vehicleId=nao-e-um-id');
    await h.fixture.whenStable();

    expect(listMonth.mock.calls[0][1]).toBeUndefined();
    expect(vehicleParam()).toBeNull();
    expect(chip(h)).toBeNull();
  });

  it('o seletor de veículo também vai ao back-end e escreve na URL', async () => {
    const h = await open('/gastos');
    listMonth.mockClear();

    const select = root(h).querySelector<HTMLSelectElement>('#expenses-vehicle')!;
    const option = document.createElement('option');
    option.value = VEHICLE;
    select.appendChild(option);
    select.value = VEHICLE;
    select.dispatchEvent(new Event('change'));
    await h.fixture.whenStable();
    h.detectChanges();

    expect(listMonth.mock.calls[0][1]).toBe(VEHICLE);
    expect(vehicleParam()).toBe(VEHICLE);
    expect(chip(h)).not.toBeNull();
  });

  it('o motorista não é afetado: ignora o parâmetro e não mostra o chip', async () => {
    signInAs('DRIVER');
    const h = await open(`/gastos?vehicleId=${VEHICLE}`);

    expect(listMonth.mock.calls[0][1]).toBeUndefined();
    expect(getOne).not.toHaveBeenCalled();
    expect(chip(h)).toBeNull();
  });
});
