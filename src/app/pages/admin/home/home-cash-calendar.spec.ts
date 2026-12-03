import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import type { AdminCashCalendar, CashCalendarEvent } from '../../../types/admin-home.types';
import { AdminHomeService } from './admin-home.service';
import { HomeCashCalendar, STRIPE_PAYOUTS_URL } from './home-cash-calendar';
import { cashDayTitle, cashRow, dayRows, daySummary, describeCashDay } from './home-cash-calendar.view';

const ev = (
  date: string,
  kind: CashCalendarEvent['kind'],
  amountCents: number,
  label: string,
  status: string | null = null,
  detail: string | null = null,
): CashCalendarEvent => ({ date, kind, status, amountCents, label, detail });

const EVENTS: CashCalendarEvent[] = [
  ev('2026-12-01', 'COST', 4000, 'Google Workspace', null, 'E-mail da empresa'),
  ev('2026-12-01', 'CUSTOMER_PAYMENT', 7990, 'Locadora Horizonte', null, 'Plano mensal'),
  ev('2026-12-01', 'PAYOUT', 14363, 'Depósito do Stripe', 'PAID'),
  ev('2026-12-03', 'PAYOUT', 7633, 'Depósito do Stripe', 'IN_TRANSIT'),
  ev('2026-12-03', 'PAYOUT', 5000, 'Depósito do Stripe', 'FAILED'),
  ev('2026-12-05', 'COST', 3690, 'Render', null, 'Servidor da API'),
];

/** Totais do SERVIDOR, de propósito diferentes da soma dos eventos: a tela não soma de novo. */
const CALENDAR: AdminCashCalendar = {
  month: '2026-12',
  events: EVENTS,
  totals: { inCents: 2_199_600, outCents: 466_900, balanceCents: 1_732_700, customerPaidCents: 107_900 },
  payoutsUnavailable: false,
};

