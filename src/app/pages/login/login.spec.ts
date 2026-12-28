import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { Login } from './login';
import { LoginService } from '../../services/loginService';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import { InviteOnboardingTokenStore } from '../../services/invite-onboarding-token.store';
import { staffToken } from '../../services/staff-access.testing';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let login: ReturnType<typeof vi.fn>;
  let notifyError: ReturnType<typeof vi.fn>;

  function fillValidForm(): void {
    component.loginForm.patchValue({
      email: 'fulano@example.com',
      password: 'password123',
    });
  }

  function submit(): void {
    (fixture.componentInstance as unknown as { submit: () => void }).submit();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    login = vi.fn();
    notifyError = vi.fn();

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        ApiErrorService,
        { provide: LoginService, useValue: { login, loginWithGoogle: vi.fn() } },
        {
          provide: NotificationService,
          useValue: { error: notifyError, warning: vi.fn(), info: vi.fn(), success: vi.fn() },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  /**
   * Production bug: `errorInterceptor` skips 401 on `/auth/login` on purpose, and the
   * component's error callback was empty — a wrong password produced no feedback at all.
   */
  it('shows a wrong-password 401 in the form banner and fires no toast', () => {
    const error = new HttpErrorResponse({
      status: 401,
      error: { message: 'Credenciais inválidas' },
    });
    login.mockReturnValue(throwError(() => error));

    fillValidForm();
    submit();

    const banner = fixture.nativeElement.querySelector('app-alert-banner') as HTMLElement | null;
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Credenciais inválidas');
    expect(banner?.querySelector('[role="alert"]')).not.toBeNull();

    expect(notifyError).not.toHaveBeenCalled();
  });

  it('drops a backend fieldErrors entry on the matching field, not in a toast', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        message: 'Informe um e-mail válido.',
        fieldErrors: { email: 'Informe um e-mail válido.' },
      },
    });
    login.mockReturnValue(throwError(() => error));

    fillValidForm();
    submit();

    const inline = fixture.nativeElement.querySelector('#login-email-error') as HTMLElement | null;
    expect(inline?.textContent?.trim()).toBe('Informe um e-mail válido.');

    const input = fixture.nativeElement.querySelector('#login-email') as HTMLInputElement;
    expect(input.getAttribute('aria-describedby')).toBe('login-email-error');

    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('a right password drops the registration token a previous invite left in the tab', () => {
    const onboarding = TestBed.inject(InviteOnboardingTokenStore);
    onboarding.set('left-over');
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    login.mockReturnValue(
      of({ id: 'u-1', systemRole: 'USER', companies: [], memberships: [], hasCompletedOnboarding: true }),
    );
    fillValidForm();
    submit();
    expect(onboarding.has()).toBe(false);
  });

  it('a wrong password keeps the registration token: nobody signed in', () => {
    const onboarding = TestBed.inject(InviteOnboardingTokenStore);
    onboarding.set('in-progress');
    login.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    fillValidForm();
    submit();
    expect(onboarding.has()).toBe(true);
    onboarding.clear();
  });

  /** FIX-1096: the same path as the Google login and as a reload. */
  describe('an invite accepted and left halfway', () => {
    const invite = { companyId: 'c-1', companyName: 'A', role: 'STAFF', status: 'ONBOARDING' };
    const answer = (more = {}) => ({
      id: 'u-1',
      systemRole: 'USER',
      companies: [],
      memberships: [invite],
      hasCompletedOnboarding: false,
      ...more,
    });
    const asked = () =>
      TestBed.inject(HttpTestingController).expectOne((r) =>
        r.url.endsWith('/auth/select-company/c-1'),
      );

    function enter(me: object) {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      login.mockReturnValue(of(me));
      fillValidForm();
      submit();
      return navigate;
    }

    afterEach(() => {
      TestBed.inject(HttpTestingController).verify();
      TestBed.inject(InviteOnboardingTokenStore).clear();
      sessionStorage.clear();
    });

    it('opens that registration, not the one that creates a company', () => {
      const navigate = enter(answer());
      asked().flush({ kind: 'INVITE_ONBOARDING', token: 'invite', next: 'MANAGER_ONBOARDING' });
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/convite/cadastro'], { replaceUrl: true });
    });

    it('finished in another tab: goes home with the company in the session', () => {
      const navigate = enter(answer());
      asked().flush({ token: staffToken('c-1') });
      const company = { companyId: 'c-1', companyName: 'A', role: 'STAFF' };
      TestBed.inject(HttpTestingController)
        .expectOne((r) => r.url.endsWith('/auth/me'))
        .flush(answer({ companies: [company], memberships: [], hasCompletedOnboarding: true }));
      expect(JSON.parse(sessionStorage.getItem('userCompanies') ?? '[]')).toHaveLength(1);
      expect(navigate).toHaveBeenCalledOnce();
      expect(navigate.mock.calls[0][0]).not.toEqual(['/onboarding']);
    });

    it('a refused invite never blames the password, and leaves no half session', () => {
      sessionStorage.setItem('token', 'person');
      const navigate = enter(answer());
      asked().flush({ message: 'x' }, { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();
      const banner = fixture.nativeElement.querySelector('app-alert-banner') as HTMLElement | null;
      expect(banner?.textContent).toContain('Não foi possível entrar. Tente novamente.');
      expect(sessionStorage.getItem('token')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it.each([
      ['without an invite', { memberships: [] }],
      ['an administrator of the platform', { systemRole: 'PLATFORM_ADMIN' }],
    ])('%s: the path of today', (_, more) => {
      expect(enter(answer(more))).toHaveBeenCalledExactlyOnceWith(['/onboarding']);
    });
  });
});
