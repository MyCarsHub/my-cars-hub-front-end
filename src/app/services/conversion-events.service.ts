import { DOCUMENT, Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { ConsentService } from './consent.service';
import { SessionService } from './session.service';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';

/**
 * Eventos de CONVERSAO do GA4 (`sign_up`, `sign_up_driver`, `first_vehicle_created`), para o
 * Google Ads importar.
 *
 * <h4>Mesmo gate do `page_view`, e mais estrito</h4>
 * O `page_view` sai por `public/gtag-init.js` sob o Consent Mode. Aqui o evento
 * NEM entra na fila sem `ConsentService.decision() === 'granted'`: sem aceite
 * nao ha evento, nem ping sem cookie. O `gtag` so existe no host de producao
 * (gate do `gtag-init.js`), entao localhost e preview tambem nao disparam.
 *
 * <h4>Quem nao conta</h4>
 * Sessao de impersonacao ("ver como empresa") e PLATFORM_ADMIN nunca disparam:
 * seriam conversoes do suporte, nao de cliente.
 *
 * <h4>Sem PII</h4>
 * Os parametros sao so enumeracoes fixas (`method`). Id da
 * empresa so aparece na chave LOCAL de deduplicacao, nunca no evento.
 *
 * <h4>Uma vez por empresa</h4>
 * A chave `ga4Conversion:<evento>:<empresa>` no localStorage impede repetir o
 * evento na mesma empresa neste aparelho. So e gravada quando o evento SAIU:
 * um evento descartado por falta de consentimento nao e reenviado depois — o
 * momento passou, e conversao atrasada atribuiria a visita errada.
 */
export type SignUpMethod = 'google' | 'email';
export type SignUpAccountType = 'company' | 'driver';

/** Chave de sessao com o meio do login atual; gravada por `oauth-success` e `LoginService.login`. */
export const AUTH_METHOD_KEY = 'authMethod';

const SENT_PREFIX = 'ga4Conversion';

type GtagFn = (...args: unknown[]) => void;

@Injectable({ providedIn: 'root' })
export class ConversionEventsService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly consent = inject(ConsentService);
  private readonly session = inject(SessionService);

  /**
   * Conta nova confirmada pelo backend (`/onboarding/finish` ou `/onboarding/driver/finish`).
   * `sign_up` e SO de locadora — e nele que o Google Ads otimiza; o motorista independente
   * sai como `sign_up_driver`, para nao ensinar o lance a comprar o publico errado. Sem
   * `companyId` nao ha como deduplicar, entao nada sai.
   */
  signUp(accountType: SignUpAccountType, companyId: string | null): void {
    if (!companyId || !this.canSend()) return;
    const method: SignUpMethod =
      this.session.getItem(AUTH_METHOD_KEY) === 'google' ? 'google' : 'email';
    const name = accountType === 'company' ? 'sign_up' : 'sign_up_driver';
    this.once(name, companyId, { method });
  }

  /** `true` quando o primeiro carro desta empresa ja foi reportado neste aparelho. */
  firstVehicleAlreadySent(companyId: string): boolean {
    return this.readSent(this.key('first_vehicle_created', companyId));
  }

  /** Primeiro veiculo da empresa, confirmado pelo POST de criacao. */
  firstVehicleCreated(companyId: string): void {
    this.once('first_vehicle_created', companyId, {});
  }

  /**
   * `true` quando um evento sairia agora. Exposto para quem precisa gastar uma
   * chamada ao backend so para decidir se dispara (`FleetActivationService`).
   */
  canSend(): boolean {
    if (!this.isBrowser) return false;
    if (this.consent.decision() !== 'granted') return false;
    if (this.session.getItem(IMPERSONATION_STATE_KEY) !== null) return false;
    if (this.session.isPlatformAdmin()) return false;
    return typeof this.gtag() === 'function';
  }

  private once(name: string, companyId: string, params: Record<string, string>): void {
    const key = this.key(name, companyId);
    if (this.readSent(key)) return;
    if (!this.canSend()) return;
    this.gtag()?.('event', name, params);
    this.writeSent(key);
  }

  private key(name: string, companyId: string): string {
    return `${SENT_PREFIX}:${name}:${companyId}`;
  }

  private gtag(): GtagFn | undefined {
    return (this.document.defaultView as { gtag?: GtagFn } | null)?.gtag;
  }

  private readSent(key: string): boolean {
    try {
      return this.document.defaultView?.localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  }

  private writeSent(key: string): void {
    try {
      this.document.defaultView?.localStorage.setItem(key, '1');
    } catch {
      // Sem storage a deduplicacao vale so pela regra do chamador; a tela segue.
    }
  }
}
