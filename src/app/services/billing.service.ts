import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, switchMap, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  BillingSummary,
  CheckoutRequest,
  CheckoutResponse,
  DowngradeRequest,
  GatewayOverride,
  PlanChangePreview,
  PlanResponse,
  PlanUpgradeResponse,
  ScheduledPlanChange,
  SubscriptionChangeResponse,
  SubscriptionPix,
  SubscriptionPixStatus,
  SubscriptionResponse,
} from '../types/billing.types';
import { BillingAccessService } from './billing-access.service';
import { TenantResetRegistry } from './tenant-reset.registry';
import { ApiErrorService } from './api-error.service';
import { OWNED_HTTP_ERRORS, ownedErrors } from './http-errors.context';

const API_BASE = `${environment.apiUrl}/billing`;

/**
 * sessionStorage marker so a same-tab checkout redirect survives the round-trip.
 * Shared by `/billing` and `/billing/success` — the gateway returns to EITHER,
 * so both are responsible for clearing it once the round-trip is over.
 */
export const CHECKOUT_PENDING_KEY = 'billingCheckoutPending';

/**
 * Plan code the pending checkout was opened for. Stripe uses the SAME return
 * URL for success and cancel, so this is the only way `/billing/success` can
 * tell "the payment landed" from "the user backed out and was already ACTIVE".
 */
export const CHECKOUT_PLAN_CODE_KEY = 'billingCheckoutPlanCode';

/** Pull the backend's `{ message }` out of a 4xx body, else use the fallback. */
/**
 * Is the subscription in force sitting on a FREE plan?
 *
 * After an applied downgrade the backend leaves the subscription `ACTIVE` on
 * the free plan with `currentPeriodEnd: null` (it used to be `TRIALING`), so
 * `status === 'ACTIVE'` alone no longer means "paid subscription in force".
 * The plan PRICE is the ONLY discriminator, and it requires POSITIVE evidence:
 * the `/plans` row backing `sub.planCode` must exist and cost zero.
 *
 * Absence of data is never proof of a free plan. A missing row means `/plans`
 * failed or has not landed yet, and the previous `currentPeriodEnd === null`
 * fallback turned that gap into "gratuito" — which hid "Cancelar assinatura"
 * from a PAYING customer whose period end was momentarily null, for the whole
 * session if `/plans` stayed down. This also aligns the rule with
 * `canReactivate()`, which already reads a null period end as "unknown, not
 * expired". When in doubt we classify as PAID: offering a cancel button that
 * the backend may refuse is strictly better than withholding it from someone
 * being charged.
 */
export const isFreePlanInForce = (
  sub: SubscriptionResponse | null,
  plans: readonly PlanResponse[],
): boolean => {
  if (!sub || sub.status !== 'ACTIVE') return false;
  const row = plans.find((p) => p.code === sub.planCode);
  return row ? row.price <= 0 : false;
};

