import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dialogButtons, expectFailedList, expectListRecipe, openListPage } from '../../components/lists/list-page.testing';
import { InspectionScheduleService } from '../../services/inspection-schedule.service';
import { InspectionsService } from '../../services/inspections.service';
import { SessionService } from '../../services/session.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { InspectionFilters } from '../../types/inspection.types';
import { InspectionsList } from './inspections-list';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const CAR = '11111111-2222-4333-8444-555555555555';
const row = (over: object) => ({
  id: 'i1', rentalId: null, vehicleId: CAR, vehiclePlate: 'TST1A11', vehicleBrand: 'Fiat', vehicleModel: 'Argo',
  driverName: 'Motorista Exemplo', kind: 'FLEET', performedAt: '2026-12-19T23:30:00', photoCount: 18, status: 'SUBMITTED',
  requiredAngles: Array.from({ length: 18 }, (_, i) => `A${i}`), frontPhotoUrl: '/front.jpg', ...over,
});
const ROWS = [
  row({}),
  row({ id: 'i2', status: 'REJECTED', driverName: null, frontPhotoUrl: null }),
  row({ id: 'i3', status: 'PENDING', kind: 'CHECKIN', photoCount: 0 }),
];

function inspections(rows: unknown[] = ROWS) {
  return {
    items: signal(rows), loading: signal(false), error: signal<string | null>(null),
    page: signal(0), size: signal(20), total: signal(rows.length),
    list: vi.fn((_f?: InspectionFilters) => of({ content: rows, page: 0, size: 20, total: rows.length })),
    peek: vi.fn((_f?: InspectionFilters) => of({ content: [], page: 0, size: 1, total: 6 })),
    summary: vi.fn((_f?: InspectionFilters) => of({ submitted: 2, pending: 2, approved: 1, rejected: 1 })),
    getOne: vi.fn(),
  };
}

/** 150 cars in pages of 100, like the server gives them. */
const cars = {
  list: vi.fn(({ page = 0 }: { page?: number }) =>
    of({
      content: [{ id: page ? 'car-150' : CAR, plate: page ? 'TST9Z99' : 'TST1A11', brand: 'Fiat', model: 'Argo', type: 'CAR', photoUrl: '/car.jpg' }],
      page, size: 100, total: 150,
    }),
  ),
  getOne: (id: string) => of({ id, plate: 'TST1A11', brand: 'Fiat', model: 'Argo' }),
};

