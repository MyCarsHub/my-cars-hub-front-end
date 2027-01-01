import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACQUISITION_KEY, AcquisitionSourceService, TTL_DAYS } from './acquisition-source.service';
import { ConsentService } from './consent.service';

/**
 * Primeiro toque com validade, e o consentimento decidindo ONDE a origem fica:
 * com aceite no localStorage (dias entre visita e cadastro); sem aceite só no
 * sessionStorage (morre com a aba, mas sobrevive à volta do Google). É o que a
 * política de privacidade afirma na seção 8.
 */
describe('AcquisitionSourceService', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const T0 = new Date('2026-11-22T12:00:00Z');

  // The clock is pinned: the words depend on today, and a fixed date must not break when time passes.
  beforeEach(() => vi.useFakeTimers({ now: T0, toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  function visit(path: string, referrer = ''): void {
    window.history.replaceState(null, '', path);
    Object.defineProperty(document, 'referrer', { value: referrer, configurable: true });
  }

  function make(): { service: AcquisitionSourceService; consent: ConsentService } {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'browser' }] });
    const consent = TestBed.inject(ConsentService);
    const service = TestBed.inject(AcquisitionSourceService);
    TestBed.tick();
    return { service, consent };
  }

  const local = () => localStorage.getItem(ACQUISITION_KEY);
  const session = () => sessionStorage.getItem(ACQUISITION_KEY);

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    (window as unknown as { gtag: unknown }).gtag = vi.fn();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    visit('/');
    delete (window as unknown as { gtag?: unknown }).gtag;
  });

  it('sem consentimento: guarda só na aba e manda tiktok / bio no finish', () => {
    visit('/?utm_source=tiktok&utm_medium=bio');
    const { service } = make();

    service.capture(T0);

    expect(local()).toBeNull();
    expect(session()).not.toBeNull();
    expect(service.payload(T0)).toEqual({
      source: 'tiktok',
      medium: 'bio',
      campaign: null,
      ref: null,
      firstSeenAt: T0.toISOString(),
    });
  });

  it('com consentimento: guarda no localStorage e nada na aba', () => {
    localStorage.setItem('analyticsConsent', 'granted');
    visit('/?utm_source=instagram&utm_medium=dm&utm_campaign=CONTRATO');
    const { service } = make();

    service.capture(T0);

    expect(session()).toBeNull();
    expect(JSON.parse(local()!)).toMatchObject({ source: 'instagram', medium: 'dm', campaign: 'contrato' });
  });

  it('primeiro toque: a segunda visita com outro canal não troca a origem', () => {
    visit('/?utm_source=tiktok&utm_medium=bio');
    const { service } = make();
    service.capture(T0);

    visit('/?utm_source=google&utm_medium=cpc');
    service.capture(new Date(T0.getTime() + DAY));

    expect(service.payload()?.source).toBe('tiktok');
  });

  it('o código de indicação é separado: chega depois do canal e mesmo assim fica', () => {
    visit('/?utm_source=instagram&utm_medium=bio');
    const { service } = make();
    service.capture(T0);

    visit('/?ref=manolo');
    service.capture(new Date(T0.getTime() + DAY));

    expect(service.payload(new Date(T0.getTime() + DAY))).toMatchObject({
      source: 'instagram',
      ref: 'MANOLO',
      firstSeenAt: T0.toISOString(),
    });
  });

  it(`vence em ${TTL_DAYS} dias: depois disso some e um canal novo vira o primeiro toque`, () => {
    localStorage.setItem('analyticsConsent', 'granted');
    visit('/?utm_source=tiktok&utm_medium=bio');
    const { service } = make();
    service.capture(T0);

    const later = new Date(T0.getTime() + (TTL_DAYS + 1) * DAY);
    expect(service.payload(later)).toBeNull();

    visit('/');
    service.capture(later);
    expect(local()).toBeNull();

    visit('/?utm_source=google&utm_medium=cpc');
    service.capture(later);
    expect(service.payload(later)?.source).toBe('google');
  });

  it('aceitar depois promove a cópia da aba para o localStorage', () => {
    visit('/?utm_source=tiktok&utm_medium=bio');
    const { service, consent } = make();
    service.capture(T0);

    consent.accept();
    TestBed.tick();

    expect(session()).toBeNull();
    expect(JSON.parse(local()!).source).toBe('tiktok');
  });

  it('rever a escolha apaga a cópia persistida e deixa só a da aba', () => {
    localStorage.setItem('analyticsConsent', 'granted');
    visit('/?utm_source=tiktok&utm_medium=bio');
    const { service, consent } = make();
    service.capture(T0);
    expect(local()).not.toBeNull();

    consent.revoke();
    TestBed.tick();

    expect(local()).toBeNull();
    expect(JSON.parse(session()!).source).toBe('tiktok');
  });

  it('volta do login do Google não vira origem', () => {
    visit('/oauth-success?token=x', 'https://accounts.google.com/');
    const { service } = make();

    service.capture(T0);

    expect(service.payload(T0)).toBeNull();
    expect(session()).toBeNull();
  });

  it('clear apaga as duas cópias', () => {
    visit('/?utm_source=tiktok');
    const { service } = make();
    service.capture(T0);

    service.clear();

    expect(local()).toBeNull();
    expect(session()).toBeNull();
    expect(service.payload()).toBeNull();
  });

  it('storage que lança não derruba nada', () => {
    visit('/?utm_source=tiktok');
    const { service } = make();
    const boom = () => {
      throw new Error('blocked');
    };
    const spies = [
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom),
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom),
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom),
    ];

    expect(() => service.capture(T0)).not.toThrow();
    expect(service.payload(T0)).toBeNull();
    expect(() => service.clear()).not.toThrow();

    spies.forEach((s) => s.mockRestore());
  });

  it('valor adulterado no storage é ignorado', () => {
    sessionStorage.setItem(ACQUISITION_KEY, '{nao e json');
    const { service } = make();

    expect(service.payload(T0)).toBeNull();
  });

  it('fora do navegador não faz nada', () => {
    visit('/?utm_source=tiktok');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    const service = TestBed.inject(AcquisitionSourceService);

    service.capture(T0);

    expect(session()).toBeNull();
    expect(local()).toBeNull();
  });
});
