import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal } from '@angular/core';
import { NEVER, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanySettings } from './company-settings';
import { CompanyService } from '../../services/company.service';
import { SessionService } from '../../services/session.service';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import { AsaasIntegrationService } from './integrations/asaas-integration.service';
import { environment } from '../../../environments/environment';
import type { CompanyAchievements } from '../../types/achievements.types';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { OwnerStatementEmailService } from '../../services/owner-statement-email.service';

const URL = `${environment.apiUrl}/companies/me/achievements`;

/** Prancha `SelosConfigCel`: empresa no Nível 1, só "Primeiro carro" conquistado. */
const STARTER: CompanyAchievements = {
  level: {
    code: 'STARTER',
    name: 'Locadora iniciante',
    next: { code: 'ACTIVE', name: 'Locadora ativa', missingSeals: ['AUTO_CHARGE'] },
  },
  checklist: { steps: [], completed: false },
  reminders: [],
  seals: [
    { code: 'FIRST_VEHICLE', earned: true, earnedAt: '2026-12-01T10:00:00Z', progress: null },
    { code: 'AUTO_CHARGE', earned: false, earnedAt: null, progress: null },
    { code: 'FIRST_RENTAL', earned: false, earnedAt: null, progress: null },
    { code: 'TEN_RENTALS', earned: false, earnedAt: null, progress: { current: 0, target: 10 } },
    { code: 'INSPECTIONS_ON_TIME', earned: false, earnedAt: null, progress: { current: 0, target: 30 } },
    { code: 'MONTH_NO_OVERDUE', earned: false, earnedAt: null, progress: null },
  ],
};

/** Tudo o que a página pede, menos o roteador (cada bloco monta o seu). */
function pageProviders(listed: boolean) {
  return [
    provideHttpClient(),
    provideHttpClientTesting(),
    ApiErrorService,
    {
      provide: CompanyService,
      useValue: { getInfoCompany: vi.fn().mockReturnValue(of(null)), updateCompany: vi.fn() },
    },
    {
      provide: AsaasIntegrationService,
      useValue: { status: signal(null), loadQuietly: vi.fn() },
    },
    { provide: FeatureFlagsService, useValue: { companyAchievements: signal(true) } },
    { provide: OwnerPayoutPeriodsService, useValue: { reminder: () => NEVER } },
    { provide: OwnerStatementEmailService, useValue: { settings: () => NEVER } },
    {
      provide: SessionService,
      useValue: {
        getItem: (key: string) =>
          key === 'features' && listed ? JSON.stringify(['COMPANY_ACHIEVEMENTS']) : null,
        setItem: vi.fn(),
        getCompanyRoleFromToken: () => 'MANAGER',
        getCompanyIdFromToken: () => 'c-1',
      },
    },
    {
      provide: NotificationService,
      useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), push: vi.fn() },
    },
  ];
}

