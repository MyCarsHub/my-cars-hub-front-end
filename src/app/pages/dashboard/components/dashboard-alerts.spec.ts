import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChargesDueService } from '../../../services/charges-due.service';
import { chargeDue, chargesDue, dueGroup } from '../../../services/charges-due.testing';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { SessionService } from '../../../services/session.service';
import { STAFF_SETS, signInOwner, signInStaff } from '../../../services/staff-access.testing';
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

describe('DashboardAlerts: "vencem hoje"', () => {
  const none = { count: 0, amountCents: 0 };
  const summary = (overdue = 0) =>
    ({
      alerts: {
        openFines: none, openMaintenances: { count: 1 }, expiringCnh30d: none, expiringLicensing30d: none,
        reservedRentals: none, overdueCharges: { count: overdue, amountCents: 1, rentals: 1 },
      },
    }) as unknown as DashboardSummaryDto;
  let read: ReturnType<typeof vi.fn<(group?: string) => Observable<unknown>>>;

  beforeEach(() => {
    signInOwner();
    read = vi.fn(() =>
      of(chargesDue({ dueToday: dueGroup(chargeDue(), chargeDue({ chargeId: 'c2', rentalId: 'r2' })) })),
    );
  });
  afterEach(() => sessionStorage.clear());

  function chips(next = true, isOperator = true, overdue = 2) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...lookProviders(next),
        { provide: ChargesDueService, useValue: { read } },
        { provide: FineLookupSettingsService, useValue: { get: () => of(lookupSettings()) } },
      ],
    });
    const fixture = TestBed.createComponent(DashboardAlerts);
    fixture.componentRef.setInput('summary', summary(overdue));
    fixture.componentRef.setInput('isOperator', isOperator);
    fixture.detectChanges();
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('app-alert-chip')];
  }
  const words = (all: HTMLElement[]) => all.map((c) => [...c.querySelectorAll('button > *')].map((e) => e.textContent!.trim()).join(' '));

  it('sits beside the overdue one and opens the list of today', () => {
    const all = chips();
    expect(words(all)).toEqual(['2 cobranças vencidas', '2 aluguéis vencem hoje', '1 manutenção aberta']);
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    all[1].querySelector('button')!.click();
    expect(go).toHaveBeenCalledWith('/alugueis?vencem=hoje');
    expect(read).toHaveBeenCalledWith('dueToday');
  });

  it('one is singular; none is no chip', () => {
    read.mockReturnValue(of(chargesDue({ dueToday: dueGroup(chargeDue()) })));
    expect(words(chips())).toContain('1 aluguel vence hoje');
    TestBed.resetTestingModule();
    read.mockReturnValue(of(chargesDue()));
    expect(words(chips()).join()).not.toContain('hoje');
  });

  it('no answer from the server: the other alerts stay as they are', () => {
    read.mockReturnValue(throwError(() => new Error('404')));
    expect(words(chips())).toEqual(['2 cobranças vencidas', '1 manutenção aberta']);
  });

  it('the finance person of the team has it too, with the overdue one and nothing else', () => {
    signInStaff(STAFF_SETS.Financeiro);
    expect(words(chips(true, false))).toEqual(['2 cobranças vencidas', '2 aluguéis vencem hoje']);
  });

  it.each([
    ['Oficina', STAFF_SETS.Oficina],
    ['charges without the rentals it opens', { CHARGES: 'VIEW' }],
  ])('%s: nothing asked and no chip, even where the operators have theirs', (_n, permissions) => {
    signInStaff(permissions);
    // `isOperator` on: only the permission holds it back.
    expect(words(chips(true, true)).join()).not.toContain('hoje');
    expect(read).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    expect(chips(true, false)).toEqual([]);
  });

  it('is not asked in the look of before', () => {
    chips(false);
    expect(read).not.toHaveBeenCalled();
  });
});
