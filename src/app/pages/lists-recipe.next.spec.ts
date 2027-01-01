import { Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardService } from '../services/dashboard.service';
import { DriverService } from '../services/driver.service';
import { NotificationService } from '../services/notification.service';
import { SessionService } from '../services/session.service';
import { everyTestAsOwner } from '../services/staff-access.testing';
import { DockStore } from '../components/core/dock/dock.store';
import { provideUiNextOn } from '../services/ui-next.testing';
import { VehiclesService } from '../services/vehicles.service';
import { DriversList } from './drivers/drivers-list';
import { receivedCaption } from './rentals/rental-list-kpis';
import { RentalService } from './rentals/rental.service';
import { RentalsList } from './rentals/rentals-list';
import { VehiclesList } from './vehicles/vehicles-list';

/**
 * The recipe of a list with the new look on, for the three pages that set it: order of the page,
 * four cards, tabs, address, states and actions.
 */

const VEHICLES = [
  { id: 'v1', plate: 'TST1A11', type: 'CAR', brand: 'Fiat', model: 'Argo', yearModel: 2023, licensingExpiration: null, status: 'AVAILABLE', createdDate: '2026-01-01', sold: false, missingDetranData: true },
  { id: 'v2', plate: 'TST2B22', type: 'CAR', brand: 'VW', model: 'Gol', yearModel: 2022, licensingExpiration: null, status: 'RENTED', createdDate: '2026-01-01', sold: false },
  { id: 'v3', plate: 'TST3C33', type: 'CAR', brand: 'VW', model: 'Gol', yearModel: 2022, licensingExpiration: null, status: 'SINISTRO', createdDate: '2026-01-01', sold: false },
];
const DRIVERS = [
  { id: 'd1', name: 'ana modelo', email: 'ana@x.test', phone: '11999990000', licenseNumber: '123', licenseCategory: 'B', licenseExpiry: '2030-01-01', status: 'AVAILABLE', registrationStatus: 'PENDING_ONBOARDING' },
  { id: 'd2', name: 'beto exemplo', email: null, phone: null, licenseNumber: null, licenseCategory: null, licenseExpiry: '2020-01-01', status: 'WORKING' },
];
const RENTALS = [
  { id: 'r1', vehicleId: 'v1', driverId: 'd1', startDate: '2026-12-01', endDate: '2026-12-31', totalAmount: 120000, caucaoAmount: 50000, status: 'RESERVED', billingFrequency: 'WEEKLY', automaticCharge: false, vehiclePlate: 'TST1A11', vehicleBrand: 'Fiat', vehicleModel: 'Argo', vehicleColor: 'Preto', driverName: 'ana modelo' },
  { id: 'r2', vehicleId: 'v2', driverId: 'd2', startDate: '2026-11-01', endDate: '2026-12-31', totalAmount: 90000, caucaoAmount: 0, status: 'COMPLETED', billingFrequency: 'MONTHLY', automaticCharge: true, vehiclePlate: 'TST2B22', vehicleBrand: 'VW', vehicleModel: 'Gol', driverName: 'beto exemplo' },
];
/** Quem está com o quê: o que `list(…, { apart: true })` responde, por status. */
const OPEN: Record<string, unknown[]> = {
  RESERVED: [
    {
      id: 'o1',
      vehicleId: 'v1',
      driverId: 'd1',
      startDate: '2026-12-23',
      status: 'RESERVED',
      vehiclePlate: 'TST1A11',
      driverName: 'ana modelo',
    },
  ],
  ACTIVE: [
    {
      id: 'o2',
      vehicleId: 'v2',
      driverId: 'd2',
      startDate: '2026-11-01',
      status: 'ACTIVE',
      vehiclePlate: 'TST2B22',
      vehicleBrand: 'VW',
      vehicleModel: 'Gol',
      driverName: 'beto exemplo',
    },
  ],
};
const SUMMARY = {
  fleet: { utilizationPct: 75 },
  alerts: { overdueCharges: { count: 4, amountCents: 77700, rentals: 3 } },
  finance: { receivedCents: 250000, previousReceivedCents: 200000, pendingChargesCents: 60000 },
  distributions: {
    rentalsByStatus: [
      { status: 'ACTIVE', count: 7 },
      { status: 'RESERVED', count: 1 },
    ],
  },
};