describe('CompanySettings — seção Selos (canvas de 07/12)', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function render(listed: boolean) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [CompanySettings],
      providers: [provideRouter([]), ...pageProviders(listed)],
    });
    const fixture = TestBed.createComponent(CompanySettings);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
  }

  it('chave desligada: a página fica como antes, sem a seção e sem GET', () => {
    const { host, http } = render(false);
    http.expectNone(URL);
    expect(host.querySelector('app-company-seals')).toBeNull();
  });

  it('chave ligada: último card, com nível, níveis, selos com o que falta e o selo do motorista', () => {
    const { fixture, host, http } = render(true);
    http.expectOne(URL).flush(STARTER);
    fixture.detectChanges();

    const section = host.querySelector('[data-company-seals]')!;
    expect(section).not.toBeNull();
    expect(section.textContent).toContain('Selos');

    // Canvas 08/12: Selos é o último card da coluna, no mesmo `rc-card` dos outros. (Este
    // render é MANAGER, sem os cards do OWNER; a ordem completa está em company-settings.spec.)
    const titles = Array.from(host.querySelectorAll('.rc-card h2.rc-ch')).map((h) => h.textContent!.trim());
    expect(titles).toEqual(['Integrações', 'Frota', 'Selos']);
    expect(host.querySelector('.rc-page')!.lastElementChild!.tagName).toBe('APP-COMPANY-SEALS');
    expect(section.classList).toContain('rc-card');
    expect(host.querySelector('app-company-seals')!.classList).not.toContain('hidden');

    expect(section.querySelector('[data-company-level]')!.textContent).toContain('Nível 1 de 3');

    const levels = Array.from(section.querySelectorAll('[data-levels] li'));
    expect(levels.map((li) => li.querySelector('app-status-chip')!.textContent!.trim())).toEqual([
      'Conquistado',
      'Falta',
      'Falta',
    ]);
    // Nível 2 = 1º aluguel (o Asaas deixou de ser obrigatório, pedido do dono 07/12)
    expect(levels[1].textContent).toContain('Nível 2 · Locadora ativa');
    expect(levels[1].querySelector('.sr-tx > span')!.textContent).toBe('1º aluguel.');
    expect(levels[2].textContent).toContain('10 aluguéis, Vistorias em dia e Mês sem atraso.');

    const seals = section.querySelector('[data-seals]')!;
    expect(seals.textContent).toContain('Selos de conquista · 1 de 6');
    expect(seals.querySelector('[data-seal="AUTO_CHARGE"] em')!.textContent).toBe(
      'Falta conectar o Asaas.',
    );
    expect(
      seals.querySelector('[data-seal="TEN_RENTALS"] .bar')!.getAttribute('aria-label'),
    ).toBe('0 de 10 aluguéis');
    expect(
      seals.querySelector('[data-seal="INSPECTIONS_ON_TIME"] .bar')!.getAttribute('aria-label'),
    ).toBe('0 de 30 dias');
    expect(seals.querySelector('[data-seal="MONTH_NO_OVERDUE"] em')!.textContent).toBe(
      'Falta fechar um mês sem cobrança atrasada.',
    );
    expect(seals.querySelector('[data-seal="FIRST_VEHICLE"] app-status-chip')!.textContent!.trim()).toBe(
      'Conquistado',
    );

    const driver = section.querySelector('[data-driver-seal]')!;
    expect(driver.textContent).toContain('Aparece no painel do motorista a partir do Nível 2.');
    expect(driver.querySelector('svg')!.getAttribute('aria-label')).toBe(
      'Locadora verificada MyCarsHub, ainda não liberado',
    );
  });

  it('GET falho: a seção não aparece e o resto da página segue', () => {
    const { fixture, host, http } = render(true);
    http.expectOne(URL).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(host.querySelector('[data-company-seals]')).toBeNull();
    // O host vazio fica `display: none` e não soma o gap da coluna no fim da página.
    expect(host.querySelector('app-company-seals')!.classList).toContain('hidden');
    expect(host.textContent).toContain('Integrações');
  });
});

/**
 * "Ver os selos" (cartão de caminho completo) e "Ver todos" (Dashboard) abrem
 * `/configuracoes#selos`: a página abre e rola até a seção Selos assim que ela tem dado.
 */
describe('CompanySettings — /configuracoes#selos rola até a seção Selos', () => {
  const scrolled: HTMLElement[] = [];

  beforeEach(() => {
    scrolled.length = 0;
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this);
    };
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
  });

  async function open(url: string) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'configuracoes', component: CompanySettings }]),
        ...pageProviders(true),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    TestBed.inject(HttpTestingController).expectOne(URL).flush(STARTER);
    harness.detectChanges();
    TestBed.tick();
    return harness.routeNativeElement as HTMLElement;
  }

  it('com #selos: rola até a seção (id="selos"), uma vez', async () => {
    const host = await open('/configuracoes#selos');
    const section = host.querySelector('#selos');
    expect(section?.querySelector('[data-company-seals]')).not.toBeNull();
    expect(scrolled).toEqual([section]);
  });

  it('sem fragmento: a página abre no topo, sem rolar', async () => {
    await open('/configuracoes');
    expect(scrolled).toEqual([]);
  });
});
