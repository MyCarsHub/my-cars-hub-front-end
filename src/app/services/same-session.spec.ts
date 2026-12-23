import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { whileSameSession } from './same-session';
import { SessionService } from './session.service';

function jwt(claims: Record<string, unknown>): string {
  return `h.${btoa(JSON.stringify(claims)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`;
}

const PERSON = { sub: 'u-1', companyId: 'c-1', exp: 1 };
const SUPPORT = { ...PERSON, impersonation: true, jti: 's-1', exp: 1 };

describe('whileSameSession', () => {
  let session: SessionService;
  let reply: Subject<string>;
  let seen: string[];

  function ask(claims: Record<string, unknown> = PERSON): void {
    session.setToken(jwt(claims));
    whileSameSession(session, () => reply).subscribe({
      next: (value) => seen.push(value),
      error: () => seen.push('error'),
      complete: () => seen.push('complete'),
    });
  }

  function answer(): void {
    reply.next('ok');
    reply.complete();
  }

  beforeEach(() => {
    sessionStorage.clear();
    session = TestBed.inject(SessionService);
    reply = new Subject<string>();
    seen = [];
  });

  afterEach(() => sessionStorage.clear());

  it('keeps the reply when the token was reissued for the same person and company', () => {
    ask();
    session.setToken(jwt({ ...PERSON, exp: 2, driverId: 'd-1' }));
    answer();
    expect(seen).toEqual(['ok', 'complete']);
  });

  it('keeps the reply when the support session was extended', () => {
    ask(SUPPORT);
    session.setToken(jwt({ ...SUPPORT, exp: 2 }));
    answer();
    expect(seen).toEqual(['ok', 'complete']);
  });

  it.each([
    { change: 'another person', from: PERSON, to: { ...PERSON, sub: 'u-2' } },
    { change: 'another company', from: PERSON, to: { ...PERSON, companyId: 'c-2' } },
    { change: 'support in', from: PERSON, to: SUPPORT },
    { change: 'support out', from: SUPPORT, to: PERSON },
    {
      change: 'another support session',
      from: SUPPORT,
      to: { ...SUPPORT, jti: 's-2' },
    },
  ])('drops the reply after $change', ({ from, to }) => {
    ask(from);
    session.setToken(jwt(to));
    answer();
    expect(seen).toEqual(['complete']);
  });

  it('drops the reply after logout', () => {
    ask();
    session.clear();
    answer();
    expect(seen).toEqual(['complete']);
  });

  it('drops the reply when the same person signed out and in again', () => {
    ask();
    session.clear();
    session.setToken(jwt(PERSON));
    answer();
    expect(seen).toEqual(['complete']);
  });

  it('passes the error of the session that asked', () => {
    ask();
    reply.error(new Error('500'));
    expect(seen).toEqual(['error']);
  });

  it('drops a late error when another session took over', () => {
    ask();
    session.setToken(jwt({ ...PERSON, sub: 'u-2' }));
    reply.error(new Error('500'));
    expect(seen).toEqual(['complete']);
  });

  it('keeps the error when nobody is signed in: the 401 that ended this session', () => {
    ask();
    session.clear();
    reply.error(new Error('401'));
    expect(seen).toEqual(['error']);
  });

  it('reads the session on subscribe, not when the stream is built', () => {
    session.setToken(jwt(PERSON));
    const built = whileSameSession(session, () => reply);
    session.setToken(jwt({ ...PERSON, companyId: 'c-2' }));
    built.subscribe((value) => seen.push(value));
    answer();
    expect(seen).toEqual(['ok']);
  });
});