function service(rows: unknown[]) {
  return {
    items: signal(rows),
    loading: signal(false),
    error: signal<string | null>(null),
    page: signal(0),
    size: signal(20),
    total: signal(rows.length),
    list: vi.fn((_filters?: unknown) => of({ content: rows, page: 0, size: 20, total: rows.length })),
    count: vi.fn((f?: { status?: string }) => (f?.status === 'AVAILABLE' ? throwError(() => new Error('500')) : of(5))),
    countMissingDetranData: vi.fn(() => of(1)),
    updateStatus: vi.fn(() => of({ status: 'MAINTENANCE' })),
    changeStatus: vi.fn(() => of({})),
    remove: vi.fn(() => of(undefined)),
    getOne: vi.fn((_id: string) => of({ contact: { phone: '11988880000' } })),
  };
}

interface Options {
  /** O servidor devolve no máximo 100 motoristas por vez. */
  loadedDrivers?: unknown[];
  open?: (status: string) => Observable<unknown>;
  empty?: boolean;
  role?: string;
  summary?: () => Observable<unknown>;
}

async function open(page: Type<unknown>, url: string, options: Options = {}) {
  const vehicles = service(options.empty && page === VehiclesList ? [] : VEHICLES);
  const drivers = service(options.empty && page === DriversList ? [] : (options.loadedDrivers ?? DRIVERS));
  const rentals = service(options.empty ? [] : RENTALS);
  const openList = vi.fn(
    options.open ??
      ((status: string): Observable<unknown> =>
        of({ content: OPEN[status], page: 0, size: 100, total: 1 })),
  );
  const rentalList = rentals.list;
  const loadOverview = vi.fn(options.summary ?? ((): Observable<unknown> => of(SUMMARY)));
  TestBed.configureTestingModule({
    providers: [
      provideUiNextOn(),
      provideRouter([{ path: 'lista', component: page }, { path: '**', children: [] }]),
      { provide: VehiclesService, useValue: vehicles },
      { provide: DriverService, useValue: drivers },
      {
        provide: RentalService,
        useValue: {
          ...rentals,
          list: (filters: { status: string }, how?: { apart?: boolean }) =>
            how?.apart ? openList(filters.status) : rentalList(filters),
        },
      },
      { provide: DashboardService, useValue: { loadOverview } },
      { provide: NotificationService, useValue: { push: vi.fn(), success: vi.fn(), error: vi.fn() } },
      ...(options.role
        ? [{ provide: SessionService, useValue: { getCompanyRoleFromToken: () => options.role, getToken: () => null } }]
        : []),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  harness.detectChanges();
  const el = harness.routeNativeElement as HTMLElement;
  const settle = async () => { await harness.fixture.whenStable(); harness.detectChanges(); };
  await settle();
  return {
    harness,
    el,
    settle,
    vehicles,
    drivers,
    rentals,
    openList,
    loadOverview,
    router: TestBed.inject(Router),
  };
}

const PAGES = [
  { name: 'Veículos', page: VehiclesList, own: 'vehicles', create: '/veiculos/novo', tabs: 6 },
  { name: 'Motoristas', page: DriversList, own: 'drivers', create: '/motoristas/novo', tabs: 5 },
  { name: 'Aluguéis', page: RentalsList, own: 'rentals', create: '/alugueis/novo', tabs: 8 },
] as const;

const tabNamed = (el: HTMLElement, name: string) =>
  [...el.querySelectorAll<HTMLElement>('app-filter-chip-group button')].find((b) => b.textContent!.includes(name))!;

function menuOf(el: HTMLElement, row: number): string[] {
  const trigger = el.querySelectorAll<HTMLElement>('[data-card] app-actions-menu button')[row];
  trigger.click();
  TestBed.tick();
  const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((i) => i.textContent!.trim());
  trigger.click();
  TestBed.tick();
  return items;
}

everyTestAsOwner();
afterEach(() => TestBed.resetTestingModule());

describe.each(PAGES)('$name, new look', ({ page, own, create, tabs }) => {
  it('title and one orange action, search row, four cards, tabs, list', async () => {
    const { el } = await open(page, '/lista');
    const order = ['h1', '[data-list-top]', 'app-list-kpis', 'app-filter-chip-group', 'app-data-list'].map(
      (s) => el.querySelector(s)!,
    );
    order.reduce((a, b) => {
      expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      return b;
    });
    expect(el.querySelectorAll('[data-kpi]')).toHaveLength(4);
    expect(el.querySelectorAll('app-filter-chip-group button')).toHaveLength(tabs);
    expect(el.querySelector('app-list-create a')!.getAttribute('href')).toBe(create);
  });

  it('the row menu says whose it is, and the page button gives way to the one in the bar', async () => {
    const { el } = await open(page, '/lista');
    el.querySelector<HTMLElement>('[data-card] app-actions-menu button')!.click();
    TestBed.tick();
    // Aluguéis is headed by the driver, the others by the title of the row.
    const heading = document.querySelector('app-actions-menu [role="dialog"] h2')!.textContent!.trim();
    expect(heading).not.toBe('');
    expect(el.querySelector('[data-card]')!.textContent).toContain(heading);
    const create = el.querySelector<HTMLElement>('app-list-create')!;
    expect(create.style.display).toBe('');
    TestBed.inject(DockStore).create.set('/x/novo');
    TestBed.tick();
    expect(create.style.display).toBe('none');
  });

  it('no control inside another control, and a row opens its record by a link', async () => {
    const { el } = await open(page, '/lista');
    expect(el.querySelector('a a, a button, button a, button button, [tabindex="0"][data-card]')).toBeNull();
    expect(el.querySelector('[data-card] a[href]')).not.toBeNull();
  });

  it('the page and the tab come from the address, and choosing a tab writes it', async () => {
    const opened = await open(page, '/lista?pagina=2');
    expect(opened[own].list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    opened.el.querySelectorAll<HTMLElement>('app-filter-chip-group button')[1].click();
    await opened.settle();
    expect(opened.router.url).toMatch(/status=/);
    expect(opened.router.url).not.toContain('pagina');
    expect(opened[own].list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 0 }));
  });

  it('empty, no match and error are three different things', async () => {
    const { el, harness, ...rest } = await open(page, '/lista', { empty: true });
    const s = rest[own];
    expect(el.querySelector('app-data-list')!.textContent).toMatch(/Cadastrar primeiro/);
    expect(el.querySelector('app-data-list')!.textContent).not.toContain('Limpar filtros');
    el.querySelectorAll<HTMLElement>('app-filter-chip-group button')[1].click();
    harness.detectChanges();
    expect(el.querySelector('app-data-list')!.textContent).toContain('Limpar filtros');
    s.error.set('Não foi possível carregar.');
    harness.detectChanges();
    const calls = s.list.mock.calls.length;
    [...el.querySelectorAll<HTMLElement>('app-data-list button')].find((b) => /Tentar/.test(b.textContent!))!.click();
    expect(s.list.mock.calls.length).toBe(calls + 1);
    s.error.set(null);
    s.loading.set(true);
    harness.detectChanges();
    expect(el.querySelector('app-data-list [aria-busy="true"]')).not.toBeNull();
  });
});

describe('Veículos, new look', () => {
  it('a failed count is a dash and the others stay; a failed tab has no number', async () => {
    const { el } = await open(VehiclesList, '/lista');
    expect(el.querySelector('[data-kpi="available"]')!.textContent).toContain('—');
    expect(el.querySelector('[data-kpi="rented"]')!.textContent).toContain('5');
    expect(tabNamed(el, 'Alugado').textContent).toContain('5');
    expect(tabNamed(el, 'Disponíveis').textContent).not.toMatch(/\d/);
  });

  it('every action of today, by status', async () => {
    const { el } = await open(VehiclesList, '/lista');
    expect(menuOf(el, 0)).toEqual(['Editar', 'Marcar em manutenção', 'Marcar inativo', 'Remover']);
    expect(menuOf(el, 1)).toEqual(['Editar', 'Remover']);
    expect(menuOf(el, 2)).toEqual(['Editar', 'Liberar para aluguel', 'Marcar em manutenção', 'Marcar inativo', 'Remover']);
  });

  it('restores every filter from the address; sold has no tabs', async () => {
    const { el, vehicles } = await open(VehiclesList, '/lista?busca=gol&tipo=CAR&vendidos=true&status=RENTED&ordem=plate_desc');
    expect(vehicles.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'gol', type: 'CAR', sold: true, status: undefined, sort: 'plate_desc' }),
    );
    expect(el.querySelector('app-filter-chip-group')).toBeNull();
  });

  it('the pending row filters the list and says how to go back', async () => {
    const { el, settle, vehicles } = await open(VehiclesList, '/lista');
    el.querySelector<HTMLElement>('[data-detran-only-toggle]')!.click();
    await settle();
    expect(vehicles.list).toHaveBeenLastCalledWith(expect.objectContaining({ missingDetranData: true }));
    expect(el.querySelector('[data-detran-only-toggle]')!.textContent).toContain('Mostrar todos');
  });
});

