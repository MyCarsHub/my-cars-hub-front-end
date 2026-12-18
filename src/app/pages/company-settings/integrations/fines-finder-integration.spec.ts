import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subject, of, throwError } from 'rxjs';
import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import { FinesFinderIntegration } from './fines-finder-integration';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationService } from '../../../services/notification.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { SessionService } from '../../../services/session.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import type {
  FineLookupHistoryPage,
  FineLookupStats,
  FineLookupStatsPeriod,
} from '../../../types/fine-lookup-stats.types';
import { lookupRun, lookupSettings, lookupUsage } from '../../fines/lookup/fine-lookup.testing';

function stats(period: FineLookupStatsPeriod = 'MONTH'): FineLookupStats {
  return {
    period,
    from: period === 'ALL' ? null : '2026-12-01',
    lookups: { total: 29, scheduled: 23, oneOff: 6, billedCents: 1450 },
    fines: { count: 7, amountCents: 153119, points: 31, vehicles: 4, open: 4 },
    months: [
      { month: '2026-12', lookups: 29, scheduled: 23, oneOff: 6, billedCents: 1450, finesFound: 7 },
      { month: '2026-11', lookups: 29, scheduled: 22, oneOff: 7, billedCents: 2030, finesFound: 4 },
    ],
  };
}

const HISTORY: FineLookupHistoryPage = {
  page: 0,
  size: 10,
  total: 2,
  content: [
    {
      kind: 'ONE_OFF', day: '2026-12-14', finishedAt: '2026-12-14T13:00:00Z', runId: 'r-1',
      vehicleId: 'v-1', plate: 'RTA2C81', brand: 'Chevrolet', model: 'Onix 1.0', lookups: 1,
      failed: 0, outcome: 'COMPLETED', finesFound: 2, billedCents: 290,
    },
    {
      kind: 'SCHEDULED', day: '2026-12-02', finishedAt: null, runId: null, vehicleId: null,
      plate: null, brand: null, model: null, lookups: 23, failed: 0, outcome: null,
      finesFound: 3, billedCents: null,
    },
  ],
};

