import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OWNER_CODE_RESEND_SECONDS, OwnerCodeAccept, sanitizeCode } from './owner-code-accept';
import { PENDING_INVITE_TOKEN_KEY } from '../../invites/invite-session';
import { INVITE_ONBOARDING_TOKEN_KEY } from '../../../services/invite-onboarding-token.store';
import { OwnerInviteCpfStore } from '../../../services/owner-invite-cpf.store';
import { ThemeService } from '../../../services/theme.service';
import { environment } from '../../../../environments/environment';

const API = environment.apiUrl;
const START = `${API}/invites/accept/owner-code/start`;
const VERIFY = `${API}/invites/accept/owner-code/verify`;
const byUrl = (url: string) => (r: { url: string }) => r.url === url;
const VALID_CPF = '529.982.247-25';
const VALID_CPF_DIGITS = '52998224725';

describe('sanitizeCode', () => {
  it('keeps only the first 6 digits of a pasted code', () => {
    expect(sanitizeCode(' 123-456 ')).toBe('123456');
    expect(sanitizeCode('Seu código: 987654321')).toBe('987654');
  });
});

describe('OwnerCodeAccept (/convite/codigo)', () => {
  let harness: RouterTestingHarness;
  let backend: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'convite/codigo', component: OwnerCodeAccept },
          { path: 'convite/cadastro', children: [] },
          { path: 'login', children: [] },
          { path: '', children: [] },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  async function open(typedCpf?: string): Promise<void> {
    if (typedCpf) TestBed.inject(OwnerInviteCpfStore).set(typedCpf);
    harness = await RouterTestingHarness.create();
    await router.navigateByUrl('/convite/codigo');
    harness.detectChanges();
  }

  async function settle(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  const dom = () => harness.fixture.nativeElement as HTMLElement;
  const text = () => dom().textContent?.replace(/\s+/g, ' ') ?? '';
  const byTestId = <T extends HTMLElement>(id: string) =>
    dom().querySelector(`[data-testid="${id}"]`) as T | null;

  function type(selector: string, value: string): HTMLInputElement {
    const input = dom().querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    return input;
  }

  async function sendCode(): Promise<void> {
    byTestId<HTMLButtonElement>('owner-code-send')!.click();
    harness.detectChanges();
    const req = backend.expectOne(byUrl(START));
    expect(req.request.body).toEqual({ token: 'tok-123' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
  }

  function submit(): TestRequest | null {
    (dom().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    harness.detectChanges();
    const matches = backend.match(byUrl(VERIFY));
    return matches[0] ?? null;
  }

  async function fail(body: Record<string, unknown>): Promise<void> {
    type('#owner-code', '123456');
    type('#owner-code-cpf', VALID_CPF);
    submit()!.flush(body, { status: 400, statusText: 'Bad Request' });
    await settle();
  }

  it('is always dark: dark host and a dark <html> (iOS overscroll, scrollbar) while open, released on leave', async () => {
    TestBed.inject(ThemeService).setPreference('light');
    try {
      await open();
      const host = dom().querySelector('app-owner-code-accept');
      expect(host?.classList.contains('dark')).toBe(true);
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(document.documentElement.style.colorScheme).toBe('dark');
      await router.navigateByUrl('/login');
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    } finally {
      TestBed.inject(ThemeService).setPreference('system');
      document.documentElement.classList.remove('dark');
    }
  });

  it('"Enviar código" posts only the token, then shows the one-time-code field', async () => {
    await open();
    expect(text()).toContain('Confirme que o e-mail é seu');
    await sendCode();

    const code = dom().querySelector('#owner-code') as HTMLInputElement;
    expect(code.getAttribute('autocomplete')).toBe('one-time-code');
    expect(code.getAttribute('inputmode')).toBe('numeric');
    // 26px: acima dos 16px que evitam o zoom do iOS ao focar o campo.
    // Six drawn boxes under ONE field: paste and the system's one-time-code fill keep working.
    expect(code.closest('.iv-boxes')?.querySelectorAll('i').length).toBe(6);
  });

  it('pasting "123 456" fills the field with the 6 digits', async () => {
    await open();
    await sendCode();
    const input = type('#owner-code', '123 456');
    expect(input.value).toBe('123456');
  });

  it('prefills the CPF typed on /convite from memory, consumes it, and never writes it to history', async () => {
    await open(VALID_CPF_DIGITS);
    await sendCode();
    expect((dom().querySelector('#owner-code-cpf') as HTMLInputElement).value).toBe(VALID_CPF);
    expect(TestBed.inject(OwnerInviteCpfStore).take()).toBe('');
    expect(JSON.stringify(history.state ?? null)).not.toContain(VALID_CPF_DIGITS);
    expect(JSON.stringify(router.currentNavigation()?.extras.state ?? null)).not.toContain(
      VALID_CPF_DIGITS,
    );
  });

  it('moves focus to the code field when the code step opens', async () => {
    await open();
    document.body.appendChild(harness.fixture.nativeElement);
    await sendCode();
    expect(document.activeElement?.id).toBe('owner-code');
    harness.fixture.nativeElement.remove();
  });

  it('code + CPF verify, store the onboarding token and go to the terms step', async () => {
    await open();
    await sendCode();
    type('#owner-code', '123456');
    type('#owner-code-cpf', VALID_CPF);
    const req = submit()!;
    expect(req.request.body).toEqual({ token: 'tok-123', code: '123456', cpf: VALID_CPF_DIGITS });
    req.flush({
      onboardingToken: 'onb-1',
      role: 'VEHICLE_OWNER',
      roleLabel: 'Proprietário',
      companyName: 'Locadora Alfa',
      next: 'MANAGER_ONBOARDING',
    });
    await settle();

    expect(router.url).toBe('/convite/cadastro');
    expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBe('onb-1');
    expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
  });

  it('does not call verify with fewer than 6 digits', async () => {
    await open();
    await sendCode();
    type('#owner-code', '123');
    type('#owner-code-cpf', VALID_CPF);
    expect(submit()).toBeNull();
    expect(byTestId('owner-code-error')?.textContent).toContain('Digite os 6 números');
  });

  it('a wrong code shows the attempts left and keeps the form', async () => {
    await open();
    await sendCode();
    await fail({ code: 'INVITE_CODE_INVALID', message: 'x', attemptsLeft: 3 });
    expect(byTestId('owner-code-error')?.textContent).toContain(
      'Código incorreto. Restam 3 tentativas.',
    );
    expect(byTestId<HTMLButtonElement>('owner-code-verify')!.disabled).toBe(false);
  });

  it('an expired or burnt code (attemptsLeft 0) asks for a new code and blocks Confirmar', async () => {
    await open();
    await sendCode();
    await fail({ code: 'INVITE_CODE_INVALID', message: 'x', attemptsLeft: 0 });
    expect(byTestId('owner-code-error')?.textContent).toContain('Peça um novo código.');
    expect(byTestId<HTMLButtonElement>('owner-code-verify')!.disabled).toBe(true);
    expect(submit()).toBeNull();
  });

  it('a code error without attempts means the invite is gone', async () => {
    await open();
    await sendCode();
    await fail({ code: 'INVITE_CODE_INVALID', message: 'x' });
    expect(byTestId('owner-code-gone')).not.toBeNull();
    // Forgotten too, or the next Google sign-in in this tab would come back to a dead invite.
    expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
  });

  it('a CPF that does not match keeps the code and flags the CPF', async () => {
    await open();
    await sendCode();
    await fail({ code: 'INVITE_CPF_MISMATCH', message: 'x', attemptsLeft: 2 });
    expect(byTestId('owner-code-cpf-error')?.textContent).toContain(
      'Este CPF não confere com o convite. Restam 2 tentativas.',
    );
  });

  /** Said only after the right code: the e-mail is proven, and the server is the one telling. */
  it('an owner with no CPF on file is sent to Google, not back to the rental company', async () => {
    await open();
    await sendCode();
    expect(byTestId('owner-code-google')).toBeNull();
    await fail({ code: 'INVITE_CPF_NOT_ON_FILE', message: 'x' });
    expect(text()).toContain('entre com a conta Google deste e-mail');
    expect(text()).not.toContain('reenviar o convite');
    expect(byTestId('owner-code-google')?.getAttribute('href')).toBe('/convite');
    expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
  });

  it('resend is throttled with a countdown, then sends a fresh code', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open();
    await sendCode();
    const resend = () => byTestId<HTMLButtonElement>('owner-code-resend')!;
    expect(resend().disabled).toBe(true);
    expect(resend().textContent).toContain(`Reenviar em ${OWNER_CODE_RESEND_SECONDS}s`);

    vi.advanceTimersByTime(1000);
    harness.detectChanges();
    expect(resend().textContent).toContain(`Reenviar em ${OWNER_CODE_RESEND_SECONDS - 1}s`);

    vi.advanceTimersByTime(OWNER_CODE_RESEND_SECONDS * 1000);
    harness.detectChanges();
    expect(resend().disabled).toBe(false);
    resend().click();
    harness.detectChanges();
    backend.expectOne(byUrl(START)).flush(null, { status: 204, statusText: 'No Content' });
  });

  it('a new code clears the "peça um novo código" block', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open();
    await sendCode();
    await fail({ code: 'INVITE_CODE_INVALID', message: 'x', attemptsLeft: 0 });
    vi.advanceTimersByTime(OWNER_CODE_RESEND_SECONDS * 1000);
    harness.detectChanges();
    byTestId<HTMLButtonElement>('owner-code-resend')!.click();
    harness.detectChanges();
    backend.expectOne(byUrl(START)).flush(null, { status: 204, statusText: 'No Content' });
    harness.detectChanges();
    expect(byTestId('owner-code-error')).toBeNull();
    expect(byTestId<HTMLButtonElement>('owner-code-verify')!.disabled).toBe(false);
  });

  it.each(['INVITE_EXPIRED', 'INVITE_REVOKED', 'INVITE_ALREADY_USED', 'INVITE_NOT_FOUND'])(
    '%s while confirming ends here and forgets the invite',
    async (code) => {
      await open();
      await sendCode();
      await fail({ code, message: 'x' });
      expect(byTestId('owner-code-gone')).not.toBeNull();
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
    },
  );

  it('without a stashed invite token it says the invite is gone', async () => {
    sessionStorage.removeItem(PENDING_INVITE_TOKEN_KEY);
    await open();
    expect(byTestId('owner-code-gone')).not.toBeNull();
    backend.expectNone(byUrl(START));
  });
});