describe('Veículos, the phone row', () => {
  it('says plate, model with year, one chip and one fact; the table keeps the rest', async () => {
    const { el } = await open(VehiclesList, '/lista');
    const [pending, , claim] = el.querySelectorAll<HTMLElement>('[data-card]');
    expect(pending.textContent).toMatch(/Argo, 2023/);
    expect(pending.querySelectorAll('app-status-chip')).toHaveLength(1);
    expect(pending.querySelector('[data-vehicle-note]')!.textContent).toBe('Dados pendentes');
    expect(claim.querySelector('[data-vehicle-note]')).toBeNull();
    expect(el.querySelector('[data-row]')!.textContent).toMatch(
      /2023[\s\S]*Reservado para 23\/12[\s\S]*Dados pendentes/,
    );
    expect(el.querySelector('[data-vehicle-open]')!.getAttribute('aria-label')).toBe(
      'Ver detalhes do veículo TST-1A11',
    );
  });

  it('says who has the car, in the row and in the table', async () => {
    const { el } = await open(VehiclesList, '/lista');
    expect(
      el.querySelectorAll('[data-card]')[1].querySelector('[data-vehicle-note]')!.textContent,
    ).toBe('Com Beto Exemplo');
    expect(el.querySelectorAll('[data-row]')[1].textContent).toContain('Beto Exemplo');
  });

  it('without the rentals the list is whole, only without that name', async () => {
    const { el } = await open(VehiclesList, '/lista', {
      open: () => throwError(() => new Error('403')),
    });
    expect(el.querySelectorAll('[data-card]')).toHaveLength(3);
    expect(el.textContent).not.toContain('Beto');
  });

  it('reads every page of the rentals', async () => {
    const { openList } = await open(VehiclesList, '/lista', {
      open: (status) =>
        of({ content: OPEN[status], page: 0, size: 100, total: status === 'ACTIVE' ? 250 : 1 }),
    });
    expect(openList.mock.calls.filter(([status]) => status === 'ACTIVE')).toHaveLength(3);
  });

  it('three cards draw their part of the fleet; the percentage is the one the server gives', async () => {
    const { el } = await open(VehiclesList, '/lista');
    expect(
      [...el.querySelectorAll('[data-kpi]')].map(
        (c) => c.querySelector('[data-kpi-blocks]') !== null,
      ),
    ).toEqual([false, true, false, true]);
    expect(el.querySelector('[data-kpi="rented"]')!.textContent).toContain('75% da frota');
    TestBed.resetTestingModule();
    const failed = await open(VehiclesList, '/lista', {
      summary: () => throwError(() => new Error('403')),
    });
    expect(failed.el.querySelector('[data-kpi="rented"]')!.textContent).not.toMatch(/%|null/);
  });

  it('the tabs follow the order of the cards', async () => {
    const { el } = await open(VehiclesList, '/lista');
    const names = [...el.querySelectorAll('app-filter-chip-group button')].map((b) =>
      b.textContent!.replace(/[\s\d]+$/, '').trim(),
    );
    expect(names).toEqual([
      'Todos',
      'Alugados',
      'Disponíveis',
      'Manutenção',
      'Sinistro',
      'Inativos',
    ]);
  });
});