const plain = (t: string | null | undefined): string => (t ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

describe('home-cash-calendar.view', () => {
  it('maps each kind to its chip: kind only in the chip', () => {
    expect(cashRow(EVENTS[1], 1)).toMatchObject({ chip: 'Pago pelo cliente', tone: 'orange', title: 'Locadora Horizonte', sub: 'Plano mensal', incoming: true });
    expect(cashRow(EVENTS[2], 2)).toMatchObject({ chip: 'Depositado', tone: 'green', incoming: true, action: 'stripe' });
    expect(cashRow(EVENTS[3], 3)).toMatchObject({ chip: 'A caminho', tone: 'blue', incoming: true });
    expect(cashRow(ev('2026-12-03', 'PAYOUT', 1, 'x', 'PENDING'), 0).chip).toBe('A caminho');
    expect(cashRow(EVENTS[4], 4)).toMatchObject({ chip: 'Falhou', tone: 'red', incoming: false });
    expect(cashRow(ev('2026-12-03', 'PAYOUT', 1, 'x', 'CANCELED'), 0)).toMatchObject({ chip: 'Cancelado', incoming: false });
    expect(cashRow(EVENTS[0], 0)).toMatchObject({ chip: 'Custo', tone: 'neutral', title: 'Google Workspace', sub: 'E-mail da empresa', incoming: false, action: 'costs' });
    expect(plain(cashRow(EVENTS[0], 0).amount)).toBe('− R$ 40,00');
    expect(plain(cashRow(EVENTS[1], 1).amount)).toBe('+ R$ 79,90');
  });

  it('orders the day: deposit, paid by the customer, cost', () => {
    expect(dayRows(EVENTS, '2026-12-01').map((r) => r.chip)).toEqual(['Depositado', 'Pago pelo cliente', 'Custo']);
  });

  it('day balance counts deposits and costs only; customer payment on its own line', () => {
    const s = daySummary(EVENTS, '2026-12-01');
    expect(plain(s.total)).toBe('+ R$ 103,63');
    expect(plain(s.line)).toBe('Entra R$ 143,63 · Sai R$ 40,00');
    expect(plain(s.paid)).toBe('Pago pelos clientes no dia: R$ 79,90 (fora do saldo)');
  });

  it('a failed payout never enters the day balance', () => {
    const s = daySummary(EVENTS, '2026-12-03');
    expect(plain(s.total)).toBe('+ R$ 76,33');
    expect(s.paid).toBeNull();
    expect(plain(daySummary(EVENTS, '2026-12-05').total)).toBe('− R$ 36,90');
  });

  it('describes a day for screen readers and titles it with the weekday', () => {
    expect(describeCashDay(EVENTS, '2026-12-01', 1)).toBe('Dia 1, 1 depósito, 1 pagamento de cliente, 1 custo');
    expect(describeCashDay(EVENTS, '2026-12-03', 3)).toBe('Dia 3, 2 depósitos');
    expect(describeCashDay(EVENTS, '2026-12-02', 2)).toBe('Dia 2');
    expect(cashDayTitle('2026-12-01')).toBe('Terça-feira, 01/12/2026');
  });
});

describe('HomeCashCalendar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 2, 12));
  });
  afterEach(() => vi.useRealTimers());

  function render(response: (month: string) => unknown = () => of(CALENDAR)) {
    const svc = { cashCalendar: vi.fn(response) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [HomeCashCalendar],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AdminHomeService, useValue: svc },
        { provide: ApiErrorService, useValue: { claim: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(HomeCashCalendar);
    fixture.detectChanges();
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement, svc };
  }

  const cell = (host: HTMLElement, day: number) =>
    Array.from(host.querySelectorAll<HTMLButtonElement>('button[aria-label^="Dia "]')).find((b) =>
      new RegExp(`^Dia ${day}(,|$)`).test(b.getAttribute('aria-label')!),
    )!;
  const tile = (host: HTMLElement, k: string) => plain(host.querySelector(`[data-tile="${k}"]`)!.textContent);

  it('fetches the current month on load and each month the arrows show', () => {
    const { fixture, host, svc } = render();
    expect(svc.cashCalendar).toHaveBeenCalledWith('2026-12');
    host.querySelector<HTMLButtonElement>('button[aria-label="Mês anterior"]')!.click();
    fixture.detectChanges();
    expect(svc.cashCalendar).toHaveBeenLastCalledWith('2026-11');
  });

  it('tiles above the grid read Entradas, Saídas and Saldo from the server totals', () => {
    const { host } = render();
    expect(tile(host, 'in')).toMatch(/^Entradas\s*R\$ 21\.996$/);
    expect(tile(host, 'out')).toMatch(/^Saídas\s*R\$ 4\.669$/);
    expect(tile(host, 'balance')).toMatch(/^Saldo\s*R\$ 17\.327$/);
    const tiles = host.querySelector('[data-tile="in"]')!;
    const board = host.querySelector('[data-calendar-board]')!;
    expect(tiles.compareDocumentPosition(board) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Saídas em texto normal, sem o vermelho da locadora.
    expect(host.querySelector('[data-tile="out"] p:last-child')!.className).toContain('text-fg-body');
  });

  it('shows what the customers paid in the month under the totals', () => {
    const { host } = render();
    expect(plain(host.querySelector('[data-customer-paid]')!.textContent)).toBe('Pago pelos clientes no mês: R$ 1.079,00');
    expect(host.querySelector('[data-payouts-unavailable]')).toBeNull();
  });

  it('says so when Stripe deposits could not be loaded', () => {
    const { host } = render(() => of({ ...CALENDAR, payoutsUnavailable: true }));
    expect(plain(host.querySelector('[data-payouts-unavailable]')!.textContent)).toContain('depósitos do Stripe');
  });

  it('green dot for deposits and customer payments, red for costs', () => {
    const { host } = render();
    expect(cell(host, 1).querySelector('[data-dot="in"]')).not.toBeNull();
    expect(cell(host, 1).querySelector('[data-dot="out"]')).not.toBeNull();
    expect(cell(host, 3).querySelector('[data-dot="out"]')).toBeNull();
    expect(cell(host, 5).querySelector('[data-dot="in"]')).toBeNull();
    expect(cell(host, 1).getAttribute('aria-label')).toBe('Dia 1, 1 depósito, 1 pagamento de cliente, 1 custo');
  });

  it('on the phone a day opens the bottom sheet with its rows, chips and balance', () => {
    const { fixture, host } = render();
    cell(host, 1).click();
    fixture.detectChanges();
    const sheet = document.querySelector('[data-day-sheet]') as HTMLElement;
    expect(sheet).not.toBeNull();
    expect(plain(sheet.querySelector('#cash-day-title')!.textContent)).toBe('Terça-feira, 01/12/2026');
    const rows = Array.from(sheet.querySelectorAll('[data-day-row]'));
    expect(rows.map((r) => plain(r.querySelector('app-status-chip')!.textContent))).toEqual([
      'Depositado',
      'Pago pelo cliente',
      'Custo',
    ]);
    expect(plain(sheet.querySelector('[data-day-total]')!.textContent)).toBe('+ R$ 103,63');
    expect(plain(sheet.querySelector('[data-day-paid]')!.textContent)).toContain('R$ 79,90 (fora do saldo)');
    // Status chip is text on tint only: no dot inside.
    expect(rows[0].querySelector('app-status-chip span')).toBeNull();
  });

  it('desktop day list: every row action lives in a kebab (Custos for a cost, Stripe for a deposit)', () => {
    const { fixture, host } = render();
    cell(host, 1).click();
    fixture.detectChanges();
    const rows = Array.from(host.querySelectorAll<HTMLElement>('[data-day-panel] [data-day-row]'));
    const open = (row: HTMLElement) => {
      row.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
      fixture.detectChanges();
      return row.querySelector<HTMLAnchorElement>('[role="menuitem"]')!;
    };
    const stripe = open(rows[0]);
    expect(plain(stripe.textContent)).toBe('Ver no Stripe');
    expect(stripe.getAttribute('href')).toBe(STRIPE_PAYOUTS_URL);
    const costs = open(rows[2]);
    expect(plain(costs.textContent)).toBe('Abrir em Custos');
    expect(costs.getAttribute('href')).toBe('/admin/custos');
  });

  it('mobile sheet rows carry no kebab (no sheet in the app nests one yet)', () => {
    const { fixture, host } = render();
    cell(host, 1).click();
    fixture.detectChanges();
    const sheet = document.querySelector('[data-day-sheet]')!;
    expect(sheet.querySelectorAll('[data-day-row]').length).toBe(3);
    expect(sheet.querySelector('button[aria-haspopup="menu"]')).toBeNull();
  });

  it('while the month loads the tiles show a dash, never R$ 0', () => {
    const pending = new Subject<AdminCashCalendar>();
    const { fixture, host } = render(() => pending);
    expect(tile(host, 'in')).toMatch(/^Entradas\s*—$/);
    expect(tile(host, 'out')).toMatch(/^Saídas\s*—$/);
    expect(tile(host, 'balance')).toMatch(/^Saldo\s*—$/);
    expect(plain(host.querySelector('[data-customer-paid]')!.textContent)).toBe('Pago pelos clientes no mês: —');
    pending.next(CALENDAR);
    fixture.detectChanges();
    expect(tile(host, 'in')).toMatch(/^Entradas\s*R\$ 21\.996$/);
  });

  it('the older month never overwrites the newer one (fast arrows)', () => {
    const nov = new Subject<AdminCashCalendar>();
    const dec = new Subject<AdminCashCalendar>();
    const { fixture, host } = render((m) => (m === '2026-12' ? dec : nov));
    host.querySelector<HTMLButtonElement>('button[aria-label="Mês anterior"]')!.click();
    fixture.detectChanges();
    nov.next({ ...CALENDAR, month: '2026-11', totals: { ...CALENDAR.totals, inCents: 100_000 } });
    dec.next(CALENDAR);
    fixture.detectChanges();
    expect(tile(host, 'in')).toMatch(/^Entradas\s*R\$ 1\.000$/);
  });

  it('an empty day says so', () => {
    const { fixture, host } = render();
    cell(host, 2).click();
    fixture.detectChanges();
    expect(plain(document.querySelector('[data-day-sheet]')!.textContent)).toContain('Nenhum depósito ou custo neste dia.');
  });

  it('a failed request shows the retry banner with dashes in the tiles, and retry reloads', () => {
    let fail = true;
    const { fixture, host, svc } = render(() => (fail ? throwError(() => new Error('boom')) : of(CALENDAR)));
    expect(plain(host.textContent)).toContain('Não foi possível carregar o calendário.');
    expect(tile(host, 'in')).toMatch(/^Entradas\s*—$/);
    expect(tile(host, 'balance')).toMatch(/^Saldo\s*—$/);
    fail = false;
    Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((b) => plain(b.textContent) === 'Tentar novamente')!.click();
    fixture.detectChanges();
    expect(svc.cashCalendar).toHaveBeenCalledTimes(2);
    expect(svc.cashCalendar).toHaveBeenLastCalledWith('2026-12');
    expect(tile(host, 'in')).toMatch(/^Entradas\s*R\$ 21\.996$/);
  });
});
