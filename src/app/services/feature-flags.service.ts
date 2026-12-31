import { Injectable, computed, inject } from '@angular/core';

import { SessionService } from './session.service';
import { SessionResetRegistry } from './session-reset.registry';
import { ImpersonationService } from './impersonation.service';
import {
  COMPANY_ACHIEVEMENTS_FEATURE,
  NEW_INTERFACE_FEATURE,
  RENTAL_INVOICES_FEATURE,
  featuresSessionVersion,
  markFeaturesChanged,
} from './features-session';

/**
 * Chave de `sessionStorage` com a lista crua (JSON) devolvida por `GET /auth/me`. Quem
 * grava é `AuthService.writeSession` (literal `'features'`, para este serviço não entrar no
 * bundle inicial).
 */
export const FEATURES_SESSION_KEY = 'features';

/** FEAT-0573 — Cobranças flexíveis (plano na criação, acordo, recebida por fora). */
export const CHARGES_FLEX_FEATURE = 'CHARGES_FLEX';

/**
 * Selos, nível e checklist "Comece por aqui" da locadora (canvas de 07/12): Dashboard, menu,
 * Configurações da Empresa e o selo "Locadora verificada" no painel do motorista. Mora em
 * `features-session.ts` porque o menu (bundle inicial) também a lê.
 */
export { COMPANY_ACHIEVEMENTS_FEATURE };

/** Visual novo do app. Mora em `features-session.ts` porque a troca de empresa (bundle inicial) a lê. */
export { NEW_INTERFACE_FEATURE };

/**
 * Motorista independente (fase 1): a escolha "Dono de locadora ou Motorista" no primeiro
 * acesso e o cadastro do motorista. O backend recusa o cadastro (403
 * `INDEPENDENT_DRIVER_DISABLED`) para quem não está na lista.
 */
export const INDEPENDENT_DRIVER_FEATURE = 'INDEPENDENT_DRIVER';

/**
 * Convidar para a equipe com as permissões escolhidas no convite, e a página da pessoa. Desligada,
 * Membros fica como hoje. O backend recusa o convite (403 `STAFF_ACCESS_DISABLED`).
 */
export const STAFF_ACCESS_FEATURE = 'STAFF_ACCESS';

/** Aluguel novo cobra o último período incompleto só pelos dias usados. É da empresa do token. */
export const LAST_PERIOD_BY_DAYS_FEATURE = 'LAST_PERIOD_BY_DAYS';

/**
 * Recursos liberados por conta, lidos do campo aditivo `features` de `GET /auth/me`.
 *
 * Fonte única para a interface decidir se mostra um recurso em liberação gradual. NÃO é a
 * defesa: o backend recusa (403 `CHARGES_FLEX_DISABLED`) toda rota do recurso para quem não
 * está na lista. Fail-closed: lista ausente, nula, vazia ou ilegível = nada liberado.
 *
 * Na sessão de suporte ("ver como empresa") nada é liberado: o backend recusa o recurso para
 * o token de impersonação (`CHARGES_FLEX_SUPPORT_SESSION`), então a tela fica como hoje. A única
 * exceção é `newInterface`, que é aparência e não libera nada.
 */
@Injectable({ providedIn: 'root' })
export class FeatureFlagsService {
  private readonly session = inject(SessionService);
  private readonly impersonation = inject(ImpersonationService);
  /**
   * Relida da sessão sempre que ela muda (login, `/auth/me`, logout) — nunca presa no valor
   * da construção do serviço.
   */
  private readonly features = computed<readonly string[]>(() => {
    featuresSessionVersion();
    return this.readStored();
  });

  readonly chargesFlex = computed(
    () => !this.impersonation.active() && this.features().includes(CHARGES_FLEX_FEATURE),
  );

  /** Mesma regra do `chargesFlex`: só pela lista da conta, e nunca na sessão de suporte. */
  readonly companyAchievements = computed(
    () => !this.impersonation.active() && this.features().includes(COMPANY_ACHIEVEMENTS_FEATURE),
  );

  /** Mesma regra: só pela lista da conta, e nunca na sessão de suporte. */
  readonly independentDriver = computed(
    () => !this.impersonation.active() && this.features().includes(INDEPENDENT_DRIVER_FEATURE),
  );

  /** Mesma regra. Quem mostra a página também pede o visual novo (`rental-invoices-gate.ts`). */
  readonly rentalInvoices = computed(
    () => !this.impersonation.active() && this.features().includes(RENTAL_INVOICES_FEATURE),
  );

  /** Mesma regra: o backend recusa dar ou mudar um acesso na sessão de suporte. */
  readonly staffAccess = computed(
    () => !this.impersonation.active() && this.features().includes(STAFF_ACCESS_FEATURE),
  );

  /**
   * `null` = não se sabe: na sessão de suporte a lista é a da empresa do ADMIN, não a da visitada,
   * e quem diz é a prévia do servidor (`rentals/last-period.ts`).
   */
  readonly lastPeriodByDays = computed<boolean | null>(() =>
    this.impersonation.active() ? null : this.features().includes(LAST_PERIOD_BY_DAYS_FEATURE),
  );

  /**
   * Visual novo. Segue ligado na sessão de suporte: o backend o mantém para o admin que está por
   * trás dela, e a lista da sessão não é tocada nem na entrada nem na saída. Quem desenha a tela
   * lê `UiNext.on`, que também exige uma casca autenticada viva.
   */
  readonly newInterface = computed(() => this.features().includes(NEW_INTERFACE_FEATURE));

  constructor() {
    // A sessão foi zerada (logout e afins): relê, agora vazia.
    inject(SessionResetRegistry).register(() => markFeaturesChanged());
  }

  /** Relê a sessão (ex.: algo gravou `features` por fora do `AuthService`). */
  refresh(): void {
    markFeaturesChanged();
  }

  /** Grava e aplica uma lista (testes e quem já tem o `/auth/me` em mãos). */
  setFromMe(features: readonly string[] | null | undefined): void {
    const list = Array.isArray(features)
      ? features.filter((f): f is string => typeof f === 'string')
      : [];
    this.session.setItem(FEATURES_SESSION_KEY, JSON.stringify(list));
    markFeaturesChanged();
  }

  private readStored(): readonly string[] {
    const raw = this.session.getItem(FEATURES_SESSION_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed.filter((f): f is string => typeof f === 'string') : [];
    } catch {
      return [];
    }
  }
}
