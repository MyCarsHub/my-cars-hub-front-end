import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { OnboardingService } from './onboarding.service';
import { SessionService } from '../../services/session.service';
import { NotificationService } from '../../services/notification.service';
import { AcquisitionSourceService } from '../../services/acquisition-source.service';
import { ConversionEventsService } from '../../services/conversion-events.service';

/**
 * Ensures loadState() never traps the user on an empty card: on any HTTP error
 * it falls back to INITIAL_STATE and resolves successfully so the page can
 * render step 1. See onboarding-container.html:66 (loaded() gate).
 */
describe('OnboardingService.loadState error handling', () => {
  let httpGet: ReturnType<typeof vi.fn>;
  let notifyError: ReturnType<typeof vi.fn>;
  let service: OnboardingService;

  beforeEach(() => {
    httpGet = vi.fn();
    notifyError = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        OnboardingService,
        { provide: HttpClient, useValue: { get: httpGet, post: vi.fn() } },
        { provide: SessionService, useValue: { setOnboardingCompleted: vi.fn(), setToken: vi.fn(), setItem: vi.fn() } },
        { provide: NotificationService, useValue: { error: notifyError, info: vi.fn(), success: vi.fn(), warning: vi.fn() } },
      ],
    });
    service = TestBed.inject(OnboardingService);
  });

  function httpError(status: number): HttpErrorResponse {
    return new HttpErrorResponse({ status, statusText: 'error', error: {} });
  }

  it('falls back to INITIAL_STATE and does NOT throw on 500', () => {
    httpGet.mockReturnValue(throwError(() => httpError(500)));

    let resolved: unknown = null;
    let errored = false;
    service.loadState().subscribe({
      next: (s) => (resolved = s),
      error: () => (errored = true),
    });

    expect(errored).toBe(false);
    expect(resolved).toEqual({ step: 1, isCompleted: false, data: {} });
    expect(service.state()).toEqual({ step: 1, isCompleted: false, data: {} });
    // Inline banner, never a toast — the container renders `loadError`.
    expect(service.loadError()).not.toBeNull();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('falls back to INITIAL_STATE silently on 404 (fresh user)', () => {
    httpGet.mockReturnValue(throwError(() => httpError(404)));

    let resolved: unknown = null;
    service.loadState().subscribe({ next: (s) => (resolved = s) });

    expect(resolved).toEqual({ step: 1, isCompleted: false, data: {} });
    expect(service.state()).toEqual({ step: 1, isCompleted: false, data: {} });
    // 404 = expected fresh-user case; nothing to show anywhere.
    expect(service.loadError()).toBeNull();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('preserves success path (populates from BE response)', () => {
    const beState = { step: 3, isCompleted: false, data: { fullName: 'Ada' } };
    httpGet.mockReturnValue(of(beState));

    service.loadState().subscribe();

    expect(service.state()).toEqual({ ...beState, googleName: null });
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('keeps the googleName the back-end sends, for the name prefill', () => {
    httpGet.mockReturnValue(of({ step: 1, isCompleted: false, data: {}, googleName: 'Marcos Silva' }));

    service.loadState().subscribe();

    expect(service.state().googleName).toBe('Marcos Silva');
  });

  it('googleName absent or null (no Google identity) stays null', () => {
    httpGet.mockReturnValue(of({ step: 1, isCompleted: false, data: {}, googleName: null }));
    service.loadState().subscribe();
    expect(service.state().googleName).toBeNull();

    httpGet.mockReturnValue(of({ step: 1, isCompleted: false, data: {} }));
    service.loadState().subscribe();
    expect(service.state().googleName).toBeNull();
  });

  it('does NOT reset populated state when a subsequent load errors', () => {
    const beState = { step: 3, isCompleted: false, data: { fullName: 'Ada' }, googleName: null };
    httpGet.mockReturnValueOnce(of(beState));
    service.loadState().subscribe();
    expect(service.state()).toEqual(beState);

    // Second call: BE goes 500. State must be preserved.
    httpGet.mockReturnValueOnce(throwError(() => httpError(500)));
    let resolved: unknown = null;
    service.loadState().subscribe({ next: (s) => (resolved = s) });

    expect(service.state()).toEqual(beState);
    expect(resolved).toEqual(beState);
    expect(service.loadError()).not.toBeNull();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('shows one banner message and no toast across two concurrent failing loads', () => {
    httpGet.mockReturnValue(throwError(() => httpError(500)));

    service.loadState().subscribe();
    service.loadState().subscribe();

    // A signal holds one value: concurrent failures cannot stack up messages.
    expect(service.loadError()).not.toBeNull();
    expect(notifyError).not.toHaveBeenCalled();
  });
});

/**
 * `POST /onboarding/cnpj-availability` — advisory pre-flight. POST, not GET, because the
 * document is PII: it must never reach a query string, access log or `Referer`.
 * Rate-limited to 5 requests / 60s per IP, hence the memoisation.
 */
describe('OnboardingService.checkCnpjAvailability', () => {
  let httpPost: ReturnType<typeof vi.fn>;
  let service: OnboardingService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    httpPost = vi.fn().mockReturnValue(of({ available: true }));
    TestBed.configureTestingModule({
      providers: [
        OnboardingService,
        { provide: HttpClient, useValue: { get: vi.fn(), post: httpPost } },
        {
          provide: SessionService,
          useValue: { setOnboardingCompleted: vi.fn(), setToken: vi.fn(), setItem: vi.fn() },
        },
        {
          provide: NotificationService,
          useValue: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() },
        },
      ],
    });
    service = TestBed.inject(OnboardingService);
  });

  it('envia o CNPJ canônico no corpo, nunca na URL', () => {
    service.checkCnpjAvailability('12.abc.345/01de-35').subscribe();

    const [url, body] = httpPost.mock.calls[0];
    expect(url).toContain('/onboarding/cnpj-availability');
    expect(url).not.toContain('12');
    expect(body).toEqual({ cnpj: '12ABC34501DE35' });
    expect(typeof (body as { cnpj: unknown }).cnpj).toBe('string');
  });

  it('memoiza um CNPJ já aprovado — o segundo clique não gasta o rate limit', () => {
    service.checkCnpjAvailability('12.345.678/0001-95').subscribe();
    service.checkCnpjAvailability('12345678000195').subscribe();

    expect(httpPost).toHaveBeenCalledTimes(1);
  });

  it('marca e desmarca checkingCnpj em volta da chamada', () => {
    const states: boolean[] = [];
    httpPost.mockImplementation(() => {
      states.push(service.checkingCnpj());
      return of({ available: true });
    });

    service.checkCnpjAvailability('12.345.678/0001-95').subscribe();

    expect(states).toEqual([true]);
    expect(service.checkingCnpj()).toBe(false);
  });

  it('libera checkingCnpj mesmo quando a chamada falha', () => {
    httpPost.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    service.checkCnpjAvailability('12.345.678/0001-95').subscribe({ error: () => undefined });

    expect(service.checkingCnpj()).toBe(false);
  });

  it('não memoiza uma recusa — um novo clique volta a perguntar', () => {
    httpPost.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    service.checkCnpjAvailability('12.345.678/0001-95').subscribe({ error: () => undefined });
    service.checkCnpjAvailability('12.345.678/0001-95').subscribe({ error: () => undefined });

    expect(httpPost).toHaveBeenCalledTimes(2);
  });

  // ── lookupCnpj (FIX-0948): prefill from the public Receita data ──────────
  it('lookupCnpj envia o CNPJ canônico no corpo e devolve o que achou', () => {
    const found = { found: true, legalName: 'ACME LTDA', tradeName: null, address: null, status: 'ATIVA' };
    httpPost.mockReturnValue(of(found));
    let result: unknown;

    service.lookupCnpj('12.345.678/0001-95').subscribe((r) => (result = r));

    const [url, body] = httpPost.mock.calls[0];
    expect(url).toContain('/onboarding/cnpj-lookup');
    expect(url).not.toContain('12345678');
    expect(body).toEqual({ cnpj: '12345678000195' });
    expect(result).toEqual(found);
  });

  it('lookupCnpj nunca dá erro: 429/500/rede viram found=false', () => {
    for (const status of [400, 429, 500, 0]) {
      httpPost.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      let result: { found: boolean } | undefined;
      let failed = false;

      service.lookupCnpj('12345678000195').subscribe({ next: (r) => (result = r), error: () => (failed = true) });

      expect(failed).toBe(false);
      expect(result?.found).toBe(false);
    }
  });
});

describe('OnboardingService.finish — origem de aquisição', () => {
  let httpPost: ReturnType<typeof vi.fn>;
  let acquisition: { payload: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> };
  let service: OnboardingService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    httpPost = vi.fn().mockReturnValue(
      of({ message: 'ok', token: 'jwt', companyId: 'c1', companyName: 'Acme', role: 'OWNER' }),
    );
    acquisition = { payload: vi.fn().mockReturnValue(null), clear: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        OnboardingService,
        { provide: HttpClient, useValue: { get: vi.fn(), post: httpPost } },
        {
          provide: SessionService,
          useValue: { setOnboardingCompleted: vi.fn(), setToken: vi.fn(), setItem: vi.fn() },
        },
        { provide: AcquisitionSourceService, useValue: acquisition },
      ],
    });
    service = TestBed.inject(OnboardingService);
  });

  it('manda a origem guardada no corpo e limpa o navegador depois do sucesso', () => {
    const origin = { source: 'tiktok', medium: 'bio', campaign: null, ref: null, firstSeenAt: null };
    acquisition.payload.mockReturnValue(origin);

    service.finish().subscribe();

    const [url, body] = httpPost.mock.calls[0];
    expect(url).toMatch(/\/onboarding\/finish$/);
    expect(body).toEqual({ acquisition: origin });
    expect(acquisition.clear).toHaveBeenCalled();
  });

  it('sem origem o corpo continua {}', () => {
    service.finish().subscribe();

    expect(httpPost.mock.calls[0][1]).toEqual({});
  });

  it('falha no finish não apaga a origem (a próxima tentativa ainda a envia)', () => {
    acquisition.payload.mockReturnValue({ source: 'tiktok', medium: 'bio', campaign: null, ref: null, firstSeenAt: null });
    httpPost.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    service.finish().subscribe({ error: () => undefined });

    expect(acquisition.clear).not.toHaveBeenCalled();
  });
});

