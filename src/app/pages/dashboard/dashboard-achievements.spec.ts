import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DashboardHome } from './dashboard-home';
import { BillingAccessService } from '../../services/billing-access.service';
import { DashboardService } from '../../services/dashboard.service';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import { ImpersonationService } from '../../services/impersonation.service';
import { SessionService } from '../../services/session.service';
import type { DashboardSummaryDto } from '../../types/dashboard.types';
import type { CompanyAchievements } from '../../types/achievements.types';
import { environment } from '../../../environments/environment';
import { markFeaturesChanged } from '../../services/features-session';
import { VEHICLE_LOOKUPS } from '../vehicles/vehicle-lookups.flags';
import { ChecklistSheetStore } from '../../components/achievements/checklist-sheet.store';

const URL = `${environment.apiUrl}/companies/me/achievements`;

/**
 * Empresa nova: só a conta (passo 1, posto pela tela) feita, passo 2 agora, Nível 1. Asaas e
 * dados da empresa são lembretes "Quando puder" (pedido do dono, 07/12), fora da barra.
 */
function starter(overrides: Partial<CompanyAchievements> = {}): CompanyAchievements {
  return {
    level: {
      code: 'STARTER',
      name: 'Locadora iniciante',
      next: { code: 'ACTIVE', name: 'Locadora ativa', missingSeals: ['FIRST_RENTAL'] },
    },
    checklist: {
      steps: [
        { code: 'FIRST_VEHICLE', done: false },
        { code: 'FIRST_DRIVER', done: false },
        { code: 'FIRST_RENTAL', done: false },
      ],
      completed: false,
    },
    reminders: [
      { code: 'AUTO_CHARGE', done: false },
      { code: 'COMPANY_PROFILE', done: false },
    ],
    seals: [
      { code: 'FIRST_VEHICLE', earned: false, earnedAt: null, progress: null },
      { code: 'AUTO_CHARGE', earned: false, earnedAt: null, progress: null },
      { code: 'FIRST_RENTAL', earned: false, earnedAt: null, progress: null },
      { code: 'TEN_RENTALS', earned: false, earnedAt: null, progress: { current: 0, target: 10 } },
      { code: 'INSPECTIONS_ON_TIME', earned: false, earnedAt: null, progress: { current: 0, target: 30 } },
      { code: 'MONTH_NO_OVERDUE', earned: false, earnedAt: null, progress: null },
    ],
    ...overrides,
  };
}

const SUMMARY = {
  period: { from: '2026-12-01', to: '2026-12-31' },
  alerts: {
    openFines: { count: 0, amountCents: 0 },
    openMaintenances: { count: 0 },
    expiringCnh30d: { count: 0 },
    expiringLicensing30d: { count: 0 },
    reservedRentals: { count: 0 },
    paidFinesInPeriod: { count: 0, amountCents: 0 },
  },
  fleet: {
    vehiclesTotal: 0,
    vehicleLimit: 3,
    driversActive: 0,
    driversTotal: 0,
    rentedNow: 0,
    reservedNow: 0,
    utilizationPct: 0,
  },
  finance: {
    revenueCents: 0,
    receivedCents: 0,
    expensesCents: 0,
    saleRevenueCents: 0,
    resultCents: 0,
    maintenanceExpenseCents: 0,
    fineExpenseCents: 0,
    pendingChargesCents: 0,
    overdueChargesCents: 0,
    previousRevenueCents: 0,
    previousReceivedCents: 0,
    revenueDaily: [],
    byVehicle: [],
    byDriver: [],
    monthlyBilling: [],
    cashflow: [],
  },
  charges: { byStatus: [], ticketMedioCents: 0, completedRentalsCount: 0, ticketMedioLast6Months: [] },
  distributions: { rentalsByStatus: [], vehiclesByStatus: [] },
  topOffenders: { vehicles: [], drivers: [] },
} as unknown as DashboardSummaryDto;

