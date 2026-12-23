import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FEATURES_SESSION_KEY } from './feature-flags.service';
import { markFeaturesChanged } from './features-session';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';
import { injectRentalInvoicesEnabled, rentalInvoicesGuard } from './rental-invoices-gate';

describe('rental-invoices-gate', () => {
  beforeEach(() => {
    sessionStorage.clear();
    markFeaturesChanged();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => sessionStorage.clear());

  const guard = () =>
    TestBed.runInInjectionContext(() =>
      rentalInvoicesGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  function features(...list: string[]): void {
    sessionStorage.setItem(FEATURES_SESSION_KEY, JSON.stringify(list));
    markFeaturesChanged();
  }

  it('as duas chaves juntas abrem a rota', () => {
    features('RENTAL_INVOICES', 'NEW_INTERFACE');
    expect(guard()).toBe(true);
  });

  it.each([[[]], [['RENTAL_INVOICES']], [['NEW_INTERFACE']]])(
    'com só %j a rota volta ao Dashboard',
    (list) => {
      features(...list);
      const answer = guard();
      expect(answer).toBeInstanceOf(UrlTree);
      expect(String(answer)).toBe('/dashboard');
    },
  );

  it('na sessão de suporte nunca abre, mesmo com as chaves', () => {
    sessionStorage.setItem(
      IMPERSONATION_STATE_KEY,
      JSON.stringify({ sessionId: 's', companyId: 'c', expiresAt: '2999-01-01T00:00:00Z' }),
    );
    features('RENTAL_INVOICES', 'NEW_INTERFACE');
    expect(guard()).not.toBe(true);
  });

  it('acompanha a lista que chega depois', () => {
    const on = TestBed.runInInjectionContext(injectRentalInvoicesEnabled);
    expect(on()).toBe(false);
    features('RENTAL_INVOICES', 'NEW_INTERFACE');
    expect(on()).toBe(true);
  });
});