describe('OnboardingService.finishDriver — motorista independente', () => {
  let httpPost: ReturnType<typeof vi.fn>;
  let acquisition: { payload: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> };
  let session: { setOnboardingCompleted: ReturnType<typeof vi.fn> };
  let service: OnboardingService;

  const payload = {
    name: 'Marcos Silva',
    cpf: '52998224725',
    phone: '11988887777',
    licenseNumber: 'A1B2C3D4E5F',
    licenseCategory: 'B' as const,
    licenseExpiry: '2030-05-10',
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    httpPost = vi.fn().mockReturnValue(
      of({ message: 'ok', token: 'jwt', companyId: 'p1', companyName: 'Marcos Silva', role: 'DRIVER' }),
    );
    acquisition = { payload: vi.fn().mockReturnValue(null), clear: vi.fn() };
    session = { setOnboardingCompleted: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        OnboardingService,
        { provide: HttpClient, useValue: { get: vi.fn(), post: httpPost } },
        { provide: SessionService, useValue: session },
        { provide: AcquisitionSourceService, useValue: acquisition },
      ],
    });
    service = TestBed.inject(OnboardingService);
  });

  it('manda os dados para /onboarding/driver/finish e marca o onboarding como feito', () => {
    service.finishDriver(payload).subscribe();

    const [url, body] = httpPost.mock.calls[0];
    expect(url).toMatch(/\/onboarding\/driver\/finish$/);
    expect(body).toEqual(payload);
    expect(session.setOnboardingCompleted).toHaveBeenCalledWith(true);
  });

  it('leva a origem de aquisição junto e limpa depois do sucesso', () => {
    const origin = { source: 'tiktok', medium: 'bio', campaign: null, ref: null, firstSeenAt: null };
    acquisition.payload.mockReturnValue(origin);

    service.finishDriver(payload).subscribe();

    expect(httpPost.mock.calls[0][1]).toEqual({ ...payload, acquisition: origin });
    expect(acquisition.clear).toHaveBeenCalled();
  });

  it('409 (já tem conta de motorista) chega à tela, sem marcar nada', () => {
    httpPost.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    let status = 0;

    service.finishDriver(payload).subscribe({ error: (e: HttpErrorResponse) => (status = e.status) });

    expect(status).toBe(409);
    expect(session.setOnboardingCompleted).not.toHaveBeenCalled();
    expect(service.loading()).toBe(false);
  });
});