describe('Motoristas, new look', () => {
  it('the phone row leaves e-mail, phone and licence number to the record', async () => {
    const { el } = await open(DriversList, '/lista');
    const cards = [...el.querySelectorAll('[data-card]')].map((c) => c.textContent!);
    expect(cards[0]).toMatch(/Sem carro[\s\S]*Cadastro pendente/);
    expect(cards[1]).toMatch(/TST-2B22, VW Gol[\s\S]*CNH venceu em 01\/01\/2020/i);
    expect(cards.join()).not.toMatch(/@|\(11\)|nº/);
    expect(el.querySelector('[data-row]')!.textContent).toMatch(
      /ana@x\.test[\s\S]*\(11\)[\s\S]*nº 123/,
    );
  });

  it('every action of today; pending registration and initials are shown', async () => {
    const { el } = await open(DriversList, '/lista');
    expect(menuOf(el, 0)).toEqual(['Editar', 'Suspender', 'Excluir']);
    expect(el.querySelector('[data-card] [data-testid="registration-pending-chip"]')).not.toBeNull();
    expect(el.querySelector('[data-card] app-initials')!.textContent).toBe('AM');
  });

  it('"CNH vencendo" asks for the licence date of its card and gives way to a date by hand', async () => {
    const { el, settle, drivers, router } = await open(DriversList, '/lista');
    const counted = drivers.count.mock.calls.map((c) => c[0] as { licenseExpiryBefore?: string } | undefined)
      .find((f) => f?.licenseExpiryBefore)!.licenseExpiryBefore;
    tabNamed(el, 'CNH vencendo').click();
    await settle();
    expect(drivers.list).toHaveBeenLastCalledWith(expect.objectContaining({ licenseExpiryBefore: counted, status: undefined }));
    expect(router.url).toContain('status=EXPIRING');
    el.querySelector<HTMLElement>('app-filter-button button')!.click();
    await settle();
    const date = document.querySelector<HTMLInputElement>('input[type="date"]')!;
    date.value = '2027-06-30';
    date.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(drivers.list).toHaveBeenLastCalledWith(expect.objectContaining({ licenseExpiryBefore: '2027-06-30' }));
    expect(router.url).not.toContain('EXPIRING');
  });
});

