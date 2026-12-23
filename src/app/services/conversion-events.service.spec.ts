import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AUTH_METHOD_KEY, ConversionEventsService } from './conversion-events.service';
import { ConsentService } from './consent.service';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';

/**
 * Conversões do GA4 para o Google Ads: cada evento sai UMA vez por empresa e NUNCA
 * sem consentimento de analytics, em impersonação ou sem a tag na página.
 */
describe('ConversionEventsService', () => {
  type Win = Window & { gtag?: (...args: unknown[]) => void };
  let gtag: ReturnType<typeof vi.fn<(...args: unknown[]) => void>>;
  let service: ConversionEventsService;

  const events = () => gtag.mock.calls.filter((c) => c[0] === 'event');

  function setup(consent: 'granted' | 'denied' | null): void {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
    if (consent) localStorage.setItem('analyticsConsent', consent);
    gtag = vi.fn<(...args: unknown[]) => void>();
    (window as Win).gtag = gtag;
    service = TestBed.inject(ConversionEventsService);
  }

  afterEach(() => {
    delete (window as Win).gtag;
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('com consentimento', () => {
    beforeEach(() => setup('granted'));

    it('sign_up sai UMA vez por empresa, com method google e sem PII', () => {
      sessionStorage.setItem(AUTH_METHOD_KEY, 'google');

      service.signUp('company', 'c1');
      service.signUp('company', 'c1');

      expect(events()).toEqual([['event', 'sign_up', { method: 'google' }]]);
    });

    it('motorista independente sai como sign_up_driver (nunca sign_up), com method email', () => {
      sessionStorage.setItem(AUTH_METHOD_KEY, 'email');

      service.signUp('driver', 'p1');
      service.signUp('driver', 'p1');

      expect(events()).toEqual([['event', 'sign_up_driver', { method: 'email' }]]);
    });

    it('sem companyId nada sai (não há como deduplicar)', () => {
      service.signUp('company', null);

      expect(events()).toEqual([]);
    });

    it('firstVehicleAlreadySent reflete o envio, por empresa', () => {
      expect(service.firstVehicleAlreadySent('c1')).toBe(false);
      service.firstVehicleCreated('c1');
      expect(service.firstVehicleAlreadySent('c1')).toBe(true);
      expect(service.firstVehicleAlreadySent('c2')).toBe(false);
    });

    it('first_vehicle_created sai UMA vez por empresa, e de novo só para outra empresa', () => {
      service.firstVehicleCreated('c1');
      service.firstVehicleCreated('c1');
      service.firstVehicleCreated('c2');

      expect(events()).toEqual([
        ['event', 'first_vehicle_created', {}],
        ['event', 'first_vehicle_created', {}],
      ]);
    });

    it('nenhum parâmetro carrega o id da empresa', () => {
      service.signUp('company', 'empresa-secreta');
      service.firstVehicleCreated('empresa-secreta');

      expect(JSON.stringify(events())).not.toContain('empresa-secreta');
    });

    it('impersonação NÃO dispara', () => {
      sessionStorage.setItem(IMPERSONATION_STATE_KEY, '{}');

      service.signUp('company', 'c1');
      service.firstVehicleCreated('c1');

      expect(events()).toEqual([]);
    });

    it('sem a tag na página (fora de produção, bloqueador) não quebra nem dispara', () => {
      delete (window as Win).gtag;

      expect(() => service.signUp('company', 'c1')).not.toThrow();
      expect(service.canSend()).toBe(false);
    });

    it('revogar o consentimento corta os eventos dali em diante', () => {
      TestBed.inject(ConsentService).revoke();

      service.firstVehicleCreated('c1');

      expect(events()).toEqual([]);
    });
  });

  describe('sem consentimento', () => {
    for (const decision of [null, 'denied'] as const) {
      it(`decisão ${decision ?? 'pendente'}: nenhum evento sai`, () => {
        setup(decision);

        service.signUp('company', 'c1');
        service.firstVehicleCreated('c1');

        expect(gtag).not.toHaveBeenCalled();
      });
    }

    it('evento descartado sem consentimento não marca a empresa como enviada', () => {
      setup(null);
      service.firstVehicleCreated('c1');

      expect(localStorage.getItem('ga4Conversion:first_vehicle_created:c1')).toBeNull();
    });

    it('aceitar depois não reenvia o que aconteceu antes', () => {
      setup(null);
      const tag = (window as Win).gtag;
      // Antes do aceite a página nem tem `gtag`.
      delete (window as Win).gtag;
      service.signUp('company', 'c1');

      (window as Win).gtag = tag;
      TestBed.inject(ConsentService).accept();

      expect(events()).toEqual([]);
    });
  });
});