const plain = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** FEAT-0678 — página do Buscador de multas nas Integrações. */
describe('FinesFinderIntegration', () => {
  let role: string;
  let get: () => Observable<FineLookupSettings>;
  let usage: () => Observable<FineLookupUsage>;
  let statsFn: Mock<(period: FineLookupStatsPeriod) => Observable<FineLookupStats>>;
  let historyFn: Mock<(page: number, size: number) => Observable<FineLookupHistoryPage>>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    role = 'OWNER';
    get = () => of(lookupSettings({ dayOfMonth: 2, nextRunDate: '2027-01-02' }));
    usage = () =>
      of(
        lookupUsage({
          lookups: 29,
          newFines: 7,
          manualSpentCents: 1450,
          lastRun: lookupRun({ date: '2026-12-14', billedCents: 536, finesCreated: 2 }),
        }),
      );
    statsFn = vi.fn((period: FineLookupStatsPeriod) => of(stats(period)));
    historyFn = vi.fn(() => of(HISTORY));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: FineLookupSettingsService, useValue: { get: () => get(), update: vi.fn() } },
        {
          provide: FineLookupService,
          useValue: {
            usage: () => usage(),
            stats: (p: FineLookupStatsPeriod) => statsFn(p),
            history: (page: number, size: number) => historyFn(page, size),
          },
        },
        {
          provide: SessionService,
          useValue: { getCompanyRoleFromToken: () => role, getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
        },
        { provide: ImpersonationService, useValue: { active: signal(false) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: NotificationFeedService, useValue: { refreshUnreadCount: vi.fn(() => of({ count: 0 })) } },
      ],
    });
  });

  function render() {
    const fixture = TestBed.createComponent(FinesFinderIntegration);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('título, chip "Ativa" e volta para as Integrações', () => {
    const el = render();
    expect(el.textContent).toContain('Buscador de multas');
    expect(plain(q(el, 'finder-chip')?.textContent)).toBe('Ativa');
    const back = el.querySelector<HTMLAnchorElement>('a[href="/configuracoes/integracoes"]');
    expect(back).not.toBeNull();
  });

  it('nunca diz de onde vêm os dados', () => {
    const text = render().textContent ?? '';
    for (const word of ['Direct Data', 'RENAINF', 'Senatran', 'Detran', 'sistema nacional']) {
      expect(text).not.toContain(word);
    }
  });

  it('cinco números do período, com os valores do servidor', () => {
    const el = render();
    expect(statsFn).toHaveBeenCalledWith('MONTH');
    expect(el.querySelectorAll('[data-kpi]').length).toBe(5);
    expect(plain(el.querySelector('[data-kpi="lookups"]')?.textContent)).toContain('23 automáticas · 6 avulsas');
    // O total cobrado é o número grande; o limite fica ao lado do gasto das avulsas (usage).
    expect(el.querySelector('[data-kpi="spent"] [data-kpi-value]')).not.toBeNull();
    expect(plain(el.querySelector('[data-kpi="spent"]')?.textContent)).toContain(
      'Avulsas: R$ 14,50 de R$ 50,00',
    );
    expect(plain(el.querySelector('[data-kpi="fines"]')?.textContent)).toContain('em 4 carros');
    expect(plain(el.querySelector('[data-kpi="amount"]')?.textContent)).toContain('4 ainda em aberto');
    expect(el.querySelector('[data-kpi="points"]')).not.toBeNull();
  });

  it('trocar o período pede de novo só as estatísticas; o limite do mês sai', () => {
    const fixture = TestBed.createComponent(FinesFinderIntegration);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    q(el, 'finder-period-QUARTER')?.click();
    fixture.detectChanges();
    expect(statsFn).toHaveBeenLastCalledWith('QUARTER');
    expect(historyFn).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-kpi="spent"]')?.textContent).not.toContain('Avulsas:');
    expect(plain(q(el, 'finder-months')?.textContent)).toContain('últimos 3 meses');
  });

  it('por mês: do mais antigo ao atual, gasto como o servidor mandou', () => {
    const el = render();
    const rows = el.querySelectorAll('[data-testid="finder-month"]');
    expect(rows.length).toBe(2);
    expect(plain(rows[0].textContent)).toContain('Nov');
    expect(plain(rows[1].querySelector('[data-testid="finder-month-spent"]')?.textContent)).toBe('R$ 14,50');
  });

  it('últimas buscas: avulsa por carro e a automática agrupada', () => {
    const el = render();
    expect(historyFn).toHaveBeenCalledWith(0, 10);
    const rows = el.querySelectorAll('[data-testid="finder-run"]');
    expect(rows.length).toBe(2);
    expect(plain(rows[0].textContent)).toContain('RTA2C81');
    expect(plain(rows[0].querySelector('[data-testid="finder-run-cost"]')?.textContent)).toBe('R$ 2,90');
    expect(plain(rows[1].textContent)).toContain('Busca automática');
    expect(plain(rows[1].querySelector('[data-testid="finder-run-cost"]')?.textContent)).toBe('Não cobrada');
  });

  it('números do período: erro com "Tentar de novo", que lê outra vez', () => {
    let calls = 0;
    statsFn = vi.fn(
      (p: FineLookupStatsPeriod): Observable<FineLookupStats> =>
        ++calls === 1 ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(stats(p)),
    );
    const fixture = TestBed.createComponent(FinesFinderIntegration);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(plain(q(el, 'finder-kpis-error')?.textContent)).toContain(
      'Não foi possível carregar os números do período.',
    );
    q(el, 'finder-kpis-retry')?.click();
    fixture.detectChanges();
    expect(statsFn).toHaveBeenCalledTimes(2);
    expect(q(el, 'finder-kpis-error')).toBeNull();
    expect(plain(el.querySelector('[data-kpi="lookups"]')?.textContent)).toContain('23 automáticas');
  });

  it('pontos: cartão neutro, sem tom de perigo', () => {
    const el = render();
    expect(el.querySelector('[data-kpi="points"] [data-kpi-value]')?.className).not.toMatch(/rose/);
  });

  it('últimas buscas: "Tentar de novo" cancela a leitura anterior; a resposta velha não sobrescreve', () => {
    const first = new Subject<FineLookupHistoryPage>();
    const second = new Subject<FineLookupHistoryPage>();
    let calls = 0;
    historyFn = vi.fn((): Observable<FineLookupHistoryPage> => (++calls === 1 ? first : second));
    const fixture = TestBed.createComponent(FinesFinderIntegration);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    // Uma segunda leitura começa antes da primeira responder (o "Tentar de novo" da página).
    (fixture.componentInstance as unknown as { st: { loadHistory(): void } }).st.loadHistory();
    expect(first.observed).toBe(false);
    second.next(HISTORY);
    first.next({ ...HISTORY, content: [] });
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="finder-run"]').length).toBe(2);
  });

  it('últimas buscas e por mês: vazio', () => {
    historyFn = vi.fn(() => of({ ...HISTORY, content: [], total: 0 }));
    statsFn = vi.fn((p: FineLookupStatsPeriod) => of({ ...stats(p), months: [] }));
    const el = render();
    expect(q(el, 'finder-runs-empty')).not.toBeNull();
    expect(q(el, 'finder-months-empty')).not.toBeNull();
  });

  it('últimas buscas e por mês: lendo', () => {
    historyFn = vi.fn(() => new Observable<FineLookupHistoryPage>());
    statsFn = vi.fn(() => new Observable<FineLookupStats>());
    const el = render();
    expect(q(el, 'finder-runs-loading')).not.toBeNull();
    expect(q(el, 'finder-months-loading')).not.toBeNull();
  });

  it('últimas buscas e por mês: erro com "Tentar de novo" de cada cartão', () => {
    let calls = 0;
    historyFn = vi.fn((): Observable<FineLookupHistoryPage> => (++calls === 1 ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(HISTORY)));
    statsFn = vi.fn((): Observable<FineLookupStats> => throwError(() => new HttpErrorResponse({ status: 500 })));
    const fixture = TestBed.createComponent(FinesFinderIntegration);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(q(el, 'finder-months-error')).not.toBeNull();
    q(el, 'finder-runs-retry')?.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="finder-run"]').length).toBe(2);
    q(el, 'finder-months-retry')?.click();
    expect(statsFn).toHaveBeenCalledTimes(2);
  });

  it('configuração: plano, próxima data e os botões do dono', () => {
    const el = render();
    expect(plain(q(el, 'finder-plan')?.textContent)).toBe('Mensal, todo dia 2');
    expect(plain(q(el, 'finder-next')?.textContent)).toBe('02/01');
    expect(plain(q(el, 'finder-edit')?.textContent)).toBe('Editar');
    expect(plain(q(el, 'finder-now')?.textContent)).toBe('Buscar agora');
    expect(q(el, 'finder-view')).toBeNull();
  });

  it('gerente: "Ver" no lugar de "Editar"', () => {
    role = 'MANAGER';
    const el = render();
    expect(q(el, 'finder-edit')).toBeNull();
    expect(plain(q(el, 'finder-view')?.textContent)).toBe('Ver');
    expect(el.textContent).toContain('Só o dono muda o limite');
  });

  it('"Editar" abre a folha de configuração que já existe', () => {
    const fixture = TestBed.createComponent(FinesFinderIntegration);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-fine-lookup-sheet')).toBeNull();
    q(el, 'finder-edit')?.click();
    fixture.detectChanges();
    expect(el.querySelector('app-fine-lookup-sheet')).not.toBeNull();
  });

  it('sem frequência: chip "Sem busca automática", sem próxima data (o mesmo do cartão de Multas)', () => {
    get = () => of(lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE', nextRunDate: null }));
    const el = render();
    expect(plain(q(el, 'finder-chip')?.textContent)).toBe('Sem busca automática');
    expect(q(el, 'finder-next')).toBeNull();
  });

  it('busca desligada na plataforma: aviso no lugar dos números', () => {
    get = () => of(lookupSettings({ lookupEnabled: false }));
    const el = render();
    expect(q(el, 'finder-disabled')).not.toBeNull();
    expect(q(el, 'finder-kpis')).toBeNull();
    expect(q(el, 'finder-chip')).toBeNull();
  });

  it('carregando: esqueleto', () => {
    get = () => new Observable<FineLookupSettings>();
    const el = render();
    expect(q(el, 'finder-loading')).not.toBeNull();
  });

  it('falha ao ler: erro com "Tentar de novo", que lê outra vez', () => {
    let calls = 0;
    get = () => {
      calls++;
      return calls === 1
        ? throwError(() => new HttpErrorResponse({ status: 500 }))
        : of(lookupSettings());
    };
    const fixture = TestBed.createComponent(FinesFinderIntegration);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(q(el, 'finder-error')).not.toBeNull();
    q(el, 'finder-retry')?.click();
    fixture.detectChanges();
    expect(calls).toBe(2);
    expect(q(el, 'finder-kpis')).not.toBeNull();
  });

  it('carros sem RENAVAM com ids: botão "completar"', () => {
    get = () => of({ ...lookupSettings(), vehiclesWithoutRenavam: 2, vehicleIdsWithoutRenavam: ['v-2', 'v-3'] });
    const el = render();
    expect(plain(q(el, 'finder-renavam')?.textContent)).toBe('2 carros sem RENAVAM: completar');
    expect(q(el, 'finder-renavam')?.tagName).toBe('BUTTON');
  });

  it('carros sem RENAVAM sem os ids: só o texto, sem "completar" (como no cartão da página Multas)', () => {
    get = () => of({ ...lookupSettings(), vehiclesWithoutRenavam: 2, vehicleIdsWithoutRenavam: [] });
    const el = render();
    expect(plain(q(el, 'finder-renavam')?.textContent)).toBe('2 carros sem RENAVAM');
    expect(q(el, 'finder-renavam')?.tagName).toBe('P');
  });
});