describe('Aluguéis, new look', () => {
  // The clock is pinned: the words depend on today, and a fixed date must not break when time passes.
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-15T15:00:00Z'), toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  it('the phone row has plate, total, driver, chip and short period; the table has the rest', async () => {
    const { el } = await open(RentalsList, '/lista');
    const card = el.querySelector('[data-card]')!.textContent!;
    expect(card).toMatch(/(Retira em|Retirada era) 01\/12, cobrança por fora/);
    expect(card).not.toContain('a 31/12');
    expect(el.querySelectorAll('[data-card]')[1].textContent).toMatch(/01\/11 a 31\/12, 60 dias/);
    expect(card).not.toMatch(/Argo|Semanal|Caução|500,00|2026/);
    expect(el.querySelector('[data-row]')!.textContent).toMatch(/Argo[\s\S]*Semanal[\s\S]*Por fora[\s\S]*500,00/);
  });

  it('"Limpar" and "Aplicar" in the sheet keep the tab; "Limpar filtros" does not', async () => {
    const { el, settle, rentals } = await open(RentalsList, '/lista?status=ACTIVE&vehicleId=v1');
    el.querySelector<HTMLElement>('app-filter-button button')!.click();
    await settle();
    const press = (name: RegExp) =>
      [...document.querySelectorAll<HTMLElement>('app-filter-sheet button')].find((b) => name.test(b.textContent!))!.click();
    press(/Limpar/);
    press(/Ver resultado/);
    await settle();
    expect(rentals.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'ACTIVE', vehicleId: undefined }));
    el.querySelector<HTMLElement>('[data-list-clear]')!.click();
    await settle();
    expect(rentals.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: undefined }));
  });

  it('a tab and a page ask for no other summary; a retry asks for the numbers again', async () => {
    const { el, settle, rentals, loadOverview } = await open(RentalsList, '/lista?pagina=2');
    tabNamed(el, 'Ativos').click();
    await settle();
    rentals.error.set('Não foi possível carregar.');
    await settle();
    expect(loadOverview).toHaveBeenCalledTimes(1);
    [...el.querySelectorAll<HTMLElement>('app-data-list button')].find((b) => /Tentar/.test(b.textContent!))!.click();
    await settle();
    expect(rentals.list).toHaveBeenCalledTimes(3);
    expect(loadOverview).toHaveBeenCalledTimes(2);
  });

  it('one summary request feeds the cards and the tabs', async () => {
    const { el, loadOverview } = await open(RentalsList, '/lista');
    expect(loadOverview).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-kpi="active"]')!.textContent).toMatch(/7[\s\S]*1 reservado/);
    expect(el.querySelector('[data-kpi="received"]')!.textContent).toMatch(
      /2\.500,00[\s\S]*No mês, 25% a mais/,
    );
    expect(el.querySelector('[data-kpi="receivable"]')!.textContent).toMatch(/600,00/);
    expect(el.querySelector('[data-kpi="overdue"]')!.textContent).toMatch(/777,00[\s\S]*3 aluguéis/);
    expect(tabNamed(el, 'Com atraso').textContent).toContain('3');
  });

  it('the caption of the money received only compares with a real number', () => {
    expect(receivedCaption(100, 0)).toBe('No mês');
    expect(receivedCaption(null, 100)).toBe('No mês');
    expect(receivedCaption(50, 100)).toBe('No mês, 50% a menos');
    expect(receivedCaption(100, 100)).toBe('No mês, igual ao anterior');
  });

  it.each([
    ['the request fails', () => throwError(() => new Error('500'))],
    ['the company has no summary yet', () => of(null)],
  ])('four dashes and the list stays when %s', async (_, summary) => {
    const { el } = await open(RentalsList, '/lista', { summary });
    for (const card of el.querySelectorAll('[data-kpi]')) expect(card.textContent).toContain('—');
    expect(el.querySelectorAll('[data-card]')).toHaveLength(2);
  });

  it('every action of today, by status', async () => {
    const { el } = await open(RentalsList, '/lista');
    const page = ['Contrato', 'Vistoria'];
    expect(menuOf(el, 0)).toEqual(['Cobranças', 'WhatsApp', ...page, 'Editar', 'Iniciar aluguel', 'Nova anotação', 'Cancelar', 'Excluir']);
    // Este motorista não tem telefone no cadastro: sem botão.
    expect(menuOf(el, 1)).toEqual(['Cobranças', ...page, 'Nova anotação', 'Excluir']);
  });

  it('WhatsApp past the drivers the list loaded: only that one is read, when its menu opens', async () => {
    const { el, drivers } = await open(RentalsList, '/lista', { loadedDrivers: DRIVERS.slice(0, 1) });
    expect(drivers.list).toHaveBeenCalledTimes(1);
    expect(menuOf(el, 0)).toContain('WhatsApp');
    expect(drivers.getOne).not.toHaveBeenCalled();
    expect(menuOf(el, 1)).toContain('WhatsApp');
    expect(drivers.getOne.mock.calls.map((call) => call[0])).toEqual(['d2']);
  });

  it('the dashboard link opens the "Com atraso" tab, and another tab leaves it', async () => {
    const { el, settle, rentals } = await open(RentalsList, '/lista?emAtraso=true');
    expect(rentals.list).toHaveBeenLastCalledWith(expect.objectContaining({ overdueCharges: true, status: undefined }));
    tabNamed(el, 'Ativos').click();
    await settle();
    expect(rentals.list).toHaveBeenLastCalledWith(expect.objectContaining({ overdueCharges: undefined, status: 'ACTIVE' }));
  });

  it('the period filters by itself; "Escolher datas" opens the sheet and changes nothing', async () => {
    const { el, settle, rentals } = await open(RentalsList, '/lista');
    const period = el.querySelector<HTMLSelectElement>('select[aria-label="Período"]')!;
    const pick = async (value: string) => {
      period.value = value;
      period.dispatchEvent(new Event('change', { bubbles: true }));
      await settle();
    };
    await pick('monthCurrent');
    expect(rentals.list).toHaveBeenLastCalledWith(expect.objectContaining({ from: expect.stringMatching(/-01$/) }));
    const calls = rentals.list.mock.calls.length;
    await pick('custom');
    expect(rentals.list.mock.calls.length).toBe(calls);
    expect(period.value).toBe('monthCurrent');
    expect(document.querySelectorAll('app-filter-sheet input[type="date"]')).toHaveLength(2);
    expect(document.querySelector('app-filter-sheet')!.textContent).not.toContain('Status');
  });

  it('a driver sees the own rentals and nothing of the company', async () => {
    const { el, loadOverview, vehicles } = await open(RentalsList, '/lista', { role: 'DRIVER' });
    expect(loadOverview).not.toHaveBeenCalled();
    expect(vehicles.list).not.toHaveBeenCalled();
    expect(el.querySelector('app-list-kpis, app-list-create, app-actions-menu')).toBeNull();
    expect(el.querySelectorAll('[data-card]')).toHaveLength(2);
  });
});
