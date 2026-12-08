import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DashboardHome } from './dashboard-home';
import { BillingAccessService } from '../../services/billing-access.service';
import { DashboardService } from '../../services/dashboard.service';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import { SessionService } from '../../services/session.service';
import type { DashboardSummaryDto } from '../../types/dashboard.types';
import type { CompanyAchievements } from '../../types/achievements.types';
import { environment } from '../../../environments/environment';
import { markFeaturesChanged } from '../../services/features-session';
import { VEHICLE_LOOKUPS } from '../vehicles/vehicle-lookups.flags';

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

describe('DashboardHome — selos e "Comece por aqui" (canvas de 07/12)', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function render(opts: {
    flag: boolean;
    role?: string;
    hasVehicles?: boolean;
    plateLookup?: boolean;
  }) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DashboardHome],
      providers: [
        provideRouter([]),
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
    const fixture = TestBed.createComponent(DashboardHome);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    return { fixture, host: fixture.nativeElement as HTMLElement, http };
  }

  it('chave desligada: nada novo, nenhum GET, e o lembrete de frota vazia continua', () => {
    const { host, http } = render({ flag: false });
    http.expectNone(URL);
    expect(host.querySelector('[data-dashboard-achievements]')).toBeNull();
    expect(host.querySelector('[data-activation-reminder]')).not.toBeNull();
  });

  it('chave ligada, empresa nova: 4 passos com a conta feita, "Passo 2 de 4", e substitui o lembrete', () => {
    const { fixture, host, http } = render({ flag: true });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();

    const block = host.querySelector('[data-dashboard-achievements]');
    expect(block).not.toBeNull();
    expect(host.querySelector('[data-activation-reminder]')).toBeNull();

    const checklist = block!.querySelector('[data-checklist]')!;
    expect(checklist.textContent).toContain('Comece por aqui');
    expect(checklist.textContent).toContain('Passo 2 de 4');
    expect(checklist.textContent).toContain('25%');
    const bar = checklist.querySelector('app-step-progress')!;
    expect(bar.classList).toContain('rc-evo--list');
    expect(bar.getAttribute('aria-valuetext')).toBe('Passo 2 de 4');
    expect(checklist.textContent).toContain('Quatro passos até o primeiro aluguel.');
    expect(checklist.textContent).not.toContain('Etapa');
    expect(Array.from(bar.querySelectorAll('.rc-evb i')).map((i) => i.className)).toEqual([
      'done',
      'current',
      'todo',
      'todo',
    ]);

    const titles = Array.from(checklist.querySelectorAll('h3')).map((h) => h.textContent!.trim());
    expect(titles).toEqual([
      '1. Criar sua conta',
      '2. Cadastrar o 1º carro',
      '3. Cadastrar o 1º motorista',
      '4. Criar o 1º aluguel',
    ]);

    const account = checklist.querySelector('[data-step="ACCOUNT"]')!;
    expect(account.textContent).toContain('Feito');
    expect(account.textContent).toContain('Seus dados e os da empresa.');
    expect(account.querySelector('a')).toBeNull();

    const car = checklist.querySelector('[data-step="FIRST_VEHICLE"]')!;
    expect(car.textContent).toContain('Agora');
    const cta = car.querySelector('a')!;
    expect(cta.classList).toContain('pr');
    // o formulário simplificado do 1º carro (feat/onboarding-v2-steps)
    expect(cta.getAttribute('href')).toBe('/veiculos/novo?ativacao=1');
    expect(cta.textContent!.trim()).toBe('Cadastrar carro');
    // a dica do motorista só aparece quando ele é o passo atual
    expect(checklist.querySelector('[data-step="FIRST_DRIVER"]')!.textContent).not.toContain(
      'Com o motorista cadastrado',
    );

    expect(
      checklist.querySelector('[data-step="FIRST_DRIVER"] a')!.getAttribute('href'),
    ).toBe('/motoristas/novo');
    const rental = checklist.querySelector('[data-step="FIRST_RENTAL"] a')!;
    expect(rental.getAttribute('href')).toBe('/alugueis/novo');
    expect(rental.classList).not.toContain('pr');
    // o Asaas não é mais passo
    expect(checklist.textContent).not.toContain('Asaas');
  });

  it('carro feito: "Passo 3 de 4", 50%, o motorista é o atual', () => {
    const { fixture, host, http } = render({ flag: true });
    const data = starter();
    data.checklist.steps[0] = { code: 'FIRST_VEHICLE', done: true };
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    const checklist = host.querySelector('[data-checklist]')!;
    expect(checklist.textContent).toContain('Passo 3 de 4');
    expect(checklist.textContent).toContain('50%');
    expect(checklist.querySelector('[data-step="FIRST_VEHICLE"]')!.textContent).toContain('Feito');
    const driver = checklist.querySelector('[data-step="FIRST_DRIVER"]')!;
    expect(driver.textContent).toContain('Agora');
    expect(driver.textContent).toContain('Com o motorista cadastrado, você já cria o aluguel.');
    expect(driver.querySelector('a')!.classList).toContain('pr');
  });

  it('"Quando puder": Asaas e dados da empresa como lembretes, fora da barra, com link', () => {
    const { fixture, host, http } = render({ flag: true });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    const later = host.querySelector('[data-reminders]')!;
    expect(later.textContent).toContain('Quando puder');
    expect(later.textContent).toContain('Não conta nos passos e não trava nada.');
    const asaas = later.querySelector('[data-reminder="AUTO_CHARGE"]')!;
    expect(asaas.querySelector('b')!.textContent).toBe('Ligar a cobrança automática (Asaas)');
    expect(asaas.textContent).toContain('O motorista paga sozinho e você não precisa cobrar.');
    expect(asaas.getAttribute('href')).toBe('/configuracoes/integracoes/asaas');
    const profile = later.querySelector('[data-reminder="COMPANY_PROFILE"]')!;
    expect(profile.querySelector('b')!.textContent).toBe('Completar os dados da empresa');
    expect(profile.textContent).toContain('Aparecem no contrato e nas cobranças.');
    expect(profile.getAttribute('href')).toBe('/configuracoes');
    // a checklist vem antes dos lembretes, e os lembretes antes do nível
    const order = Array.from(
      host.querySelectorAll('[data-checklist], [data-reminders], [data-company-level]'),
    ).map((el) => ['data-checklist', 'data-reminders', 'data-company-level'].find((a) => el.hasAttribute(a)));
    expect(order).toEqual(['data-checklist', 'data-reminders', 'data-company-level']);
  });

  it('gerente não vê "Completar os dados da empresa" (só o dono salva), mas vê o do Asaas', () => {
    const { fixture, host, http } = render({ flag: true, role: 'MANAGER' });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    expect(host.querySelector('[data-reminder="AUTO_CHARGE"]')).not.toBeNull();
    expect(host.querySelector('[data-reminder="COMPANY_PROFILE"]')).toBeNull();
  });

  it('lembrete feito some; todos feitos (ou back-end sem o campo) = sem o bloco', () => {
    const { fixture, host, http } = render({ flag: true });
    const data = starter();
    data.reminders = [
      { code: 'AUTO_CHARGE', done: true },
      { code: 'COMPANY_PROFILE', done: false },
    ];
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    expect(host.querySelector('[data-reminder="AUTO_CHARGE"]')).toBeNull();
    expect(host.querySelector('[data-reminder="COMPANY_PROFILE"]')).not.toBeNull();

    const second = render({ flag: true });
    const old = starter() as Partial<CompanyAchievements>;
    delete old.reminders;
    second.http.expectOne(URL).flush(old);
    second.fixture.detectChanges();
    expect(second.host.querySelector('[data-reminders]')).toBeNull();
    expect(second.host.querySelector('[data-checklist]')).not.toBeNull();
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

  it('checklist concluído: some o "Comece por aqui", ficam nível e selos', () => {
    const { fixture, host, http } = render({ flag: true, hasVehicles: true });
    const data = starter();
    data.checklist = { steps: data.checklist.steps.map((s) => ({ ...s, done: true })), completed: true };
    http.expectOne(URL).flush(data);
    fixture.detectChanges();
    expect(host.querySelector('[data-checklist]')).toBeNull();
    expect(host.querySelector('[data-seal-strip]')).not.toBeNull();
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

  it('busca pela placa desligada (hoje): o passo do carro não promete a placa', () => {
    const { fixture, host, http } = render({ flag: true });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    const car = host.querySelector('[data-step="FIRST_VEHICLE"]')!;
    expect(car.textContent).toContain('Só os dados básicos. O resto fica para depois.');
    expect(car.textContent).not.toContain('placa');
  });

  it('busca pela placa ligada: volta o texto da prancha', () => {
    const { fixture, host, http } = render({ flag: true, plateLookup: true });
    http.expectOne(URL).flush(starter());
    fixture.detectChanges();
    expect(host.querySelector('[data-step="FIRST_VEHICLE"]')!.textContent).toContain(
      'Digite a placa e o resto vem preenchido.',
    );
  });

  it('motorista não vê nem consulta', () => {
    const { host, http } = render({ flag: true, role: 'DRIVER' });
    http.expectNone(URL);
    expect(host.querySelector('[data-dashboard-achievements]')).toBeNull();
  });
});