describe('OnboardingService — conversão sign_up do GA4', () => {
  let httpPost: ReturnType<typeof vi.fn>;
  let conversions: { signUp: ReturnType<typeof vi.fn> };
  let service: OnboardingService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    httpPost = vi.fn().mockReturnValue(
      of({ message: 'ok', token: 'jwt', companyId: 'c1', companyName: 'Acme', role: 'OWNER' }),
    );
    conversions = { signUp: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        OnboardingService,
        { provide: HttpClient, useValue: { get: vi.fn(), post: httpPost } },
        {
          provide: SessionService,
          useValue: { setOnboardingCompleted: vi.fn(), setToken: vi.fn(), setItem: vi.fn() },
        },
        { provide: AcquisitionSourceService, useValue: { payload: vi.fn(() => null), clear: vi.fn() } },
        { provide: ConversionEventsService, useValue: conversions },
      ],
    });
    service = TestBed.inject(OnboardingService);
  });

  it('200 do /finish (empresa criada) dispara sign_up UMA vez, com a empresa da resposta', () => {
    service.finish().subscribe();

    expect(conversions.signUp).toHaveBeenCalledTimes(1);
    expect(conversions.signUp).toHaveBeenCalledWith('company', 'c1');
  });

  it('409 (empresa já existia) NÃO dispara sign_up', () => {
    httpPost.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    service.finish().subscribe();

    expect(conversions.signUp).not.toHaveBeenCalled();
  });

  it('erro no /finish NÃO dispara sign_up — só a confirmação do backend conta', () => {
    httpPost.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    service.finish().subscribe({ error: () => undefined });

    expect(conversions.signUp).not.toHaveBeenCalled();
  });

  it('motorista independente criado dispara sign_up UMA vez como driver', () => {
    httpPost.mockReturnValue(
      of({ message: 'ok', token: 'jwt', companyId: 'p1', companyName: 'M', role: 'DRIVER' }),
    );

    service
      .finishDriver({
        name: 'M',
        cpf: '52998224725',
        phone: '11988887777',
        licenseNumber: 'A1',
        licenseCategory: 'B',
        licenseExpiry: '2030-05-10',
      })
      .subscribe();

    expect(conversions.signUp).toHaveBeenCalledTimes(1);
    expect(conversions.signUp).toHaveBeenCalledWith('driver', 'p1');
  });
});
