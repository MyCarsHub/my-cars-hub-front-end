import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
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
