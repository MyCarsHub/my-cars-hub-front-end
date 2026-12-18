import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FinesFinderIntegration } from './fines-finder-integration';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationService } from '../../../services/notification.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { SessionService } from '../../../services/session.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import { lookupRun, lookupSettings, lookupUsage } from '../../fines/lookup/fine-lookup.testing';

const plain = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** FEAT-0678 — página do Buscador de multas nas Integrações. */
describe('FinesFinderIntegration', () => {
  let role: string;
  let get: () => Observable<FineLookupSettings>;
  let usage: () => Observable<FineLookupUsage>;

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
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: FineLookupSettingsService, useValue: { get: () => get(), update: vi.fn() } },
        { provide: FineLookupService, useValue: { usage: () => usage() } },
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

  it('título, chip "Ativo" e volta para as Integrações', () => {
    const el = render();
    expect(el.textContent).toContain('Buscador de multas');
    expect(plain(q(el, 'finder-chip')?.textContent)).toBe('Ativo');
    const back = el.querySelector<HTMLAnchorElement>('a[href="/configuracoes/integracoes"]');
    expect(back).not.toBeNull();
  });

  it('nunca diz de onde vêm os dados', () => {
    const text = render().textContent ?? '';
    for (const word of ['Direct Data', 'RENAINF', 'Senatran', 'Detran', 'sistema nacional']) {
      expect(text).not.toContain(word);
    }
  });

  it('três números do mês, com os valores do servidor', () => {
    const el = render();
    expect(el.querySelectorAll('[data-kpi]').length).toBe(3);
    expect(el.querySelector('[data-kpi="lookups"]')?.textContent).toContain('Consultas feitas');
    expect(el.querySelector('[data-kpi="spent"]')?.textContent).toContain('limite');
    expect(el.querySelector('[data-kpi="fines"]')?.textContent).toContain('em dezembro');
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

  it('última busca: data, resultado e custo', () => {
    const el = render();
    expect(plain(q(el, 'finder-last-result')?.textContent)).toBe('2 multas novas');
    expect(plain(q(el, 'finder-last-cost')?.textContent)).toBe('R$ 5,36');
  });

  it('sem busca no mês: o vazio', () => {
    usage = () => of(lookupUsage({ lastRun: null }));
    const el = render();
    expect(q(el, 'finder-last-empty')).not.toBeNull();
  });

  it('desligado pelo dono: chip "Desligado", sem próxima data', () => {
    get = () => of(lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE' }));
    const el = render();
    expect(plain(q(el, 'finder-chip')?.textContent)).toBe('Desligado');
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
