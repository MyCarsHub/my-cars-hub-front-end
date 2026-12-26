import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { appConfig } from './app.config';
import { AcquisitionSourceService } from './services/acquisition-source.service';

/** O que o app faz ao abrir, em QUALQUER página, com os provedores de verdade. */
describe('abertura do app', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('apaga o que telas que já saíram deixaram no navegador, e só isso', () => {
    localStorage.setItem('mch:lp', 'B');
    sessionStorage.setItem('planIntent', 'PRO');
    localStorage.setItem('analyticsConsent', 'granted');
    sessionStorage.setItem('mch:lp-cta', 'lp-locadora-hero');

    TestBed.configureTestingModule({ providers: appConfig.providers });
    TestBed.inject(AcquisitionSourceService);

    expect(localStorage.getItem('mch:lp')).toBeNull();
    expect(sessionStorage.getItem('planIntent')).toBeNull();
    expect(localStorage.getItem('analyticsConsent')).toBe('granted');
    expect(sessionStorage.getItem('mch:lp-cta')).toBe('lp-locadora-hero');
  });
});
