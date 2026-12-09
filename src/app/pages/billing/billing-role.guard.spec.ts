import { TestBed } from '@angular/core/testing';
import { RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { billingRoleGuard } from './billing-role.guard';
import { isRoleGuard } from '../../services/role.guard';
import { SessionService } from '../../services/session.service';

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
}

/** `/billing/**` is the OWNER's, except the return of an added company's checkout. */
describe('billingRoleGuard', () => {
  function run(role: string, url: string): boolean | UrlTree {
    sessionStorage.setItem('token', jwt({ companyId: 'co-1', role, exp: 4_000_000_000 }));
    return TestBed.runInInjectionContext(
      () => billingRoleGuard(null as never, { url } as RouterStateSnapshot) as boolean | UrlTree,
    );
  }

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([]), SessionService] });
  });
  afterEach(() => sessionStorage.clear());

  it('a MANAGER comes back from an added company checkout (company=<id>) to /billing/success', () => {
    expect(run('MANAGER', '/billing/success?plan=PRO_MONTHLY_STRIPE&company=co-new')).toBe(true);
  });

  it('a MANAGER without company=<id> is still kept out of /billing/success and /billing', () => {
    expect(run('MANAGER', '/billing/success?plan=PRO_MONTHLY_STRIPE')).not.toBe(true);
    expect(run('MANAGER', '/billing?company=co-new')).not.toBe(true);
  });

  it('a DRIVER never passes, not even with company=<id>', () => {
    expect(run('DRIVER', '/billing/success?plan=PRO_MONTHLY_STRIPE&company=co-new')).not.toBe(true);
  });

  it('the OWNER passes everywhere under /billing', () => {
    expect(run('OWNER', '/billing')).toBe(true);
    expect(run('OWNER', '/billing/success?plan=PRO_MONTHLY_STRIPE')).toBe(true);
  });

  it('declares OWNER for the nav/guard parity check', () => {
    expect(isRoleGuard(billingRoleGuard)).toBe(true);
    expect(billingRoleGuard.allowedRoles).toEqual(['OWNER']);
  });
});