describe('DashboardHome — selos e "Próximo passo" (canvas de 07/12; opção A de 08/12)', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function render(opts: {
    flag: boolean;
    role?: string;
    hasVehicles?: boolean;
    plateLookup?: boolean;
    next?: boolean;
    /** `history.state` na chegada (o "Ver os 4 passos" põe a marca da folha). */
    state?: Record<string, unknown>;
  }) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DashboardHome],
      providers: [
        provideRouter([]),
        ...lookProviders(opts.next ?? false),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: DashboardService,
          useValue: {
            loadOverview: vi.fn().mockReturnValue(of(SUMMARY)),
            loadCashAccumulation: vi.fn().mockReturnValue(of(null)),
          },
        },
        { provide: BillingAccessService, useValue: { status: signal(null) } },
        {
          provide: FleetActivationService,
          useValue: { hasVehicles: vi.fn().mockReturnValue(of(opts.hasVehicles ?? false)) },
        },
        { provide: FeatureFlagsService, useValue: { companyAchievements: () => opts.flag } },
        {
          provide: VEHICLE_LOOKUPS,
          useValue: { fipeCatalog: false, plateLookup: opts.plateLookup ?? false },
        },
        { provide: ImpersonationService, useValue: { active: signal(false) } },
        {
          provide: SessionService,
          useValue: {
            getItem: (key: string) =>
              key === 'features' && opts.flag ? JSON.stringify(['COMPANY_ACHIEVEMENTS']) : null,
            isPlatformAdmin: () => false,
            getCompanyRoleFromToken: () => opts.role ?? 'OWNER',
            getCompanyIdFromToken: () => 'company-1',
          },
        },
      ],
    });
    const location = TestBed.inject(Location);
    vi.spyOn(location, 'getState').mockReturnValue(opts.state ?? null);
    const replaceState = vi.spyOn(location, 'replaceState').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(DashboardHome);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    return { fixture, host: fixture.nativeElement as HTMLElement, http, replaceState };
  }

  it('chave desligada: nada novo, nenhum GET, e o lembrete de frota vazia continua', () => {
    const { host, http } = render({ flag: false });
    http.expectNone(URL);
    expect(host.querySelector('[data-dashboard-achievements]')).toBeNull();
    expect(host.querySelector('[data-activation-reminder]')).not.toBeNull();
  });

  it('chave ligada, empresa nova: nada acima dos números; o nível ganha "Próximo passo" do carro', () => {
    const { fixture, host, http } = render({ flag: true });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();

    const block = host.querySelector('[data-dashboard-achievements]');
    expect(block).not.toBeNull();
    expect(host.querySelector('[data-activation-reminder]')).toBeNull();

    // Opção A (08/12): o "Comece por aqui" e o "Quando puder" saem do topo; o bloco vem depois
    // dos números.
    const kpis = host.querySelector('[data-kpi-grid]')!;
    expect(kpis.compareDocumentPosition(block!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.textContent).not.toContain('Comece por aqui');
    expect(host.querySelector('[data-reminders]')).toBeNull();
    expect(host.querySelector('app-step-progress')).toBeNull();

    // a linha do próximo passo mora no cartão do nível (e é a âncora da dica do Dashboard)
    const step = host.querySelector('[data-company-level] [data-checklist]')!;
    expect(step).not.toBeNull();
    expect(step.querySelector('.nx')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Próximo passo: Cadastrar o 1º carro',
    );
    const cta = step.querySelector<HTMLAnchorElement>('[data-next-step]')!;
    expect(cta.classList).toContain('pr');
    expect(cta.getAttribute('href')).toBe('/veiculos/novo?ativacao=1');
    expect(cta.textContent!.trim()).toBe('Cadastrar carro');
    const open = step.querySelector<HTMLButtonElement>('[data-open-steps]')!;
    expect(open.tagName).toBe('BUTTON');
    expect(open.textContent!.trim()).toBe('Ver os passos');
    expect(open.getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('"Ver os passos" abre a folha dos passos', () => {
    const { fixture, host, http } = render({ flag: true });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    const store = TestBed.inject(ChecklistSheetStore);
    expect(store.isOpen()).toBe(false);
    host.querySelector<HTMLButtonElement>('[data-open-steps]')!.click();
    expect(store.isOpen()).toBe(true);
    store.close();
  });

  it('chegou pelo "Ver os 4 passos": abre a folha uma vez e apaga a marca', () => {
    const { fixture, http, replaceState } = render({
      flag: true,
      state: { openChecklistSheet: true, navigationId: 3 },
    });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    const store = TestBed.inject(ChecklistSheetStore);
    expect(store.isOpen()).toBe(true);
    // a marca sai do history.state (o resto fica): não reabre no Voltar nem na recarga
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState.mock.calls[0][2]).toEqual({ navigationId: 3 });
    store.close();
  });

  it('com a marca e o GET falho: a marca sai mesmo assim (não reabre num Voltar depois)', () => {
    const { fixture, host, http, replaceState } = render({
      flag: true,
      state: { openChecklistSheet: true, navigationId: 4 },
    });
    http.expectOne(URL).flush({ message: 'x' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(host.querySelector('[data-dashboard-achievements]')).toBeNull();
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState.mock.calls[0][2]).toEqual({ navigationId: 4 });
    expect(TestBed.inject(ChecklistSheetStore).isOpen()).toBe(false);
  });

  it('com a marca e a chave desligada: a marca sai, nada abre', () => {
    const { replaceState } = render({ flag: false, state: { openChecklistSheet: true } });
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState.mock.calls[0][2]).toEqual({});
    expect(TestBed.inject(ChecklistSheetStore).isOpen()).toBe(false);
  });

  it('sem a marca, a folha não abre sozinha', () => {
    const { fixture, http, replaceState } = render({ flag: true, state: { navigationId: 2 } });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    expect(TestBed.inject(ChecklistSheetStore).isOpen()).toBe(false);
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('com a marca e os 4 passos feitos: só apaga a marca, nada abre', () => {
    const { fixture, http, replaceState } = render({
      flag: true,
      hasVehicles: true,
      state: { openChecklistSheet: true },
    });
    const data = starter();
    data.checklist = { steps: data.checklist.steps.map((s) => ({ ...s, done: true })), completed: true };
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    expect(TestBed.inject(ChecklistSheetStore).isOpen()).toBe(false);
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState.mock.calls[0][2]).toEqual({});
  });

  it('carro feito: "Próximo passo: Cadastrar o 1º motorista", com o botão do motorista', () => {
    const { fixture, host, http } = render({ flag: true });
    const data = starter();
    data.checklist.steps[0] = { code: 'FIRST_VEHICLE', done: true };
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    const step = host.querySelector('[data-checklist]')!;
    expect(step.textContent!.replace(/\s+/g, ' ')).toContain(
      'Próximo passo: Cadastrar o 1º motorista',
    );
    const cta = step.querySelector('[data-next-step]')!;
    expect(cta.getAttribute('href')).toBe('/motoristas/novo?ativacao=1');
    expect(cta.textContent!.trim()).toBe('Cadastrar motorista');
  });

  it('motorista feito também: "Próximo passo: Criar o 1º aluguel"', () => {
    const { fixture, host, http } = render({ flag: true });
    const data = starter();
    data.checklist.steps[0] = { code: 'FIRST_VEHICLE', done: true };
    data.checklist.steps[1] = { code: 'FIRST_DRIVER', done: true };
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    const step = host.querySelector('[data-checklist]')!;
    expect(step.textContent!.replace(/\s+/g, ' ')).toContain('Próximo passo: Criar o 1º aluguel');
    expect(step.querySelector('[data-next-step]')!.getAttribute('href')).toBe('/alugueis/novo?ativacao=1');
  });

  it('nível e faixa de selos logo abaixo, com o que falta para o próximo nível', () => {
    const { fixture, host, http } = render({ flag: true });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();

    const level = host.querySelector('[data-company-level]')!;
    expect(level.textContent).toContain('Locadora iniciante');
    expect(level.textContent).toContain('Nível 1 de 3');
    expect(level.querySelector('[data-next-level]')!.textContent!.replace(/\s+/g, ' ')).toContain(
      'Próximo nível: Locadora ativa. Falta o 1º aluguel.',
    );

    const strip = host.querySelector('[data-seal-strip]')!;
    expect(strip.textContent).toContain('0 de 6');
    expect(strip.querySelectorAll('app-seal')).toHaveLength(6);
    expect(strip.querySelectorAll('li.off')).toHaveLength(6);
    const seeAll = strip.querySelector('a')!;
    expect(seeAll.getAttribute('href')).toBe('/configuracoes#selos');
  });

  it('checklist concluído: some o "Próximo passo", ficam nível e selos', () => {
    const { fixture, host, http } = render({ flag: true, hasVehicles: true });
    const data = starter();
    data.checklist = { steps: data.checklist.steps.map((s) => ({ ...s, done: true })), completed: true };
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    expect(host.querySelector('[data-checklist]')).toBeNull();
    expect(host.querySelector('[data-open-steps]')).toBeNull();
    expect(host.querySelector('[data-company-level]')).not.toBeNull();
    expect(host.querySelector('[data-seal-strip]')).not.toBeNull();
  });

  it('4 passos feitos: os lembretes "Quando puder" pendentes ficam no cartão do nível, com o link da folha', () => {
    const { fixture, host, http } = render({ flag: true, hasVehicles: true });
    const data = starter();
    data.checklist = { steps: data.checklist.steps.map((s) => ({ ...s, done: true })), completed: true };
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    const rows = host.querySelector('[data-company-level] [data-reminders]')!;
    expect(rows).not.toBeNull();
    const asaas = rows.querySelector('[data-reminder="AUTO_CHARGE"]')!;
    expect(asaas.querySelector('b')!.textContent).toBe('Ligar a cobrança automática (Asaas)');
    expect(asaas.textContent).toContain('O motorista paga sozinho e você não precisa cobrar.');
    expect(asaas.getAttribute('href')).toBe('/configuracoes/integracoes/asaas');
    const profile = rows.querySelector('[data-reminder="COMPANY_PROFILE"]')!;
    expect(profile.querySelector('b')!.textContent).toBe('Completar os dados da empresa');
    expect(profile.getAttribute('href')).toBe('/configuracoes');
    // a linha de atalho de sempre
    expect(asaas.classList).toContain('ck-lr');
    expect(host.querySelector('[data-checklist]')).toBeNull();
  });

  it('4 passos feitos, gerente: só o lembrete do Asaas', () => {
    const { fixture, host, http } = render({ flag: true, hasVehicles: true, role: 'MANAGER' });
    const data = starter();
    data.checklist = { steps: data.checklist.steps.map((s) => ({ ...s, done: true })), completed: true };
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    expect(host.querySelector('[data-reminder="AUTO_CHARGE"]')).not.toBeNull();
    expect(host.querySelector('[data-reminder="COMPANY_PROFILE"]')).toBeNull();
  });

  it('4 passos feitos e nenhum lembrete pendente: o cartão não mostra nada a mais', () => {
    const { fixture, host, http } = render({ flag: true, hasVehicles: true });
    const data = starter();
    data.checklist = { steps: data.checklist.steps.map((s) => ({ ...s, done: true })), completed: true };
    data.reminders = [
      { code: 'AUTO_CHARGE', done: true },
      { code: 'COMPANY_PROFILE', done: true },
    ];
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    expect(host.querySelector('[data-reminders]')).toBeNull();
    expect(host.querySelector('[data-company-level] a')).toBeNull();
  });

  it('GET falho: esconde tudo em silêncio e o lembrete volta', () => {
    const { fixture, host, http } = render({ flag: true });
    http.expectOne(URL).flush({ message: 'x' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(host.querySelector('[data-dashboard-achievements]')).toBeNull();
    expect(host.querySelector('[data-activation-reminder]')).not.toBeNull();
    expect(host.querySelector('[data-kpi-grid]')).not.toBeNull();
  });

  it('a chave que liga depois (troca de empresa relê features) monta o bloco sem recarregar', () => {
    const opts = { flag: false };
    const { fixture, host, http } = render(opts);
    http.expectNone(URL);
    expect(host.querySelector('[data-dashboard-achievements]')).toBeNull();

    opts.flag = true;
    markFeaturesChanged();
    fixture.detectChanges();
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    expect(host.querySelector('[data-checklist]')).not.toBeNull();
  });

  it('chave ligada: o lembrete de frota vazia espera a resposta dos selos (não pisca)', () => {
    const { fixture, host, http } = render({ flag: true });
    // fleet check já respondeu "sem carro", mas os selos ainda não
    expect(host.querySelector('[data-activation-reminder]')).toBeNull();
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    expect(host.querySelector('[data-activation-reminder]')).toBeNull();
    expect(host.querySelector('[data-checklist]')).not.toBeNull();
  });

  it('faixa de selos: fora do Tab quando cabe (computador), no Tab quando rola (celular)', () => {
    const { fixture, host, http } = render({ flag: true });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    const strip = host.querySelector<HTMLElement>('[data-seal-strip] ul')!;
    expect(strip.hasAttribute('tabindex')).toBe(false);

    Object.defineProperty(strip, 'scrollWidth', { configurable: true, value: 480 });
    Object.defineProperty(strip, 'clientWidth', { configurable: true, value: 358 });
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(strip.getAttribute('tabindex')).toBe('0');
  });

  it.each(LOOKS)('$look: só o visual novo guarda o lugar dos selos; a falha não deixa buraco', ({ next }) => {
    const { fixture, host, http } = render({ flag: true, next });
    const held = () => host.querySelector('[data-achievements-pending]') !== null;
    expect(held()).toBe(next);
    // O aviso "Busca de multas desligada" lê a situação dela, só no visual novo.
    const lookup = http.match((r) => r.url.endsWith('/companies/current/fine-lookup-settings'));
    expect(lookup).toHaveLength(next ? 1 : 0);
    // "Vencem hoje" também.
    expect(http.match((r) => r.url.endsWith('/charges/due'))).toHaveLength(next ? 1 : 0);
    http.expectOne(URL).flush(null, { status: 500, statusText: 'erro' });
    fixture.detectChanges();
    expect(held()).toBe(false);
  });

  it('motorista não vê nem consulta', () => {
    const { host, http } = render({ flag: true, role: 'DRIVER' });
    http.expectNone(URL);
    expect(host.querySelector('[data-dashboard-achievements]')).toBeNull();
  });
});