@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly http = inject(HttpClient);
  private readonly access = inject(BillingAccessService);
  private readonly apiErrors = inject(ApiErrorService);

  private readonly _plans = signal<PlanResponse[]>([]);
  private readonly _subscription = signal<SubscriptionResponse | null>(null);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _summary = signal<BillingSummary | null>(null);

  readonly plans = this._plans.asReadonly();
  readonly subscription = this._subscription.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  /** `GET /summary` — estado, cartão, fatura em aberto, faturas e ações (OWNER). */
  readonly summary = this._summary.asReadonly();

  constructor() {
    // Troca de empresa e fim de sessao zeram este cache (FIX-0272).
    inject(TenantResetRegistry).register(() => this.reset());
  }

  /**
   * Zera o cache para o estado inicial. Registrado no `TenantCachesService`:
   * o serviço é `providedIn: 'root'` e sobrevive tanto ao fim da sessão quanto
   * à TROCA DE EMPRESA, que não passa por `SessionService.clear()`. Sem isto a
   * empresa nova abre mostrando o plano e a assinatura da anterior (FIX-0272).
   */
  reset(): void {
    this._plans.set([]);
    this._subscription.set(null);
    this._loading.set(false);
    this._error.set(null);
    this._summary.set(null);
  }

  clearError(): void {
    this._error.set(null);
  }

  loadPlans(): Observable<PlanResponse[]> {
    this._loading.set(true);
    this._error.set(null);
    return this.http.get<PlanResponse[]>(`${API_BASE}/plans`).pipe(
      tap((plans) => this._plans.set(plans ?? [])),
      catchError((err: HttpErrorResponse) => {
        this._error.set(
          this.apiErrors.messageFor(err, 'Não foi possível carregar os planos. Tente novamente.'),
        );
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }

  loadSubscription(): Observable<SubscriptionResponse | null> {
    this._loading.set(true);
    this._error.set(null);
    return this.http.get<SubscriptionResponse>(`${API_BASE}/subscription`).pipe(
      tap((sub) => this._subscription.set(sub ?? null)),
      catchError((err: HttpErrorResponse) => {
        if (err.status === 404) {
          this._subscription.set(null);
          return of(null);
        }
        this._error.set(
          this.apiErrors.messageFor(
            err,
            'Não foi possível carregar sua assinatura. Tente novamente.',
          ),
        );
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }

  /**
   * @param planCode Fully-qualified plan code (e.g. `PRO_MONTHLY_STRIPE`).
   *                 The specific row already encodes name + period + gateway;
   *                 no separate billing cycle argument is needed.
   *
   * First subscriptions and customers with no paid subscription ONLY. A paying
   * customer moves through `upgrade()` or `schedulePlanChange()`, and the free
   * plan through `downgrade()`.
   */
  /**
   * Resumo da página Assinatura. Falha NÃO escreve em `error`: a página continua
   * de pé com `/subscription` e `/plans`, só sem cartão e faturas.
   */
  loadSummary(): Observable<BillingSummary | null> {
    return this.http.get<BillingSummary>(`${API_BASE}/summary`).pipe(
      tap((summary) => this._summary.set(summary ?? null)),
    );
  }

  /** "Trocar cartão": URL de uma sessão do Billing Portal do Stripe. */
  cardUpdateUrl(): Observable<string> {
    return this.http
      .post<{ url: string }>(`${API_BASE}/card-update-session`, {})
      .pipe(map((res) => res.url));
  }

  /**
   * Volta do Billing Portal: faz a assinatura cobrar o cartão novo (o portal só
   * troca o padrão do cliente, e o da assinatura tem precedência). Idempotente.
   */
  syncCardAfterUpdate(): Observable<string> {
    return this.http
      .post<{ outcome: string }>(`${API_BASE}/card-updated`, {})
      .pipe(map((res) => res.outcome));
  }

  /**
   * Pix Automático: a página da Stripe onde o dono autoriza no banco. Sem corpo: a assinatura e o
   * valor são do servidor. A folha traduz cada falha, então o erro é da tela.
   */
  pixAutomaticUrl(): Observable<string> {
    return this.http
      .post<{ url: string }>(`${API_BASE}/pix-automatic/session`, null, { context: ownedErrors() })
      .pipe(map((res) => res.url));
  }

  /**
   * Botão "Nota" das Faturas: signed URL curta do PDF da nota fiscal daquela fatura (`ref` = id
   * da fatura). O servidor só entrega a nota da empresa do token (403/404 fora dela); o
   * visualizador de documentos mostra a falha no lugar, então o erro é da tela.
   */
  serviceInvoiceUrl(ref: string): Observable<{ url: string }> {
    return this.http.get<{ url: string }>(
      `${API_BASE}/invoices/${encodeURIComponent(ref)}/service-invoice`,
      { context: new HttpContext().set(OWNED_HTTP_ERRORS, true) },
    );
  }

  /**
   * "Pagar com Pix": o Pix da fatura em aberto. A fatura vem da assinatura do
   * token no servidor — nunca do cliente. Reabrir com o código vivo devolve o mesmo.
   */
  createInvoicePix(): Observable<SubscriptionPix> {
    return this.http.post<SubscriptionPix>(`${API_BASE}/open-invoice/pix`, {});
  }

  /** Estado do Pix — só o nosso banco; o servidor reconfere a Stripe quando precisa. */
  invoicePixStatus(attemptId: string): Observable<SubscriptionPixStatus> {
    return this.http.get<SubscriptionPixStatus>(
      `${API_BASE}/open-invoice/pix/${encodeURIComponent(attemptId)}`,
    );
  }

  startCheckout(planCode: string, gatewayOverride?: GatewayOverride): Observable<CheckoutResponse> {
    this._loading.set(true);
    this._error.set(null);
    const payload: CheckoutRequest = { planCode };
    if (gatewayOverride) {
      payload.gatewayOverride = gatewayOverride;
    }
    return this.http.post<CheckoutResponse>(`${API_BASE}/checkout`, payload).pipe(
      // A started checkout can change entitlement the moment it is paid.
      tap(() => this.access.invalidate()),
      catchError((err: HttpErrorResponse) => {
        this._error.set(
          this.apiErrors.messageFor(err, 'Não foi possível iniciar o pagamento. Tente novamente.'),
        );
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }

  /**
   * Schedule the move to the FREE plan at the end of the paid period.
   * NEVER hits `/checkout` and never returns a redirect URL.
   *
   * The backend rejects a PAID `planCode` with 400: a cheaper paid plan goes
   * through `schedulePlanChange()`.
   *
   * @param planCode Target free plan. Omit to let the backend pick it.
   */
  downgrade(planCode?: string): Observable<SubscriptionChangeResponse> {
    const body: DowngradeRequest = planCode ? { planCode } : {};
    return this.mutate(
      this.http.post<SubscriptionChangeResponse>(`${API_BASE}/downgrade`, body, {
        context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
      }),
      'Não foi possível alterar o plano. Tente novamente.',
    );
  }

  /**
   * Como este plano pode ser contratado agora. Só lê a Stripe, então funciona
   * também em "Ver como". A tela traduz cada falha: sem toast genérico.
   */
  planChangePreview(planCode: string): Observable<PlanChangePreview> {
    return this.http.get<PlanChangePreview>(`${API_BASE}/plan-change`, {
      params: new HttpParams().set('planCode', planCode),
      context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
    });
  }

  /**
   * Upgrade na mesma assinatura: nada é cobrado hoje. Quem chama relê a página
   * depois do sucesso. A falha fica no diálogo, nunca no banner da página.
   */
  upgrade(planCode: string): Observable<PlanUpgradeResponse> {
    return this.http
      .post<PlanUpgradeResponse>(
        `${API_BASE}/upgrade`,
        { planCode },
        { context: new HttpContext().set(OWNED_HTTP_ERRORS, true) },
      )
      .pipe(tap(() => this.access.invalidate()));
  }

  /**
   * Plano pago menor ou troca de ciclo: nada é cobrado e nada muda antes da
   * renovação. A falha fica no diálogo, como no upgrade.
   */
  schedulePlanChange(planCode: string): Observable<ScheduledPlanChange> {
    return this.http
      .post<ScheduledPlanChange>(
        `${API_BASE}/plan-change`,
        { planCode },
        { context: new HttpContext().set(OWNED_HTTP_ERRORS, true) },
      )
      .pipe(tap(() => this.access.invalidate()));
  }

  /** Desfaz o que `schedulePlanChange` agendou, antes da renovação. */
  undoPlanChange(): Observable<ScheduledPlanChange> {
    return this.http
      .post<ScheduledPlanChange>(
        `${API_BASE}/plan-change/undo`,
        {},
        { context: new HttpContext().set(OWNED_HTTP_ERRORS, true) },
      )
      .pipe(tap(() => this.access.invalidate()));
  }

  /** Undo a scheduled cancellation. 400 means the user must pay again. */
  reactivate(): Observable<SubscriptionChangeResponse> {
    return this.mutate(
      this.http.post<SubscriptionChangeResponse>(
        `${API_BASE}/reactivate`,
        {},
        { context: new HttpContext().set(OWNED_HTTP_ERRORS, true) },
      ),
      'Não foi possível reativar a assinatura. Tente novamente.',
    );
  }

  cancel(): Observable<void> {
    this._loading.set(true);
    this._error.set(null);
    return this.http
      .post(
        `${API_BASE}/cancel`,
        {},
        { responseType: 'text', context: new HttpContext().set(OWNED_HTTP_ERRORS, true) },
      )
      .pipe(
      map(() => void 0),
      // No optimistic `cancelAtPeriodEnd` write here — the backend is the
      // source of truth and the caller re-reads `/subscription`.
      tap(() => this.access.invalidate()),
      catchError((err: HttpErrorResponse) => {
        this._error.set(
          this.apiErrors.messageFor(
            err,
            'Não foi possível cancelar a assinatura. Tente novamente.',
          ),
        );
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }

  /**
   * Shared pipeline for the state-changing endpoints: invalidate the access
   * cache, re-read the subscription from the backend, surface `{message}`.
   */
  private mutate(
    request$: Observable<SubscriptionChangeResponse>,
    fallbackMessage: string,
  ): Observable<SubscriptionChangeResponse> {
    this._loading.set(true);
    this._error.set(null);
    return request$.pipe(
      tap(() => this.access.invalidate()),
      switchMap((res) =>
        this.http.get<SubscriptionResponse>(`${API_BASE}/subscription`).pipe(
          tap((sub) => this._subscription.set(sub ?? null)),
          map(() => res),
          catchError(() => of(res)),
        ),
      ),
      catchError((err: HttpErrorResponse) => {
        this._error.set(this.apiErrors.messageFor(err, fallbackMessage));
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }
}
