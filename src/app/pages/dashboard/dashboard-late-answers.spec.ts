import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DebugElement } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { DateRangePicker } from '../../components/date-range-picker/date-range-picker';
import { FinancialCalendar } from '../../components/financial-calendar/financial-calendar';
import { DashboardService } from '../../services/dashboard.service';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { ImpersonationService } from '../../services/impersonation.service';
import { SessionService } from '../../services/session.service';

import { provideUiNextOn } from '../../services/ui-next.testing';
import type { DashboardSummaryDto } from '../../types/dashboard.types';
import { DashboardHome } from './dashboard-home';

/** Answers that arrive late, out of order or not at all: the page never shows another period's money. */
vi.setConfig({ testTimeout: 30000 });

const none = { count: 0 };

function answer(receivedCents: number, over: Partial<DashboardSummaryDto['finance']> = {}): DashboardSummaryDto {
  return {
    period: { from: '2026-12-01', to: '2026-12-31' },
    alerts: {
      overdueCharges: { count: 0, amountCents: 0, rentals: 0 },
      openFines: { count: 0, amountCents: 0 },
      openMaintenances: none,
      expiringCnh30d: none,
      expiringLicensing30d: none,
      expiringInsurance30d: none,
      reservedRentals: none,
      paidFinesInPeriod: { count: 0, amountCents: 0 },
    },
    fleet: { vehiclesTotal: 2, vehicleLimit: 30, driversActive: 1, driversTotal: 1, rentedNow: 1, reservedNow: 0, utilizationPct: 50 },
    finance: {
      revenueCents: 0,
      receivedCents,
      expensesCents: 0,
      resultCents: receivedCents,
      overdueChargesCents: 0,
      previousRevenueCents: 0,
      previousReceivedCents: 0,
      byVehicle: [{ id: 'v1', label: 'Onix', revenueCents: 100 }],
      byDriver: [],
      cashflow: [],
      ...over,
    },
    charges: { byStatus: [] },
    distributions: { rentalsByStatus: [], vehiclesByStatus: [] },
    topOffenders: {
      vehicles: [
        { vehicleId: 'v1', plate: 'ABC1D23', brand: 'Chevrolet', model: 'Onix', count: 3, totalAmountCents: 78_000 },
        { vehicleId: 'v2', plate: 'ABC1D24', brand: 'Hyundai', model: 'HB20', count: 1, totalAmountCents: 51_000 },
      ],
      drivers: [{ driverId: 'd1', name: 'Carla', count: 1, totalAmountCents: 10_000 }],
    },
  } as unknown as DashboardSummaryDto;
}

const cashIn = (date: string, amountCents: number) => ({
  finance: { cashflow: [{ date, type: 'IN', kind: 'RENTAL', amountCents }] },
});

