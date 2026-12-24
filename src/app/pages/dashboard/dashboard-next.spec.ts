import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardHome } from './dashboard-home';
import { boardLook, moneyAxisMark, nextDelta, shortMoney } from './dashboard-look';
import { DashboardService } from '../../services/dashboard.service';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { ImpersonationService } from '../../services/impersonation.service';
import { SessionService } from '../../services/session.service';
import { VehiclesService } from '../../services/vehicles.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { DashboardSummaryDto } from '../../types/dashboard.types';

/** Dashboard in the new look (drawing of 22/12/2026). Today's look keeps its own specs, untouched. */
vi.setConfig({ testTimeout: 30000 });

const none = { count: 0 };

function summary(): DashboardSummaryDto {
  return {
    period: { from: '2026-12-01', to: '2026-12-31' },
    alerts: {
      overdueCharges: { count: 2, amountCents: 1000, rentals: 1 },
      openFines: { count: 3, amountCents: 74902 },
      openMaintenances: none,
      expiringCnh30d: none,
      expiringLicensing30d: { count: 1 },
      expiringInsurance30d: { count: 2 },
      reservedRentals: { count: 1 },
      paidFinesInPeriod: { count: 0, amountCents: 0 },
    },
    fleet: { vehiclesTotal: 12, vehicleLimit: 30, driversActive: 9, driversTotal: 9, rentedNow: 9, reservedNow: 1, utilizationPct: 75 },
    finance: {
      revenueCents: 2_600_000,
      receivedCents: 2_400_000,
      expensesCents: 1_416_000,
      companyWideExpensesCents: 35_000,
      resultCents: 984_000,
      overdueChargesCents: 244_400,
      overdueInPeriodCents: 244_400,
      overdueRateBp: 940,
      previousRevenueCents: 2_385_000,
      previousReceivedCents: 4_444_000,
      byVehicle: [
        { id: 'v1', label: 'Onix 1.0 LT', revenueCents: 220_000 },
        { id: 'v2', label: 'HB20 1.0', revenueCents: 110_000 },
      ],
      byDriver: [{ id: 'd1', label: 'Carla Souza', revenueCents: 216_000 }],
      cashflow: [],
    },
    charges: { byStatus: [] },
    distributions: {
      rentalsByStatus: [
        { status: 'ACTIVE', count: 9 },
        { status: 'RESERVED', count: 1 },
      ],
      vehiclesByStatus: [{ status: 'RENTED', count: 9 }],
    },
    topOffenders: {
      vehicles: [
        { vehicleId: 'v1', plate: 'ABC1D23', brand: 'Chevrolet', model: 'Onix', count: 3, totalAmountCents: 78_000 },
        { vehicleId: 'v2', plate: 'ABC1D24', brand: 'Hyundai', model: 'HB20', count: 1, totalAmountCents: 51_000 },
      ],
      drivers: [],
    },
    overview: {
      monthlyResult: ['2026-11', '2026-12'].map((month, i) => ({
        month,
        revenueCents: 2_400_000,
        costCents: 720_000,
        profitCents: i ? 1_680_000 : -5_000,
        costBreakdown: { maintenance: 0, fines: 0, ipva: 0, insurance: 0, financing: 0 },
      })),
      costByCategory: [{ category: 'FINANCING', amountCents: 900_000, shareBp: 0 }],
    },
  } as unknown as DashboardSummaryDto;
}

const carList = vi.fn();

