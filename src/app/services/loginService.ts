import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { switchMap, tap } from 'rxjs';
import { LoginResponse } from '../types/login-response.type';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

import { SessionService } from './session.service';
import { AUTH_METHOD_KEY } from './conversion-events.service';
import { INVITE_ONBOARDING_TOKEN_KEY } from './invite-onboarding-token.store';

@Injectable({
  providedIn: 'root',
})
export class LoginService {
  constructor(
    private httpClient: HttpClient,
    private authService: AuthService,
    private sessionService: SessionService
  ) { }

  loginWithGoogle() {
    window.location.href = `${environment.apiUrl}/auth/login/google`;
  }

  login(email: string, password: string) {
    return this.httpClient
      .post<LoginResponse>(`${environment.apiUrl}/auth/login`, { email, password })
      .pipe(
        tap((response) => {
          // O cadastro de convite aberto nesta aba é de quem estava aqui antes. O login com o
          // Google e o "Sair" apagam a sessão inteira; este não apaga.
          this.sessionService.removeItem(INVITE_ONBOARDING_TOKEN_KEY);
          this.sessionService.setToken(response.token);
          // Lido pelo `sign_up` do GA4 (`method`) se este login terminar criando a empresa.
          this.sessionService.setItem(AUTH_METHOD_KEY, 'email');
        }),
        switchMap(() => this.authService.getMe())
      );
  }

  signup(name: string, email: string, password: string) {
    return this.httpClient.post<void>(
      `${environment.apiUrl}/auth/register`,
      { name, email, password }
    );
  }
}