interface Asked {
  readonly from: string;
  readonly to: string;
  readonly reply: Subject<unknown>;
}

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Every `loadOverview` is recorded and answered by hand. */
function open(next: boolean) {
  TestBed.resetTestingModule();
  const asked: Asked[] = [];
  const loadOverview = (from: string, to: string) => {
    const reply = new Subject<unknown>();
    asked.push({ from, to, reply });
    return reply;
  };
  TestBed.configureTestingModule({
    providers: [
      next ? provideUiNextOn() : [],
      provideRouter([]),
      provideNoopAnimations(),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DashboardService, useValue: { loadOverview, loadCashAccumulation: () => of(null) } },
      { provide: FleetActivationService, useValue: { hasVehicles: () => of(true) } },
      { provide: ImpersonationService, useValue: { active: signal(false) } },
      {
        provide: SessionService,
        useValue: {
          getItem: () => 'OWNER',
          getToken: () => 't',
          isPlatformAdmin: () => false,
          getCompanyRoleFromToken: () => 'OWNER',
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(DashboardHome);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const find = (type: Parameters<typeof By.directive>[0]): DebugElement => fixture.debugElement.query(By.directive(type));
  const period = (from: string, to: string) => {
    (find(DateRangePicker).componentInstance as DateRangePicker).rangeChange.emit({ from, to } as never);
    fixture.detectChanges();
  };
  const month = (key: string) => {
    (find(FinancialCalendar).componentInstance as FinancialCalendar).monthChange.emit(key);
    fixture.detectChanges();
  };
  const calendar = () => find(FinancialCalendar).componentInstance as FinancialCalendar;
  const last = (from: string): Asked => asked.filter((a) => a.from === from).at(-1)!;
  const settle = () => fixture.detectChanges();
  return { asked, calendar, fixture, host, last, month, period, settle };
}

describe.each([
  { look: 'visual novo', next: true },
  { look: 'visual de hoje', next: false },
])('Dashboard com respostas fora de ordem ($look)', ({ next }) => {
  it('dois períodos seguidos: a resposta atrasada do primeiro não troca os números do segundo', () => {
    const page = open(next);
    page.period('2025-11-01', '2025-11-30');
    page.period('2025-12-01', '2025-12-31');

    page.last('2025-12-01').reply.next(answer(200_000));
    page.last('2025-11-01').reply.next(answer(100_000));
    page.settle();
    expect(text(page.host.querySelector('[data-received-card]'))).toMatch(/2\.000/);
    expect(text(page.host.querySelector('[data-received-card]'))).not.toMatch(/1\.000/);
  });

  it('a falha atrasada do primeiro período não acusa erro no segundo', () => {
    const page = open(next);
    page.period('2025-11-01', '2025-11-30');
    page.period('2025-12-01', '2025-12-31');

    page.last('2025-12-01').reply.next(answer(200_000));
    page.last('2025-11-01').reply.error(new Error('500'));
    page.settle();
    expect(page.host.querySelector('[role="alert"]')).toBeNull();
  });

  it('dois toques em "próximo mês": só o último mês entra no calendário', () => {
    const page = open(next);
    page.month('2025-02');
    page.month('2025-03');

    page.last('2025-03-01').reply.next(cashIn('2025-03-10', 5_000));
    page.last('2025-02-01').reply.next(cashIn('2025-02-10', 9_000));
    page.settle();
    expect(page.calendar().events().map((e) => e.date)).toEqual(['2025-03-10']);
  });

  it('mês carregando ou com falha: os totais mostram travessão, nunca R$ 0', () => {
    const page = open(next);
    const totals = () => text(page.host.querySelector('app-financial-calendar'));
    expect(totals()).not.toContain('R$');

    page.asked[0].reply.next(cashIn('2020-01-01', 1));
    page.month('2025-02');
    page.last('2025-02-01').reply.next(cashIn('2025-02-10', 9_000));
    page.settle();
    expect(page.calendar().totalsPending()).toBe(false);
    page.month('2025-03');
    expect(page.calendar().totalsPending()).toBe(true);
    expect(totals()).not.toContain('R$');
    page.last('2025-03-01').reply.error(new Error('500'));
    page.settle();
    expect(page.calendar().totalsPending()).toBe(true);
  });

  it('primeira carga falhou: anéis, rankings e ofensores dizem a falha, não "sem dados"', () => {
    const page = open(next);
    for (const a of page.asked) a.reply.error(new Error('500'));
    page.settle();
    expect(text(page.host)).not.toMatch(/Sem dados no período|Sem multas no período/);
    for (const card of page.host.querySelectorAll('app-ranking-card, app-ring-legend-card, app-offenders-card')) {
      expect(text(card)).toContain('Não foi possível carregar.');
    }
  });

  it('período sem nada continua dizendo que não há dados', () => {
    const page = open(next);
    const empty = answer(0, { byVehicle: [] });
    empty.topOffenders = { vehicles: [], drivers: [] };
    for (const a of page.asked) a.reply.next(empty);
    page.settle();
    expect(text(page.host)).toContain('Sem dados no período.');
    expect(text(page.host.querySelector('app-offenders-card'))).toContain('Sem multas no período.');
    expect(text(page.host)).not.toContain('Não foi possível carregar.');
  });
});

describe('Dashboard: foto, ofensores e margem no visual novo', () => {
  it('a busca das fotos é dona da própria falha: 5xx não abre aviso e o carro desenhado fica', () => {
    const page = open(true);
    for (const a of page.asked) a.reply.next(answer(100));
    page.settle();
    const photos = TestBed.inject(HttpTestingController).expectOne(
      (r) => r.url.endsWith('/vehicles') && r.params.get('includePhoto') === 'true',
    );
    expect(photos.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    photos.flush({}, { status: 503, statusText: 'x' });
    page.settle();
    expect(page.host.querySelectorAll('[data-rank-bars] app-vehicle-thumb')).toHaveLength(1);
  });

  it('a soma dos ofensores diz que é só da lista', () => {
    const page = open(true);
    for (const a of page.asked) a.reply.next(answer(100));
    page.settle();
    const sum = () => text(page.host.querySelector('[data-offender-summary]'));
    expect(sum()).toBe('4 multas, R$ 1.290 nos 2 veículos da lista');
    const drivers = Array.from(page.host.querySelectorAll<HTMLElement>('app-offenders-card app-pill-tabs button'));
    drivers.find((b) => text(b) === 'Motoristas')!.click();
    page.settle();
    expect(sum()).toBe('1 multa, R$ 100 no motorista da lista');
  });

  it('margem negativa: selo com o sinal e a conta embaixo; positiva fica como no desenho', () => {
    const page = open(true);
    page.asked.forEach((a) => a.reply.next(answer(100_000, { resultCents: -14_000 })));
    page.settle();
    const card = page.host.querySelector('[data-result-kpi]')!;
    expect(text(card.querySelector('[data-kpi-delta]'))).toMatch(/^Margem −14% ?recebido \+ vendas − despesas$/);
    expect(card.querySelector('[data-kpi-delta] span')!.className).toContain('rounded-full');

    const good = open(true);
    good.asked.forEach((a) => a.reply.next(answer(100_000, { resultCents: 41_000 })));
    good.settle();
    expect(text(good.host.querySelector('[data-result-kpi] [data-kpi-delta]'))).toBe('Margem 41%');
  });
});

/** November answered well with everything the board draws. */
function november(): DashboardSummaryDto {
  return {
    ...answer(100_000, {
      byDriver: [{ id: 'd1', label: 'Carla', revenueCents: 100 }],
      saleRevenueCents: 7_700,
      overdueChargesCents: 55_500,
      overdueRateBp: 940,
    }),
    distributions: { rentalsByStatus: [{ status: 'ACTIVE', count: 9 }], vehiclesByStatus: [{ status: 'RENTED', count: 9 }] },
    overview: {
      monthlyResult: [{ month: '2025-11', revenueCents: 100_000, costCents: 0, profitCents: 100_000, costBreakdown: {} }],
      costByCategory: [{ category: 'FINANCING', amountCents: 40_000, shareBp: 0 }],
    },
  } as unknown as DashboardSummaryDto;
}

/** The blocks whose numbers are of the chosen period. */
const PERIOD_CARDS = ['app-ranking-card', 'app-offenders-card', '[data-money-section]'];

function novemberThen(next: boolean) {
  const page = open(next);
  page.period('2025-11-01', '2025-11-30');
  page.last('2025-11-01').reply.next(november());
  page.settle();
  const kpi = (name: string) => text(page.host.querySelector(`[data-${name}]`));
  /** The four numbers of the period; Ocupação and Em atraso are about now. */
  const kpis = () => ['billed-card', 'received-card', 'expenses-kpi', 'result-kpi'].map(kpi).join(' ');
  const cards =() => PERIOD_CARDS.flatMap((s) => Array.from(page.host.querySelectorAll(s))).map(text);
  const retry = () => {
    page.host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    page.settle();
  };
  return { ...page, cards, kpi, kpis, retry };
}

describe('Dashboard no visual novo: o número é sempre do período escolhido', () => {
  it('falha depois de um período bom: nada do período anterior fica na tela', () => {
    const page = novemberThen(true);
    expect(page.kpis()).toMatch(/1\.000/);
    page.period('2025-12-01', '2025-12-31');
    page.last('2025-12-01').reply.error(new Error('500'));
    page.settle();

    expect(page.kpis()).not.toMatch(/\d/);
    expect(page.cards()).toHaveLength(4);
    for (const card of page.cards()) expect(card).toContain('Não foi possível carregar.');
    expect(page.host.querySelector('[data-sale-revenue-card]')).toBeNull();
    expect(text(page.host.querySelector('[role="alert"]'))).toContain('Tentar novamente');
    // What is about today, not about the period, is still true and stays.
    expect(text(page.host.querySelector('[data-distributions]'))).toContain('Alugados');
    expect(page.host.querySelector('app-monthly-result-chart')).not.toBeNull();
  });

  it('enquanto o período novo carrega, os números do anterior já saíram', () => {
    const page = novemberThen(true);
    page.period('2025-12-01', '2025-12-31');
    expect(page.kpis()).not.toMatch(/\d/);
    expect(page.host.querySelectorAll('[data-ranking-skeleton]')).toHaveLength(2);
    expect(page.host.querySelector('[data-money-skeleton]')).not.toBeNull();
    expect(page.host.querySelector('[role="alert"]')).toBeNull();
  });

  it('"Tentar novamente" pede o MESMO período; carregando não volta o número antigo e a resposta entra', () => {
    const page = novemberThen(true);
    page.period('2025-12-01', '2025-12-31');
    page.last('2025-12-01').reply.error(new Error('500'));
    page.settle();
    const before = page.asked.length;
    page.retry();
    expect(page.asked).toHaveLength(before + 1);
    expect(page.asked.at(-1)).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
    expect(page.kpis()).not.toMatch(/\d/);
    page.last('2025-12-01').reply.next(answer(200_000));
    page.settle();
    expect(page.kpis()).toMatch(/2\.000/);
    expect(page.host.querySelector('[role="alert"]')).toBeNull();
  });

  it('troca de período com outro carregando: a resposta atrasada não entra, nem depois da falha', () => {
    const page = novemberThen(true);
    page.period('2025-10-01', '2025-10-31');
    page.period('2025-12-01', '2025-12-31');
    page.last('2025-10-01').reply.next(answer(300_000));
    page.settle();
    expect(page.kpis()).not.toMatch(/\d/);
    page.last('2025-12-01').reply.error(new Error('500'));
    page.last('2025-10-01').reply.next(answer(300_000));
    page.settle();
    expect(page.kpis()).not.toMatch(/\d/);
    expect(page.host.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('voltar ao período bom depois da falha pede de novo e mostra os números dele', () => {
    const page = novemberThen(true);
    page.period('2025-12-01', '2025-12-31');
    page.last('2025-12-01').reply.error(new Error('500'));
    page.period('2025-11-01', '2025-11-30');
    page.last('2025-11-01').reply.next(november());
    page.settle();
    expect(page.kpis()).toMatch(/1\.000/);
  });

  it('primeira carga falhou: os seis números mostram travessão', () => {
    const page = open(true);
    for (const a of page.asked) a.reply.error(new Error('500'));
    page.settle();
    expect(text(page.host.querySelector('[data-kpi-grid]')).match(/—/g)).toHaveLength(6);
  });
});

describe.each([
  { look: 'visual novo', next: true },
  { look: 'visual de hoje', next: false },
])('Dashboard: Ocupação e Em atraso são de agora, não do período ($look)', ({ next }) => {
  it('ficam com o último valor bom ao trocar de período e quando ele falha; o % do período sai', () => {
    const page = novemberThen(next);
    const stay = () => {
      expect(page.kpi('occupancy-card')).toContain('50%');
      expect(page.kpi('overdue-kpi')).toMatch(/555/);
    };
    expect(page.kpi('overdue-kpi')).toContain('9,4% do faturado');
    page.period('2025-12-01', '2025-12-31');
    stay();
    page.last('2025-12-01').reply.error(new Error('500'));
    page.settle();
    stay();
    expect(page.kpi('overdue-kpi')).not.toContain('do faturado');
  });
});

describe('Dashboard no visual de hoje: período que falhou', () => {
  function failedDecember() {
    const page = novemberThen(false);
    page.period('2025-12-01', '2025-12-31');
    page.last('2025-12-01').reply.error(new Error('500'));
    page.settle();
    return page;
  }

  it('carregando segue como sempre: números na tela, sem esqueleto', () => {
    const page = novemberThen(false);
    page.period('2025-12-01', '2025-12-31');
    expect(page.kpis()).toMatch(/1\.000/);
    expect(page.kpi('overdue-kpi')).toContain('9,4% do faturado');
    expect(page.host.querySelector('.animate-pulse')).toBeNull();
  });

  it('falhou: travessão nos números, e custos, rankings e ofensores dizem a falha', () => {
    const page = failedDecember();
    expect(page.kpis()).not.toMatch(/\d/);
    expect(page.kpis().match(/—/g)).toHaveLength(4);
    expect(page.cards()).toHaveLength(4);
    for (const card of page.cards()) expect(card).toContain('Não foi possível carregar.');
    expect(page.host.querySelector('[data-sale-revenue-card]')).toBeNull();
    expect(text(page.host.querySelector('[data-distributions]'))).toContain('Alugados');
    expect(page.host.querySelector('app-monthly-result-chart')).not.toBeNull();
  });

  it('tentando de novo: o número antigo não volta, nem esqueleto; a resposta entra', () => {
    const page = failedDecember();
    page.retry();
    expect(page.kpis()).not.toMatch(/\d/);
    expect(page.host.querySelector('.animate-pulse')).toBeNull();
    page.last('2025-12-01').reply.next(answer(200_000));
    page.settle();
    expect(page.kpis()).toMatch(/2\.000/);
  });

  it('primeira carga falhou: travessão, nunca vazio, e nenhum cartão novo', () => {
    const page = open(false);
    for (const a of page.asked) a.reply.error(new Error('500'));
    page.settle();
    expect(text(page.host.querySelector('[data-kpi-grid]')).match(/—/g)).toHaveLength(6);
    expect(page.host.querySelector('[data-money-section]')).toBeNull();
  });

  it('o "Tentar novamente" da página pede também o mês do calendário que falhou', () => {
    const page = failedDecember();
    page.month('2025-03');
    page.last('2025-03-01').reply.error(new Error('500'));
    page.settle();
    const before = page.asked.length;
    page.retry();
    expect(page.asked.slice(before).map((a) => a.from).sort()).toEqual(['2025-03-01', '2025-12-01']);
  });
});

describe('Dashboard no visual novo: mês do calendário que falhou', () => {
  const notice = (host: HTMLElement) => host.querySelector('[data-calendar-failed]');
  function failedMarch(next = true) {
    const page = novemberThen(next);
    page.month('2025-03');
    page.last('2025-03-01').reply.error(new Error('500'));
    page.settle();
    return page;
  }

  it('"Tentar de novo" pede o mesmo mês outra vez e o mês entra', () => {
    const page = failedMarch();
    const before = page.asked.length;
    notice(page.host)!.querySelector<HTMLButtonElement>('[data-load-retry]')!.click();
    page.settle();
    expect(page.asked).toHaveLength(before + 1);
    expect(page.asked.at(-1)).toMatchObject({ from: '2025-03-01', to: '2025-03-31' });
    expect(notice(page.host)).toBeNull();
    expect(page.calendar().totalsPending()).toBe(true);
    page.last('2025-03-01').reply.next(cashIn('2025-03-10', 5_000));
    page.settle();
    expect(page.calendar().events().map((e) => e.date)).toEqual(['2025-03-10']);
    expect(page.calendar().totalsPending()).toBe(false);
  });

  it('falhou de novo: o aviso volta; mudar de mês tira o aviso', () => {
    const page = failedMarch();
    notice(page.host)!.querySelector<HTMLButtonElement>('[data-load-retry]')!.click();
    page.last('2025-03-01').reply.error(new Error('500'));
    page.settle();
    expect(notice(page.host)).not.toBeNull();
    page.month('2025-04');
    expect(notice(page.host)).toBeNull();
  });

  it('o "Tentar novamente" da página pede também o mês que falhou, e só ele', () => {
    const page = failedMarch();
    page.period('2025-12-01', '2025-12-31');
    page.last('2025-12-01').reply.error(new Error('500'));
    page.settle();
    let before = page.asked.length;
    page.retry();
    expect(page.asked.slice(before).map((a) => a.from).sort()).toEqual(['2025-03-01', '2025-12-01']);

    page.last('2025-03-01').reply.next(cashIn('2025-03-10', 5_000));
    page.last('2025-12-01').reply.error(new Error('500'));
    page.settle();
    before = page.asked.length;
    page.retry();
    expect(page.asked.slice(before).map((a) => a.from)).toEqual(['2025-12-01']);
  });

  it('visual de hoje: sem aviso novo no calendário', () => {
    expect(notice(failedMarch(false).host)).toBeNull();
  });
});