function render(role = 'OWNER', answer: DashboardSummaryDto | null = summary()) {
  carList.mockClear();
  TestBed.configureTestingModule({
    providers: [
      provideUiNextOn(),
      provideRouter([]),
      provideNoopAnimations(),
      {
        provide: DashboardService,
        useValue: { loadOverview: () => (answer ? of(answer) : throwError(() => new Error('500'))), loadCashAccumulation: () => of(null) },
      },
      { provide: VehiclesService, useValue: { list: carList } },
      { provide: FleetActivationService, useValue: { hasVehicles: () => of(true) } },
      { provide: ImpersonationService, useValue: { active: signal(false) } },
      {
        provide: SessionService,
        useValue: { getItem: () => role, isPlatformAdmin: () => false, getCompanyRoleFromToken: () => role },
      },
    ],
  });
  const fixture = TestBed.createComponent(DashboardHome);
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

const text = (el: Element | null | undefined): string =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const before = (a: Element, b: Element): boolean =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('Dashboard no visual novo', () => {
  beforeEach(() => {
    carList.mockReturnValue(of({ content: [{ id: 'v1', model: 'Onix', photoUrl: 'https://x.test/onix.jpg' }] }));
  });

  it('Top 5 veículos mostra a foto do carro, com um pedido só', () => {
    const { host, fixture } = render();
    fixture.detectChanges();
    expect(carList).toHaveBeenCalledTimes(1);
    const rows = host.querySelectorAll('[data-rank-bars] app-vehicle-thumb');
    expect(rows[0].querySelector('img')!.getAttribute('src')).toBe('https://x.test/onix.jpg');
    expect(rows[1].innerHTML).not.toContain('x.test');
  });

  it('a busca da foto falhar não muda nada; frota acima do que cabe num pedido nem pergunta', () => {
    carList.mockReturnValue(throwError(() => new Error('500')));
    expect(render().host.querySelectorAll('[data-rank-bars] [data-rank-row]')).toHaveLength(2);
    TestBed.resetTestingModule();
    const big = summary();
    render('OWNER', { ...big, fleet: { ...big.fleet, vehiclesTotal: 25 } });
    expect(carList).not.toHaveBeenCalled();
  });

  it('nome de dois carros iguais leva a placa; o nome inteiro fica no texto da linha', () => {
    const s = summary();
    s.finance.byVehicle = [
      { id: 'v1', label: 'ABC1D23 · Fiat Argo', revenueCents: 3 },
      { id: 'v2', label: 'ABC1D24 · Fiat Argo', revenueCents: 2 },
      { id: 'v3', label: 'ABC1D25 · Volkswagen Polo Track 1.0', revenueCents: 1 },
    ];
    const rows = Array.from(render('OWNER', s).host.querySelectorAll('[data-rank-bars] li')).map(text);
    expect(rows[0]).toContain('1º lugar, ABC1D23 · Fiat Argo');
    expect(rows[2]).toContain('3º lugar, Volkswagen Polo Track 1.0');
  });

  it('erro do servidor: aviso com "Tentar novamente" e nenhum número inventado', () => {
    const { host } = render('OWNER', null);
    expect(host.querySelector('[role="alert"] button')!.textContent).toContain('Tentar novamente');
    expect(host.querySelector('[data-kpi-grid]')!.textContent).not.toMatch(/\d/);
    expect(host.querySelectorAll('[data-kpi-grid] [data-kpi-value]')).toHaveLength(6);
    expect(text(host.querySelector('app-slice-ring')!)).toContain('—');
  });

  it('o título do período só existe para o leitor de tela', () => {
    const title = Array.from(render().host.querySelectorAll('h2')).find((h) => text(h) === 'Resultado do período')!;
    expect(title.className).toContain('next:sr-only');
  });

  it('avisos numa fileira só, com o rótulo no singular quando é um', () => {
    const { host } = render();
    const row = host.querySelector('[data-alert-chips]')!;
    expect(row.className).toContain('overflow-x-auto');
    expect(Array.from(row.querySelectorAll('button')).map(text)).toEqual([
      '2cobranças vencidas',
      '3multas em aberto, R$ 749,02',
      '2seguros a vencer (30d)',
      '1licenciamento a vencer (30d)',
      '1aluguel reservado',
    ]);
  });

  it('um aviso continua abrindo a tela dele', () => {
    const { host } = render();
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    host.querySelector<HTMLButtonElement>('[data-overdue-charges-alert] button')!.click();
    expect(go).toHaveBeenCalledWith('/alugueis?emAtraso=true');
  });

  it('o período vem antes dos números, uma vez só, e as pílulas não quebram linha', () => {
    const { host } = render();
    const pickers = host.querySelectorAll('app-date-range-picker');
    expect(pickers).toHaveLength(1);
    expect(before(pickers[0], host.querySelector('[data-kpi-grid]')!)).toBe(true);
    expect(pickers[0].querySelector('[role="radiogroup"]')!.className).toContain('overflow-x-auto');
  });

  it('legendas dos números: variação com sinal, parte da locadora toda e margem', () => {
    const { host } = render();
    expect(text(host.querySelector('[data-billed-card]'))).toMatch(/\+9% ?contra /);
    expect(text(host.querySelector('[data-received-card]'))).toContain('−46%');
    expect(text(host.querySelector('[data-expenses-kpi]'))).toContain('Com R$ 350 da locadora toda');
    expect(text(host.querySelector('[data-result-kpi]'))).toContain('Margem 41%');
    expect(text(host.querySelector('[data-overdue-kpi]'))).toContain('9,4% do faturado');
  });

  it('tocar num mês escreve o mês na linha e abre o detalhe, como hoje', () => {
    const { host, fixture } = render();
    const readout = () => text(host.querySelector('[data-active-readout]'));
    expect(readout()).toBe('DezembroR$ 24,0 milR$ 16,8 mil');
    host.querySelectorAll<HTMLButtonElement>('[data-month-bar]')[0].click();
    fixture.detectChanges();
    expect(readout()).toBe('NovembroR$ 24,0 mil-R$ 50');
    expect(document.querySelector('[data-result-detail]')).not.toBeNull();
  });

  it('ofensores: um bloco por multa e a linha abre o veículo', () => {
    const { host } = render();
    const rows = host.querySelectorAll<HTMLButtonElement>('[data-offenders] [data-offender-chip]');
    expect(rows[1].querySelectorAll('i')).toHaveLength(3);
    expect(rows[1].querySelectorAll('i.bg-primary-500')).toHaveLength(1);
    expect(text(host.querySelector('[data-offender-summary]'))).toBe('4 multas, R$ 1.290 nos 2 veículos da lista');
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    rows[0].click();
    expect(go).toHaveBeenCalledWith('/veiculos/v1');
  });

  it('ações rápidas: os quatro cadastros, só para quem opera', () => {
    const links = render().host.querySelectorAll('[data-quick-actions] a');
    expect(Array.from(links).map((a) => a.getAttribute('href'))).toEqual([
      '/alugueis/novo',
      '/veiculos/novo',
      '/manutencoes/novo',
      '/multas/novo',
    ]);
    TestBed.resetTestingModule();
    const driver = render('DRIVER').host;
    expect(driver.querySelector('[data-quick-actions]')).toBeNull();
    expect(driver.querySelector('[data-alert-chips]')).toBeNull();
  });

  it('nenhum bloco de hoje some', () => {
    const { host } = render();
    for (const block of [
      '[data-kpi-grid]',
      'app-monthly-result-chart',
      'app-financial-calendar',
      '[data-money-section]',
      '[data-rank-bars]',
      '[data-rank-podium]',
      '[data-offenders]',
      '[data-quick-actions]',
    ]) {
      expect(host.querySelector(block), block).not.toBeNull();
    }
    expect(host.querySelectorAll('[data-distributions] app-slice-ring')).toHaveLength(2);
  });
});

describe('dashboard-look', () => {
  it('dinheiro curto e marcas do eixo', () => {
    expect([2_400_000, 85_000, -5_000, 120_000_000].map(shortMoney)).toEqual([
      'R$ 24,0 mil',
      'R$ 850',
      '-R$ 50',
      'R$ 1,2 mi',
    ]);
    expect([0, 5_000, 250_000, 1_600_000].map(moneyAxisMark)).toEqual(['0', '50', '2,5 mil', '16 mil']);
  });

  it('variação: inteira quando passa de 1%, com uma casa abaixo disso, e "novo" sem base', () => {
    const chip = (l: string, d: 'up' | 'down' | 'flat') => nextDelta(l, d, '').chip;
    expect(chip('+8,6%', 'up')).toBe('+9%');
    expect(chip('-0,4%', 'down')).toBe('−0,4%');
    expect(chip('0%', 'flat')).toBe('0%');
    expect(chip('novo', 'up')).toBe('novo');
  });

  it('sem o cartão do caixa os anéis ocupam a linha', () => {
    expect(boardLook(true, true).rings).toContain('lg:col-span-8');
    expect(boardLook(true, false).rings).toContain('lg:col-span-20');
  });
});
