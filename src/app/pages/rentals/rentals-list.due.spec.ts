import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type OpenedList, openListPage } from '../../components/lists/list-page.testing';
import { ChargesDueService } from '../../services/charges-due.service';
import { chargeDue, chargesDue, dueGroup } from '../../services/charges-due.testing';
import { DashboardService } from '../../services/dashboard.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import { STAFF_SETS, signInOwner, signInStaff } from '../../services/staff-access.testing';
import { VehiclesService } from '../../services/vehicles.service';
import type { ChargesDue } from '../../types/charges-due.types';
import type { RentalListItemDto } from '../../types/rental.types';
import { RentalService } from './rental.service';
import { RentalsList } from './rentals-list';

const rental = (id: string, over: Partial<RentalListItemDto> = {}): RentalListItemDto => ({
  id,
  vehicleId: 'v1',
  driverId: 'd1',
  startDate: '2026-10-01',
  endDate: '2027-04-01',
  totalAmount: 1690000,
  caucaoAmount: 100000,
  status: 'ACTIVE',
  billingFrequency: 'WEEKLY',
  automaticCharge: true,
  vehiclePlate: 'RTS2A10',
  vehicleBrand: 'Chevrolet',
  vehicleModel: 'Onix 1.0',
  driverName: 'marina duarte',
  ...over,
});
const ACTIVE = [
  rental('r1'),
  rental('r2', { vehicleId: 'v2', driverId: 'd2', vehiclePlate: 'RTS3B47', driverName: 'tiago rocha' }),
  rental('r3', { vehiclePlate: 'RTS8G15', driverName: 'bruno sales' }),
];
const DUE = chargesDue({
  overdue: dueGroup(
    chargeDue({ chargeId: 'late', rentalId: 'r2', status: 'PAST_DUE', dueDate: '2026-12-28' }),
    chargeDue({ chargeId: 'failed', rentalId: 'r3', status: 'FAILED', dueDate: '2027-01-02' }),
  ),
  dueToday: dueGroup(
    chargeDue({ chargeId: 't1', rentalId: 'r1' }),
    chargeDue({ chargeId: 't2', rentalId: 'r2', vehicleId: 'v2', driverId: 'd2', owedCents: 58000 }),
  ),
  upcoming: dueGroup(
    chargeDue({ chargeId: 'u1', rentalId: 'r3', dueDate: '2027-01-02', owedCents: 60000 }),
  ),
});

