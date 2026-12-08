import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, HttpHandlerFn, HttpRequest } from '@angular/common/http';
import { Router, RouterStateSnapshot, Routes, UrlTree, provideRouter } from '@angular/router';
import { EMPTY, catchError, lastValueFrom, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../app.routes';
import { ApiErrorService } from './api-error.service';
import { DriverIdentityRecoveryService } from './driver-identity-recovery.service';
import { errorInterceptor } from './error.interceptor';
import { ImpersonationService } from './impersonation.service';
import { NotificationService } from './notification.service';
import { isRoleGuard } from './role.guard';
import { SessionService } from './session.service';

/**
 * Incident 2026-12-08 ("Fkm login loop"): a customer whose PC clock/timezone was off by an hour
 * or more logged in and landed on `/login` again, forever. The front compared the JWT `exp`
 * (server clock, 1 h validity, no `iat`) with `Date.now()` (customer clock): a token issued a
 * second ago looked expired, the role became `null`, and `roleGuard` sent the user to `/login`
 * without a single HTTP call.
 *
 * The contract now: the token getters never decide expiry by the local clock; the SERVER does,
 * with 401 `TOKEN_EXPIRED`, which `error.interceptor.ts` turns into a logout.
 *
 * Every test freezes ONLY `Date` (no timer faking) at a local clock 3 h AHEAD of or 3 h BEHIND
 * the token's issue time. The token itself is valid on the server: issued at ISSUED_AT, expires
 * one hour later.
 */
const ISSUED_AT_MS = Date.parse('2026-12-08T23:25:00Z');
const EXP_S = Math.floor(ISSUED_AT_MS / 1000) + 3600;
const HOUR_MS = 3_600_000;

const SKEWS: ReadonlyArray<{ label: string; localNowMs: number }> = [
  { label: 'relógio local 3 h ADIANTADO', localNowMs: ISSUED_AT_MS + 3 * HOUR_MS },
  { label: 'relógio local 3 h ATRASADO', localNowMs: ISSUED_AT_MS - 3 * HOUR_MS },
];

function encode(value: Record<string, unknown>): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(value))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function jwt(payload: Record<string, unknown>): string {
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ exp: EXP_S, ...payload })}.sig`;
}

/** The `canActivate` of `path` and of every ancestor (including `canActivateChild`). */
function guardsFor(target: string): unknown[] {
  const found: unknown[][] = [];
  const walk = (rs: Routes, prefix: string, inherited: readonly unknown[]): void => {
    for (const r of rs) {
      const full = [prefix, r.path].filter((p) => p !== undefined && p !== '').join('/');
      const own = [...inherited, ...(r.canActivate ?? [])];
      if (`/${full}` === target) found.push(own);
      if (r.children) walk(r.children, full, [...inherited, ...(r.canActivateChild ?? [])]);
    }
  };
  walk(routes, '', []);
  expect(found.length, `rota ${target} não encontrada na árvore`).toBeGreaterThan(0);
  return found[0];
}

describe('Relógio do cliente errado não derruba a sessão (incidente 2026-12-08)', () => {
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  for (const { label, localNowMs } of SKEWS) {
    describe(label, () => {
      beforeEach(() => {
        sessionStorage.clear();
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(localNowMs);
      });

      describe('SessionService lê os claims de um token bem formado', () => {
        beforeEach(() => {
          TestBed.resetTestingModule();
          TestBed.configureTestingModule({ providers: [SessionService] });
        });

        it('o papel na empresa continua sendo lido', () => {
          sessionStorage.setItem('token', jwt({ role: 'OWNER', companyId: 'co-1' }));
          expect(TestBed.inject(SessionService).getCompanyRoleFromToken()).toBe('OWNER');
        });

        it('a empresa, o papel de plataforma e a identidade também', () => {
          sessionStorage.setItem(
            'token',
            jwt({ sub: 'u-1', email: 'dono@fkm.com', companyId: 'co-1', system_role: 'PLATFORM_ADMIN' }),
          );
          const session = TestBed.inject(SessionService);
          expect(session.getCompanyIdFromToken()).toBe('co-1');
          expect(session.isPlatformAdmin()).toBe(true);
          expect(session.getIdentityFromToken()?.id).toBe('u-1');
          expect(session.getEmailFromToken()).toBe('dono@fkm.com');
        });
      });

      describe('roleGuard da árvore real deixa o dono passar', () => {
        beforeEach(() => {
          TestBed.resetTestingModule();
          TestBed.configureTestingModule({
            providers: [provideRouter([]), SessionService, NotificationService],
          });
          sessionStorage.setItem('token', jwt({ role: 'OWNER', companyId: 'co-1' }));
        });

        for (const path of ['/dashboard', '/veiculos']) {
          it(`${path} abre`, () => {
            const roleGuards = guardsFor(path).filter(isRoleGuard);
            expect(roleGuards.length, `${path} deveria ter roleGuard`).toBeGreaterThan(0);
            for (const guard of roleGuards) {
              const result = TestBed.runInInjectionContext(() =>
                guard({} as never, { url: path } as RouterStateSnapshot),
              );
              const where =
                result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result;
              expect(where).toBe(true);
            }
          });
        }
      });
    });
  }

  describe('o vencimento de verdade é do servidor: 401 TOKEN_EXPIRED continua deslogando', () => {
    const navigate = vi.fn();

    beforeEach(() => {
      sessionStorage.clear();
      navigate.mockReset();
      // Relógio local ATRASADO: localmente o token "ainda vale", e mesmo assim o 401 do servidor manda.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(ISSUED_AT_MS - 3 * HOUR_MS);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          SessionService,
          { provide: Router, useValue: { navigate, url: '/dashboard' } },
          { provide: ApiErrorService, useValue: { scheduleSafetyNet: vi.fn(), claim: vi.fn() } },
          { provide: ImpersonationService, useValue: { active: () => false, expire: vi.fn() } },
          { provide: DriverIdentityRecoveryService, useValue: { reissueToken: () => of('x') } },
          {
            provide: NotificationService,
            useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn(), push: vi.fn() },
          },
        ],
      });
    });

    it('limpa a sessão e vai para /login', async () => {
      sessionStorage.setItem('token', jwt({ role: 'OWNER', companyId: 'co-1' }));
      const session = TestBed.inject(SessionService);
      expect(session.getCompanyRoleFromToken()).toBe('OWNER');

      const req = new HttpRequest('GET', 'http://localhost:8085/v1/vehicles');
      const expired = new HttpErrorResponse({
        status: 401,
        url: req.url,
        error: { code: 'TOKEN_EXPIRED', message: 'Sessão expirada. Faça login novamente.' },
      });
      const next: HttpHandlerFn = () => throwError(() => expired);
      await lastValueFrom(
        TestBed.runInInjectionContext(() => errorInterceptor(req, next)).pipe(catchError(() => EMPTY)),
        { defaultValue: null },
      );

      expect(session.getToken()).toBeNull();
      expect(session.getCompanyRoleFromToken()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    });
  });
});
