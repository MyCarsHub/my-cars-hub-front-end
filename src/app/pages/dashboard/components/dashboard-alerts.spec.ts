import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { SessionService } from '../../../services/session.service';
import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import type { DashboardSummaryDto } from '../../../types/dashboard.types';
import { lookupSettings } from '../../fines/lookup/fine-lookup.testing';
import { DashboardAlerts } from './dashboard-alerts';

describe('DashboardAlerts: o lugar dos avisos enquanto o resumo não chega', () => {
  function held(next: boolean, inputs: { pending: boolean; isOperator: boolean }): boolean {
    TestBed.configureTestingModule({ providers: [provideRouter([]), ...lookProviders(next)] });
    const fixture = TestBed.createComponent(DashboardAlerts);
    fixture.componentRef.setInput('summary', null);
    fixture.componentRef.setInput('isOperator', inputs.isOperator);
    fixture.componentRef.setInput('pending', inputs.pending);
    fixture.detectChanges();
    return !!(fixture.nativeElement as HTMLElement).querySelector('[data-alerts-pending]');
  }

  it.each(LOOKS)('$look: só o visual novo guarda a linha', ({ next }) => {
    expect(held(next, { pending: true, isOperator: true })).toBe(next);
  });

  it('sem nada pendente, ou para o motorista, não fica buraco', () => {
    expect(held(true, { pending: false, isOperator: true })).toBe(false);
    TestBed.resetTestingModule();
    expect(held(true, { pending: true, isOperator: false })).toBe(false);
  });
});

describe('DashboardAlerts: a busca de multas desligada', () => {
  const none = { count: 0, amountCents: 0 };
  const summary = {
    alerts: {
      openFines: none, openMaintenances: none, expiringCnh30d: none, expiringLicensing30d: none, reservedRentals: none,
    },
  } as unknown as DashboardSummaryDto;
  const OFF = lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE' });

  function chip(next: boolean, role: string, settings = OFF) {
    const get = vi.fn(() => of(settings));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...lookProviders(next),
        { provide: FineLookupSettingsService, useValue: { get } },
        { provide: SessionService, useValue: { getCompanyRoleFromToken: () => role, getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(DashboardAlerts);
    fixture.componentRef.setInput('summary', summary);
    fixture.componentRef.setInput('isOperator', true);
    fixture.detectChanges();
    return { get, el: (fixture.nativeElement as HTMLElement).querySelector('[data-lookup-chip]') };
  }
  afterEach(() => TestBed.resetTestingModule());

  it('o dono que pode ligar vê o aviso, sem número, mesmo sem outro aviso', () => {
    expect(chip(true, 'OWNER').el!.textContent!.trim()).toBe('Busca de multas desligada');
  });

  it.each([
    ['ligada', true, 'OWNER', lookupSettings(), 1],
    ['gerente', true, 'MANAGER', OFF, 0],
    ['visual de hoje', false, 'OWNER', OFF, 0],
  ])('%s: não aparece', (_n, next, role, settings, reads) => {
    const { el, get } = chip(next, role, settings);
    expect(el).toBeNull();
    expect(get).toHaveBeenCalledTimes(reads);
  });
});
