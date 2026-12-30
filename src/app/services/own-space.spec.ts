import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { signInDriver } from './own-space.testing';
import { inOwnSpace, ownSpaceGuard, writeKinds } from './own-space';
import { SessionService } from './session.service';

/** The driver of a rental company and the one with his own car carry the same role in the token. */
describe('inOwnSpace', () => {
  function answer(kind: 'RENTAL' | 'PERSONAL' | undefined, role = 'DRIVER'): boolean {
    TestBed.configureTestingModule({});
    signInDriver(TestBed.inject(SessionService), { kind, role });
    return inOwnSpace(TestBed.inject(SessionService));
  }

  it('is true only for a driver whose current space is his own', () => {
    expect(answer('PERSONAL')).toBe(true);
  });

  it('is false for the driver invited by a rental company, also in an old session without the kind', () => {
    expect(answer('RENTAL')).toBe(false);
    TestBed.resetTestingModule();
    expect(answer(undefined)).toBe(false);
  });

  it('is false for the owner of a company', () => {
    expect(answer('PERSONAL', 'OWNER')).toBe(false);
  });

  it('reads the company of the token, not the last one in the list', () => {
    TestBed.configureTestingModule({});
    const session = TestBed.inject(SessionService);
    signInDriver(session, { kind: 'RENTAL' });
    session.setItem(
      'userCompanies',
      JSON.stringify([
        { companyId: 'c1', companyName: 'Locadora', role: 'DRIVER', kind: 'RENTAL' },
        { companyId: 'c2', companyName: 'Diego', role: 'DRIVER', kind: 'PERSONAL' },
      ]),
    );
    expect(inOwnSpace(session)).toBe(false);
  });
});

describe('writeKinds', () => {
  it('fills the kind of a list kept from before it existed, and leaves the rest as it was', () => {
    TestBed.configureTestingModule({});
    const session = TestBed.inject(SessionService);
    signInDriver(session);
    const mine = { companyId: 'c1', companyName: 'Outro nome', role: 'DRIVER' } as const;
    expect(writeKinds(session, [{ ...mine }])).toBe(false);
    expect(writeKinds(session, [{ ...mine, kind: 'PERSONAL' }])).toBe(true);
    expect(JSON.parse(session.getItem('userCompanies')!)).toEqual([
      { companyId: 'c1', companyName: 'Diego Exemplo', role: 'DRIVER', kind: 'PERSONAL' },
    ]);
    expect(writeKinds(session, [{ ...mine, kind: 'PERSONAL' }])).toBe(false);
    session.setItem('userCompanies', '{broken');
    expect(writeKinds(session, [{ ...mine, kind: 'PERSONAL' }])).toBe(false);
  });
});

describe('ownSpaceGuard', () => {
  function go(kind: 'RENTAL' | 'PERSONAL') {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    signInDriver(TestBed.inject(SessionService), { kind });
    return TestBed.runInInjectionContext(() =>
      ownSpaceGuard({} as never, { url: '/meu-carro' } as never),
    );
  }

  it('lets the owner-driver in', () => {
    expect(go('PERSONAL')).toBe(true);
  });

  it('sends the invited driver to his panel', () => {
    const result = go('RENTAL') as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toBe('/meu-painel');
  });
});
