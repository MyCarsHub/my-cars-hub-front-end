import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { STAFF_SETS, signInOwner, signInStaff } from '../services/staff-access.testing';
import { LOOKS, lookProviders } from '../services/ui-next.testing';
import { FineAppealResultSheet } from './fines/detail/fine-appeal-result-sheet';
import { FineLookupUsageSheet } from './fines/lookup/fine-lookup-usage-sheet';
import { openScreen } from './team-screens.testing';

/**
 * The owner may change what a person does while the page is open: what the page offers follows the
 * access of now, not the one of when it opened.
 */

function openSheet(sheet: Type<unknown>, inputs: Record<string, unknown>, next: boolean): HTMLElement {
  TestBed.configureTestingModule({
    providers: [
      ...lookProviders(next),
      provideNoopAnimations(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(sheet);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return document.body;
}

afterEach(() => {
  TestBed.resetTestingModule();
  sessionStorage.clear();
});

describe.each(LOOKS)('an access that changes with the page open, $look', ({ next }) => {
  it('inspections: the schedule of the fleet leaves with the role', async () => {
    const { el } = await openScreen('/vistorias', 'MANAGER', { newLook: next });
    expect(el.querySelector('app-inspection-schedules-block')).not.toBeNull();
    signInStaff(STAFF_SETS.Administrativo);
    TestBed.tick();
    expect(el.querySelector('app-inspection-schedules-block')).toBeNull();
  });

  it('incidents: the order by cost leaves with the expenses', async () => {
    const { el } = await openScreen('/sinistros', STAFF_SETS.Financeiro, { newLook: next });
    // The new look keeps the order inside the sheet of filters.
    [...el.querySelectorAll('button')].find((b) => /^Filtros/.test(b.textContent?.trim() ?? ''))?.click();
    TestBed.tick();
    const byCost = () =>
      [...document.body.querySelectorAll('option')].filter((option) => /cust/i.test(option.textContent ?? ''));
    expect(byCost().length).toBeGreaterThan(0);
    signInStaff(STAFF_SETS.Oficina);
    TestBed.tick();
    expect(byCost()).toEqual([]);
  });

  it('answer of an appeal: accepting is open to who starts to change expenses', () => {
    signInStaff(STAFF_SETS.Administrativo);
    const fine = { id: 'f1', plate: 'TST1A11' };
    const appeal = { id: 'a1', fineId: 'f1', filedDate: '2026-12-01', instance: 'DEFESA_PREVIA' };
    const el = openSheet(FineAppealResultSheet, { fine, appeal }, next);
    const why = 'Quem pode mexer em gastos registra essa resposta.';
    expect(el.textContent).toContain(why);
    signInStaff(STAFF_SETS.Financeiro);
    TestBed.tick();
    expect(el.textContent).not.toContain(why);
  });

  it('month of the lookups: the link to the subscription leaves with the role', () => {
    signInOwner();
    const usage = { month: '2026-12', manualSpentCents: 536, manualCapCents: 5000, manualUnitPriceCents: 536 };
    const el = openSheet(FineLookupUsageSheet, { usage }, next);
    expect(el.querySelector('[data-usage-billing]')).not.toBeNull();
    signInStaff(STAFF_SETS.Financeiro);
    TestBed.tick();
    expect(el.querySelector('[data-usage-billing]')).toBeNull();
  });
});