describe('RentalsList: "Vencem hoje" and "Próximos 7 dias"', () => {
  let read: ReturnType<typeof vi.fn<() => Observable<ChargesDue>>>;
  let list: ReturnType<typeof vi.fn>;
  let getById: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    signInOwner();
    read = vi.fn(() => of(DUE));
    getById = vi.fn(() => throwError(() => new Error('not expected')));
    list = vi.fn((_f: unknown, how?: { apart?: boolean }) =>
      of({ content: how?.apart ? ACTIVE : [], page: 0, size: 100, total: how?.apart ? 3 : 0 }),
    );
  });
  afterEach(() => sessionStorage.clear());

  const open = (url: string, newLook = true): Promise<OpenedList> =>
    openListPage(
      RentalsList,
      url,
      [
        { provide: ChargesDueService, useValue: { read } },
        {
          provide: RentalService,
          useValue: {
            items: signal(ACTIVE),
            loading: signal(false),
            error: signal(null),
            page: signal(0),
            size: signal(20),
            total: signal(3),
            list,
            getById,
          },
        },
        { provide: VehiclesService, useValue: { list: () => of({ content: [], total: 0 }) } },
        {
          provide: DriverService,
          useValue: {
            list: () =>
              of({
                content: [
                  { id: 'd1', name: 'marina duarte', phone: '11900000000' },
                  { id: 'd2', name: 'tiago rocha', phone: '11900000001' },
                ],
                total: 2,
              }),
          },
        },
        { provide: DashboardService, useValue: { loadOverview: () => of({}) } },
        { provide: NotificationService, useValue: { push: vi.fn(), success: vi.fn(), error: vi.fn() } },
      ],
      newLook,
    );
  const cards = (el: HTMLElement) =>
    [...el.querySelectorAll('[data-card]')].map((c) =>
      c.textContent!.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(),
    );
  const tabs = (el: HTMLElement) =>
    [...el.querySelectorAll('app-filter-chip-group button')].map((b) =>
      b.textContent!.replace(/\s+/g, ' ').trim(),
    );

  it('the two tabs come before Com atraso, with how many rentals each has', async () => {
    const { el } = await open('/lista');
    const names = tabs(el).map((t) => t.replace(/ ?\d+$/, ''));
    expect(names.slice(2, 6)).toEqual(['Ativos', 'Vencem hoje', 'Próximos 7 dias', 'Com atraso']);
    expect(tabs(el)[3]).toMatch(/2$/);
    expect(tabs(el)[4]).toMatch(/1$/);
  });

  it('from the address: what is due in the place of the total, and the day in the place of the period', async () => {
    const { el } = await open('/lista?vencem=hoje');
    expect(cards(el)).toHaveLength(2);
    expect(cards(el)[0]).toContain('R$ 650,00');
    expect(cards(el)[0]).toContain('Vence hoje');
    expect(cards(el)[0]).not.toContain('16.900');
    expect(cards(el)[0]).not.toContain('182 dias');
    expect(cards(el)[1]).toContain('R$ 580,00');
    const headers = [...el.querySelectorAll('th')].map((th) => th.textContent!.trim());
    expect(headers).toContain('Vence hoje');
    expect(headers).not.toContain('Total');
    expect(el.querySelector('[data-list-results]')!.textContent).toContain('2 aluguéis');
  });

  it('the next days say when', async () => {
    const { el } = await open('/lista?vencem=7dias');
    expect(cards(el)).toHaveLength(1);
    expect(cards(el)[0]).toContain('Vence em 2 dias');
    expect([...el.querySelectorAll('th')].map((th) => th.textContent!.trim())).toContain('Próxima');
  });

  it('a tab is kept in the address, and another one leaves it', async () => {
    const page = await open('/lista');
    page.tab('Vencem hoje').click();
    await page.settle();
    expect(page.router.url).toBe('/lista?vencem=hoje');
    page.tab('Ativos').click();
    await page.settle();
    expect(page.router.url).toBe('/lista?status=ACTIVE');
    expect(cards(page.el)[0]).toContain('16.900');
  });

  it('the bell opens another tab with the page already on screen', async () => {
    const page = await open('/lista?vencem=hoje');
    await page.harness.navigateByUrl('/lista?vencem=7dias');
    await page.settle();
    expect(cards(page.el)[0]).toContain('Vence em 2 dias');
    await page.harness.navigateByUrl('/lista?emAtraso=true');
    await page.settle();
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ overdueCharges: true }));
  });

  it('nobody due: says which question has no answer, not "no rental registered"', async () => {
    read.mockReturnValue(of(chargesDue()));
    const { el } = await open('/lista?vencem=hoje');
    expect(el.querySelector('[data-empty]')!.textContent).toContain('Nenhum aluguel vence hoje.');
  });

  it('no answer: the tab says it and tries again; the other tabs keep working', async () => {
    read.mockReturnValue(throwError(() => new Error('404')));
    const page = await open('/lista?vencem=hoje');
    expect(page.el.querySelector('[data-error]')!.textContent).toContain(
      'Não foi possível carregar os aluguéis.',
    );
    read.mockReturnValue(of(DUE));
    [...page.el.querySelectorAll<HTMLElement>('app-data-list button')]
      .find((b) => b.textContent!.includes('Tentar de novo'))!
      .click();
    await page.settle();
    expect(cards(page.el)).toHaveLength(2);
    page.tab('Todos').click();
    await page.settle();
    expect(cards(page.el)).toHaveLength(3);
  });

  it('two charges of one rental are one row with the sum', async () => {
    read.mockReturnValue(
      of(
        chargesDue({
          dueToday: dueGroup(chargeDue(), chargeDue({ chargeId: 'c2', kind: 'ADJUSTMENT', owedCents: 5000 })),
        }),
      ),
    );
    const { el } = await open('/lista?vencem=hoje');
    expect(cards(el)).toHaveLength(1);
    expect(cards(el)[0]).toContain('R$ 700,00');
    expect(cards(el)[0]).toContain('Vence hoje, 2 cobranças');
  });

  it('a reserved rental comes in the same read as the active ones, never one by one', async () => {
    const reserved = rental('new', { status: 'RESERVED', driverName: 'nina costa' });
    list.mockImplementation((f: { status?: string }, how?: { apart?: boolean }) => {
      const rows = !how?.apart ? [] : f.status === 'RESERVED' ? [reserved] : ACTIVE;
      return of({ content: rows, page: 0, size: 100, total: rows.length });
    });
    read.mockReturnValue(of(chargesDue({ dueToday: dueGroup(chargeDue({ rentalId: 'new' })) })));
    const { el } = await open('/lista?vencem=hoje');
    expect(getById).not.toHaveBeenCalled();
    expect(cards(el)).toHaveLength(1);
    expect(cards(el)[0]).toContain('Nina Costa');
    expect(cards(el)[0]).toContain('Reservado');
  });

  it('an ended rental that could not be read shows what its charge says, and the others stay', async () => {
    read.mockReturnValue(
      of(
        chargesDue({
          dueToday: dueGroup(
            chargeDue(),
            chargeDue({ chargeId: 'c9', rentalId: 'old', vehiclePlate: 'RTS9Z99', driverName: 'otto lima' }),
          ),
        }),
      ),
    );
    getById.mockReturnValue(throwError(() => new Error('500')));
    const { el } = await open('/lista?vencem=hoje');
    expect(el.querySelector('[data-error]')).toBeNull();
    expect(cards(el)).toHaveLength(2);
    expect(cards(el)[1]).toContain('RTS-9Z99');
    expect(cards(el)[1]).toContain('Otto Lima');
    expect(cards(el)[1]).toContain('R$ 650,00');
    expect(el.textContent).not.toMatch(/undefined|NaN|Invalid/);
  });

  it('the bell sends to the tab already open, on its second page: back to the first', async () => {
    const many = Array.from({ length: 23 }, (_, i) => rental(`m${i}`));
    list.mockImplementation((_f: unknown, how?: { apart?: boolean }) =>
      of({ content: how?.apart ? many : [], page: 0, size: 100, total: how?.apart ? 23 : 0 }),
    );
    read.mockReturnValue(
      of(chargesDue({ dueToday: dueGroup(...many.map((r) => chargeDue({ chargeId: r.id, rentalId: r.id }))) })),
    );
    const page = await open('/lista?vencem=hoje&pagina=2');
    expect(cards(page.el)).toHaveLength(3);
    await page.harness.navigateByUrl('/lista?vencem=hoje');
    await page.settle();
    expect(cards(page.el)).toHaveLength(20);
  });

  it('the page that the person picks is read once', async () => {
    const page = await open('/lista?vencem=hoje');
    const before = read.mock.calls.length;
    page.tab('Próximos 7 dias').click();
    await page.settle();
    expect(read.mock.calls.length).toBe(before + 1);
  });

  it('a rental that already ended still shows what is due', async () => {
    read.mockReturnValue(of(chargesDue({ dueToday: dueGroup(chargeDue({ rentalId: 'old' })) })));
    getById.mockReturnValue(of({ ...rental('old', { status: 'COMPLETED' }), charges: [] }));
    const { el } = await open('/lista?vencem=hoje');
    expect(getById.mock.calls[0][0]).toBe('old');
    expect(cards(el)[0]).toContain('RTS-2A10');
    expect(cards(el)[0]).toContain('Concluído');
  });

  it('the other filters hold here too', async () => {
    const { el } = await open('/lista?vencem=hoje&vehicleId=v2');
    expect(cards(el)).toHaveLength(1);
    expect(cards(el)[0]).toContain('RTS-3B47');
    TestBed.resetTestingModule();
    const other = await open('/lista?vencem=hoje&from=2027-05-01&to=2027-05-31');
    expect(cards(other.el)).toHaveLength(0);
  });

  it('a charge that was not generated says so in Com atraso, and is never called late', async () => {
    const { el } = await open('/lista?emAtraso=true');
    expect(cards(el)[2]).toContain('Não foi gerada');
    expect(cards(el)[1]).not.toContain('Não foi gerada');
  });

  describe('WhatsApp of a row', () => {
    const whatsApp = (page: OpenedList, row: number) =>
      page.openMenu(row).find((i) => i.textContent!.trim() === 'WhatsApp');
    const sheet = () => document.querySelector('app-whatsapp-charge-sheet');

    it('with something due, opens the ready message, and nothing leaves by itself', async () => {
      const page = await open('/lista?vencem=hoje');
      const item = whatsApp(page, 0)!;
      expect(item.hasAttribute('href')).toBe(false);
      item.click();
      await page.settle();
      expect(sheet()!.textContent).toContain('Cobrar no WhatsApp');
      expect(sheet()!.textContent).toContain('Marina Duarte, (11) 90000-0000');
    });

    it('the row sums what is due today and the sheet says the rest of it', async () => {
      read.mockReturnValue(
        of(
          chargesDue({
            dueToday: dueGroup(chargeDue(), chargeDue({ chargeId: 'c2', kind: 'ADJUSTMENT', owedCents: 5000 })),
          }),
        ),
      );
      const page = await open('/lista?vencem=hoje');
      expect(cards(page.el)[0]).toContain('R$ 700,00');
      whatsApp(page, 0)!.click();
      await page.settle();
      expect(sheet()!.textContent!.replace(/\u00a0/g, ' ')).toContain(
        'Há mais 1 cobrança deste aluguel em aberto, R$ 50,00.',
      );
    });

    it('the same in the next days: two charges in the row, one charged and the other said', async () => {
      read.mockReturnValue(
        of(
          chargesDue({
            upcoming: dueGroup(
              chargeDue({ dueDate: '2027-01-02' }),
              chargeDue({ chargeId: 'c2', dueDate: '2027-01-06', owedCents: 60000 }),
            ),
          }),
        ),
      );
      const page = await open('/lista?vencem=7dias');
      expect(cards(page.el)[0]).toContain('R$ 1.250,00');
      expect(cards(page.el)[0]).toContain('Vence em 2 dias, 2 cobranças');
      whatsApp(page, 0)!.click();
      await page.settle();
      expect(sheet()!.textContent!.replace(/\u00a0/g, ' ')).toContain(
        'Há mais 1 cobrança deste aluguel em aberto, R$ 600,00.',
      );
    });

    it('with nothing due, or only what was not generated, opens the empty conversation', async () => {
      read.mockReturnValue(
        of(chargesDue({ overdue: dueGroup(chargeDue({ status: 'FAILED' })) })),
      );
      const page = await open('/lista');
      expect(whatsApp(page, 0)!.getAttribute('href')).toBe('https://wa.me/5511900000000');
    });
  });

  it('who of the team does not see charges has today\'s page: no tab, no amount, nothing asked', async () => {
    signInStaff(STAFF_SETS.Oficina);
    const { el } = await open('/lista?vencem=hoje');
    expect(read).not.toHaveBeenCalled();
    expect(tabs(el).join()).not.toMatch(/Vencem|Próximos/);
    expect(cards(el)).toHaveLength(3);
    expect(el.textContent).not.toContain('R$');
  });

  it('the look of before does not ask for it', async () => {
    await open('/lista', false);
    expect(read).not.toHaveBeenCalled();
  });
});