async function open(url = '/lista', service = inspections(), schedules: unknown = of([])) {
  const opened = await openListPage(InspectionsList, url, [
    { provide: InspectionsService, useValue: service },
    { provide: VehiclesService, useValue: cars },
    { provide: InspectionScheduleService, useValue: { listForCompany: () => schedules } },
  ]);
  return { ...opened, service };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), toFake: ['Date'] });
  cars.list.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('Vistorias, new look', () => {
  it('follows the recipe, with the numbers of the server', async () => {
    const { el, kpi, tab } = await open();
    expectListRecipe(el, null);
    expect(kpi('submitted').textContent).toMatch(/Para aprovar.*2.*Esperam você/s);
    expect(kpi('approved').textContent).toMatch(/1.*Com laudo em PDF/s);
    expect(kpi('pending').textContent).toMatch(/2.*Faltam fotos/s);
    expect(kpi('rejected').textContent).toMatch(/1.*Aguarda nova/s);
    expect(tab('Todas').textContent).toContain('6');
    expect(tab('Aprovar').textContent).toContain('2');
    expect([...el.querySelectorAll('[data-inspection-note]')].map((n) => n.textContent)).toEqual([
      'Frota, 19/12, 18 de 18 fotos',
      'Frota, 19/12, aguarda nova',
      'Devolução, 19/12, 0 de 18 fotos',
    ]);
    expect(el.querySelectorAll('[data-card]')[1].textContent).toContain('Sem motorista');
  });

  it('the picture is the front photo, and without it the photo of the car', async () => {
    const { el } = await open();
    const photos = [...el.querySelectorAll('[data-card] img')].map((i) => i.getAttribute('src'));
    expect(photos.slice(0, 2)).toEqual(['/front.jpg', '/car.jpg']);
  });

  it('a summary that fails is a dash, never zero', async () => {
    const service = inspections();
    service.summary.mockReturnValue(throwError(() => new Error('500')) as never);
    const { kpi } = await open('/lista', service);
    expect(kpi('submitted').textContent).toContain('—');
    expect(kpi('approved').textContent).toContain('—');
  });

  it('the filters come from the address and go back to it; the search never does', async () => {
    const { service, tab, settle, router, el } = await open(
      `/lista?vehicleId=${CAR}&status=APPROVED&tipo=CHECKIN&ordem=date,asc&pagina=2`,
    );
    expect(service.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ vehicleId: CAR, status: 'APPROVED', kind: 'CHECKIN', sort: 'date,asc', page: 1 }),
    );
    expect(service.summary).toHaveBeenLastCalledWith({ vehicleId: CAR }, expect.anything());
    tab('Recusadas').click();
    await settle();
    const box = el.querySelector<HTMLInputElement>('app-list-toolbar input[type="search"]')!;
    box.value = ' Motorista Exemplo ';
    box.dispatchEvent(new Event('input'));
    await vi.waitFor(() =>
      expect(service.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'Motorista Exemplo', status: 'REJECTED', page: 0 }),
      ),
    );
    await settle();
    expect(router.url).toContain('status=REJECTED');
    expect(router.url).toContain(`vehicleId=${CAR}`);
    expect(router.url).not.toMatch(/Motorista|busca|[?&]q=/);
  });

  it('removing the car asks for the list and the numbers of the whole company', async () => {
    const { el, service, settle, router } = await open(`/lista?vehicleId=${CAR}`);
    expect(el.querySelector('[data-vehicle-filter-chip]')!.textContent).toContain('TST-1A11, Fiat Argo');
    el.querySelector<HTMLElement>('[data-vehicle-filter-clear]')!.click();
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ vehicleId: null }));
    expect(service.summary).toHaveBeenLastCalledWith({}, expect.anything());
    expect(router.url).not.toContain('vehicleId');
  });

  it('only the one that waits says "Revisar vistoria"', async () => {
    const page = await open();
    expect(page.menuOf(0)).toEqual(['Revisar vistoria']);
    const links = [...page.el.querySelectorAll('[data-card] [data-open-inspection]')];
    expect(links.map((a) => a.getAttribute('aria-label')!.split(' do ')[0])).toEqual([
      'Revisar vistoria', 'Ver detalhes', 'Ver detalhes',
    ]);
    expect(links[0].getAttribute('href')).toBe('/vistorias/i1');
  });

  it('a new inspection asks which car, every car of a big fleet, and opens the capture once', async () => {
    const { el, settle, router } = await open();
    el.querySelector<HTMLElement>('app-list-create button')!.click();
    await settle();
    const select = document.querySelector<HTMLSelectElement>('[data-start-vehicle]')!;
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'Escolha o carro', 'TST-1A11, Argo', 'TST-9Z99, Argo',
    ]);
    const go = () => dialogButtons().find((b) => b.textContent!.includes('Começar vistoria'))!;
    const navigate = vi.spyOn(router, 'navigate');
    go().click();
    await settle();
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Escolha o carro que você vai vistoriar.');
    expect(navigate).not.toHaveBeenCalled();
    select.value = 'car-150';
    select.dispatchEvent(new Event('change'));
    await settle();
    go().click();
    go().click();
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/vistorias', 'nova'], { queryParams: { vehicleId: 'car-150' } });
  });

  it('the automatic inspections are one row: its state, and a second try when it fails', async () => {
    const row = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-schedule-open]')!;
    const off = await open();
    expect(row(off.el).textContent).toMatch(/Peça as fotos sem lembrar de cada um.*Desligado/s);
    row(off.el).click();
    await off.settle();
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Ativar vistorias automáticas');
    TestBed.resetTestingModule();
    const failed = await open('/lista', inspections(), throwError(() => new Error('500')));
    expect(row(failed.el).textContent).toContain('Toque para tentar de novo');
    expect(row(failed.el).textContent).not.toContain('Desligado');
  });

  it('empty, no match and error are three different things', async () => {
    const service = inspections([]);
    const { el, tab, settle } = await open('/lista', service);
    const list = () => el.querySelector('app-data-list')!.textContent;
    expect(list()).toContain('Nenhuma vistoria ainda.');
    tab('Recusadas').click();
    await settle();
    expect(list()).toContain('Limpar filtros');
    service.error.set('Não foi possível carregar as vistorias.');
    await settle();
    expect(list()).toContain('Tentar');
  });

  it('the driver keeps his own page', async () => {
    vi.spyOn(SessionService.prototype, 'getCompanyRoleFromToken').mockReturnValue('DRIVER');
    const { el, service } = await open();
    expect(el.querySelector('app-driver-inspections-home')).not.toBeNull();
    expect(el.querySelector('app-company-inspections')).toBeNull();
    expect(service.summary).not.toHaveBeenCalled();
    expect(cars.list).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('a list that failed says no total, and trying again reads its numbers too', async () => {
    const opened = await open('/lista?status=APPROVED');
    await expectFailedList(opened, opened.service.error, opened.service.summary);
  });

  it('a photo count that is not complete stands out, in the table and on the phone', async () => {
    const { el } = await open();
    const strong = [...el.querySelectorAll('[data-photos-missing]')].map((n) => n.textContent!.trim());
    expect(strong).toEqual(expect.arrayContaining(['0 de 18', '0 de 18 fotos']));
    expect(strong.every((text) => text.startsWith('0 de 18'))).toBe(true);
  });
});
