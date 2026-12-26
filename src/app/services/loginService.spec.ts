import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LoginService } from './loginService';
import { AuthService } from './auth.service';
import { INVITE_ONBOARDING_TOKEN_KEY } from './invite-onboarding-token.store';
import { AUTH_METHOD_KEY } from './conversion-events.service';
import { environment } from '../../environments/environment';

describe('LoginService', () => {
  let service: LoginService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getMe: vi.fn(() => of({})) } },
      ],
    });
    service = TestBed.inject(LoginService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  /** O `sign_up` do GA4 lê daqui o `method` se este login terminar criando a empresa. */
  it('login por e-mail grava o meio do login (email) na sessão', () => {
    service.login('a@b.com', 'x').subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/login`).flush({ token: 'jwt' });

    expect(sessionStorage.getItem(AUTH_METHOD_KEY)).toBe('email');
  });

  it('login recusado não grava o meio do login', () => {
    service.login('a@b.com', 'x').subscribe({ error: () => undefined });
    httpMock
      .expectOne(`${environment.apiUrl}/auth/login`)
      .flush('no', { status: 401, statusText: 'Unauthorized' });

    expect(sessionStorage.getItem(AUTH_METHOD_KEY)).toBeNull();
  });

  /** The registration of an invite belongs to who was here before, never to who signs in now. */
  it('entrar com senha esquece o cadastro de convite que outra pessoa deixou aberto na aba', () => {
    sessionStorage.setItem(INVITE_ONBOARDING_TOKEN_KEY, 'convite-de-outra-pessoa');
    service.login('a@b.com', 'x').subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/login`).flush({ token: 'jwt' });

    expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBeNull();
    expect(sessionStorage.getItem('token')).toBe('jwt');
  });
});
