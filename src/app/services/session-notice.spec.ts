import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { Observable, firstValueFrom, isObservable } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authGuard } from './auth-guard';
import { errorInterceptor } from './error.interceptor';
import { NotificationService } from './notification.service';
import { SessionService } from './session.service';
import { TenantCachesService } from './tenant-caches.service';

const INVALID = 'Sessão inválida. Faça login novamente.';
const EXPIRED = 'Sua sessão expirou. Faça login novamente.';
const EXPIRED_BODY = { message: 'TokenExpiredException: JWT expired' };

/** Os serviços de verdade: a limpeza da sessão apaga avisos, e o aviso DA queda não pode ir junto. */
describe('O aviso de que a sessão caiu', () => {
  let http: HttpTestingController;
  let session: SessionService;
  const shown = () => TestBed.inject(NotificationService).notifications().map((n) => n.message);

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    TestBed.inject(TenantCachesService);
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    session.setToken('t');
  });

  /** Um aviso da empresa que já estava na tela. */
  const old = async () => {
    TestBed.inject(NotificationService).success('Multa de Fulano paga.');
    await Promise.resolve();
  };
  const ask = (url: string) => TestBed.inject(HttpClient).get(url).subscribe({ error: () => undefined });
  const fail = (url: string, body: object | null, status: number) =>
    http.expectOne((r) => r.url.includes(url)).flush(body, { status, statusText: 'x' });

  it.each([
    [INVALID, { message: 'Unauthorized' }],
    [EXPIRED, EXPIRED_BODY],
  ])('401 no meio do uso: "%s" fica e o aviso antigo sai', async (message, body) => {
    await old();
    ask('/v1/fines');
    fail('/v1/fines', body, 401);
    expect(shown()).toEqual([message]);
    expect(session.getToken()).toBeNull();
  });

  it('vários 401 juntos: vale o primeiro, e os outros não limpam nem avisam de novo', async () => {
    ['/v1/a', '/v1/b', '/v1/c'].forEach(ask);
    fail('/v1/a', EXPIRED_BODY, 401);
    await Promise.resolve();
    fail('/v1/b', null, 401);
    fail('/v1/c', EXPIRED_BODY, 401);
    expect(shown()).toEqual([EXPIRED]);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledTimes(1);
  });

  it('o 401 atrasado de uma sessão que acabou não derruba a de quem entrou depois', () => {
    ask('/v1/a');
    session.clear();
    session.setToken('novo');
    fail('/v1/a', null, 401);
    expect(session.getToken()).toBe('novo');
    expect(shown()).toEqual([]);
  });

  it.each([
    [INVALID, 401],
    ['Erro no servidor. Tente novamente.', 500],
  ])('na entrada de uma rota a guarda limpa de novo, e "%s" fica', async (message, status) => {
    await old();
    const result = TestBed.runInInjectionContext(() => authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
    if (!isObservable(result)) throw new Error('a guarda deveria perguntar ao servidor');
    const answer = firstValueFrom(result as Observable<unknown>);
    fail('/auth/me', null, status);
    await answer;
    expect(shown()).toEqual([message]);
  });

  it('sair da conta apaga tudo o que estava na tela', async () => {
    await old();
    session.clear();
    expect(shown()).toEqual([]);
  });
});
