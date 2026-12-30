import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { PageLoader } from '../../../components/page-loader/page-loader';
import {
  BillingService,
  CHECKOUT_PENDING_KEY,
  CHECKOUT_PLAN_CODE_KEY,
} from '../../../services/billing.service';
import { BillingAccessService } from '../../../services/billing-access.service';
import { CompanySelectionService } from '../../../services/company-selection.service';
import { SessionService } from '../../../services/session.service';
import { LayoutStore } from '../../../components/core/layouts/layout.store';
import { Subscription, switchMap, throwIfEmpty } from 'rxjs';
import { ApiErrorService } from '../../../services/api-error.service';
import { UiNext } from '../../../services/ui-next.service';
import { SubscriptionResponse } from '../../../types/billing.types';
import {
  ADD_COMPANY_RETURN_KEY,
  AddCompanyReturnNote,
  parseAddCompanyReturnNote,
} from '../../../services/add-company-return-note';
import { SubscriptionMoment } from './subscription-moment';

/**
 * `unconfirmed` is deliberately NOT called "abandoned": from the browser we can
 * never prove a charge did not happen (the backend clears the pending marker on
 * cancel AND on a webhook that has not promoted the plan yet). It is a
 * RECOVERABLE state — `checkAgain()` resumes polling.
 *
 * `unknown` is the honest verdict when we have NO target plan at all (no
 * `?plan=`, no per-tab marker). Stripe's `cancel_url` also lands here, so this
 * state must claim neither a charge nor an abandonment — it only points the
 * user at `/billing`, which reads the backend truth.
 */
type State = 'polling' | 'active' | 'unconfirmed' | 'timeout' | 'unknown';

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 30000;
/** The slow wait for a Pix, after the page already said it could not confirm yet. */
const PIX_POLL_INTERVAL_MS = 10_000;
const PIX_POLL_LIMIT_MS = 30 * 60_000;

/**
 * How many consecutive reads must agree before we stop waiting. The webhook and
 * the subscription row settle independently, so a single read showing "no
 * pending checkout, old plan" can still be a race.
 */
const UNCONFIRMED_CONFIRMATIONS = 3;

/**
 * …and those reads must span at least this long. At a 2s interval three reads
 * take 4 SECONDS, which is far inside the window where a real Stripe payment is
 * still settling. Money is involved: wait a meaningful amount of time before
 * telling the user we could not see their payment.
 */
const UNCONFIRMED_MIN_ELAPSED_MS = 15000;

/**
 * Query parameter the backend appends to Stripe's `success_url` — e.g.
 * `/billing/success?plan=PRO_MONTHLY_STRIPE`. It is the PRIMARY proof-of-target
 * because, unlike sessionStorage, it survives the external-browser hop and the
 * `noopener` fallback link that our mobile cohort actually goes through.
 *
 * It is client-supplied and therefore FORGEABLE. It is a UI hint only: it says
 * WHICH plan to compare against, never that the plan was paid for. Entitlement
 * still comes from the backend subscription read below.
 */
const PLAN_QUERY_PARAM = 'plan';
/** `success_url` of an added company's checkout: `/billing/success?plan=…&company=<id>`. */
export const COMPANY_QUERY_PARAM = 'company';

@Component({
  selector: 'app-billing-success',
  imports: [CommonModule, RouterLink, DefaultPageLayout, PageLoader, SubscriptionMoment],
  templateUrl: './billing-success.html',
  styleUrl: './billing-success.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillingSuccess implements OnInit, OnDestroy {
  private readonly billingService = inject(BillingService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly access = inject(BillingAccessService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly companySelection = inject(CompanySelectionService);
  private readonly layout = inject(LayoutStore);

  protected readonly state = signal<State>('polling');
  /**
   * Back from the card checkout of "Adicionar locadora" (canvas artboard 6b): the session is
   * already in the new company, and the page says so ("Agora você está na …").
   */
  protected readonly addedCompany = signal<AddCompanyReturnNote | null>(null);
  protected readonly subscription = this.billingService.subscription;
  private readonly next = inject(UiNext).on;
  /** New look: the full-screen moment, only once the payment is confirmed. */
  protected readonly moment = computed(() =>
    this.next() && this.state() === 'active' ? this.subscription() : null,
  );

  /** Still reading in the background for a Pix the bank has not confirmed. */
  protected readonly pixMayBeLate = signal(false);
  private pixCheck: Subscription | null = null;
  private timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  private intervalHandle: ReturnType<typeof setInterval> | null = null;

  /**
   * Plan the checkout was opened for. Stripe sends the customer BACK HERE for
   * both success and cancel, so without it a user who was already ACTIVE and
   * abandoned the checkout was congratulated for a payment that never happened.
   *
   * Sources, in order: `?plan=` (survives everything) → the per-tab marker →
   * nothing, which is `unknown` and never a success.
   */
  private checkoutPlanCode: string | null = null;
  private unconfirmedReads = 0;
  private firstUnconfirmedAt: number | null = null;

  ngOnInit(): void {
    const company = this.route.snapshot.queryParamMap.get(COMPANY_QUERY_PARAM)?.trim() ?? '';
    if (company && company !== this.session.getItem('selectedCompanyId')) {
      this.enterPaidCompany(company);
      return;
    }
    this.begin();
  }

  /**
   * Back from an added company's checkout while the session is in another company: become the
   * paid company first (`/auth/select-company`, then the list), so the subscription read below
   * is ITS subscription. A failed switch never polls: the other company's subscription could
   * look like this payment.
   */
  private enterPaidCompany(companyId: string): void {
    this.companySelection
      .select(companyId)
      .pipe(
        switchMap(() => this.companySelection.refreshCompaniesFromMe()),
        // Empty = the session changed during the switch: it is no longer the paid company's.
        throwIfEmpty(),
      )
      .subscribe({
        next: () => {
          this.layout.refreshTenants();
          const known = this.layout.tenants().find((t) => t.id === companyId);
          const name = known?.name ?? '';
          this.layout.enterCreatedCompany(
            {
              id: companyId,
              name,
              role: this.session.getCompanyRoleFromToken() ?? known?.role ?? '',
              initial: name ? name.charAt(0).toUpperCase() : 'C',
            },
            false,
          );
          this.begin();
        },
        error: () => this.state.set('unknown'),
      });
  }

  private begin(): void {
    const note = parseAddCompanyReturnNote(this.session.getItem(ADD_COMPANY_RETURN_KEY));
    if (note && note.companyId === this.session.getItem('selectedCompanyId')) {
      this.addedCompany.set(note);
    }
    this.checkoutPlanCode = this.resolveTargetPlanCode();
    // The gateway always returns to this page, so this page owns the cleanup.
    // Leaving the marker behind made a later visit to /billing re-enter
    // "verificando pagamento" for a round-trip that is already over.
    // NOTE: CHECKOUT_PLAN_CODE_KEY is deliberately NOT cleared here — it is
    // what makes "verificar novamente" (and a plain reload) still able to
    // recognise the payment. Only a CONFIRMED payment retires it.
    this.session.removeItem(CHECKOUT_PENDING_KEY);

    // No target plan means we cannot compare anything, so no read of the
    // subscription could ever prove this round-trip paid. Polling for 30s would
    // only end in "ainda processando", which implies a payment we cannot see.
    if (!this.checkoutPlanCode) {
      this.state.set('unknown');
      return;
    }

    this.startPolling();
  }

  /**
   * `?plan=` first: it is the only source that survives Stripe opening the
   * external browser on mobile and the `noopener` manual fallback link, both of
   * which lose sessionStorage entirely. The per-tab marker is the fallback for
   * checkouts started before the backend began appending the parameter.
   */
  private resolveTargetPlanCode(): string | null {
    const fromQuery = this.route.snapshot.queryParamMap.get(PLAN_QUERY_PARAM)?.trim();
    if (fromQuery) return fromQuery;
    return this.session.getItem(CHECKOUT_PLAN_CODE_KEY)?.trim() || null;
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  protected goToBilling(): void {
    this.router.navigate(['/billing']);
  }

  /**
   * Escape hatch out of `unconfirmed` / `timeout`. Neither state is terminal:
   * a webhook that lands two minutes late must still be able to turn this page
   * into a success without the user having to guess what to do.
   */
  protected checkAgain(): void {
    if (this.state() === 'active') return;
    // Without a target plan there is nothing to compare a fresh read against —
    // re-polling would spin and land on the same non-answer.
    if (!this.checkoutPlanCode) return;
    this.startPolling();
  }

  private startPolling(): void {
    this.stopPolling();
    this.unconfirmedReads = 0;
    this.firstUnconfirmedAt = null;
    this.state.set('polling');

    this.pollOnce();
    this.intervalHandle = setInterval(() => this.pollOnce(), POLL_INTERVAL_MS);
    this.timeoutHandle = setTimeout(() => {
      if (this.state() === 'polling') {
        this.state.set('timeout');
      }
      this.stopPolling();
      this.waitForPix();
    }, POLL_TIMEOUT_MS);
  }

  /**
   * With Pix on offer the bank may confirm minutes after the return. Keep reading the subscription,
   * slowly and for a bounded time, while the page still says the payment is NOT confirmed. Without
   * `pixAutomatic` in the summary nothing changes.
   */
  private waitForPix(): void {
    if (this.state() === 'active' || typeof this.billingService.loadSummary !== 'function') return;
    this.pixCheck = this.billingService.loadSummary().subscribe({
      next: (summary) => {
        if (!summary?.pixAutomatic || this.state() === 'active') return;
        this.pixMayBeLate.set(true);
        this.intervalHandle = setInterval(() => this.pollOnce(), PIX_POLL_INTERVAL_MS);
        this.timeoutHandle = setTimeout(() => this.stopPolling(), PIX_POLL_LIMIT_MS);
      },
      // Not the owner, or offline: the page stays as it was, with "Verificar novamente".
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  /**
   * The payment landed only when the subscription is ACTIVE, carries NO pending
   * checkout, and sits on the plan this checkout was for. `status === 'ACTIVE'`
   * alone was true for everyone who already had a subscription.
   */
  private isPaymentConfirmed(sub: SubscriptionResponse): boolean {
    // Unreachable without a target (ngOnInit short-circuits to `unknown`), but
    // stated explicitly: no target, no success claim. Ever.
    if (!this.checkoutPlanCode) return false;
    if (sub.status !== 'ACTIVE') return false;
    if (sub.pendingPlanCode) return false;
    return sub.planCode === this.checkoutPlanCode;
  }

  /**
   * ACTIVE on a DIFFERENT plan with nothing pending. This is what an abandoned
   * checkout looks like — but it is ALSO what a paid checkout looks like while
   * the webhook is late, so it never licenses a claim about the money.
   */
  private looksUnconfirmed(sub: SubscriptionResponse): boolean {
    if (!this.checkoutPlanCode) return false;
    if (sub.pendingPlanCode) return false;
    return sub.status === 'ACTIVE' && sub.planCode !== this.checkoutPlanCode;
  }

  private pollOnce(): void {
    this.billingService.loadSubscription().subscribe({
      next: (sub) => {
        if (!sub) return;
        if (this.isPaymentConfirmed(sub)) {
          this.state.set('active');
          this.stopPolling();
          this.session.removeItem(CHECKOUT_PLAN_CODE_KEY);
          // Re-fetch access-status so the guard/paywall unblock immediately,
          // then bounce the user to the default landing route.
          this.access.invalidate();
          // 6b is a page to read ("Agora você está na …"), not a pass-through.
          if (this.addedCompany()) this.session.removeItem(ADD_COMPANY_RETURN_KEY);
          this.access.refresh().subscribe({
            next: () => {
              // The full-screen moment is a page to read too: its own button leaves it.
              if (!this.access.isBlocked() && !this.addedCompany() && !this.moment()) {
                this.router.navigate(['/dashboard']);
              }
            },
            error: () => void 0,
          });
          return;
        }
        // The slow Pix wait only looks for the confirmation: the verdict on screen stays.
        if (this.state() !== 'polling') return;
        if (this.looksUnconfirmed(sub)) {
          this.unconfirmedReads += 1;
          this.firstUnconfirmedAt ??= Date.now();
          const elapsed = Date.now() - this.firstUnconfirmedAt;
          if (
            this.unconfirmedReads >= UNCONFIRMED_CONFIRMATIONS &&
            elapsed >= UNCONFIRMED_MIN_ELAPSED_MS
          ) {
            // Stop the noise, but keep the checkout marker: `checkAgain()` and a
            // plain reload must both still be able to recognise a late payment.
            this.state.set('unconfirmed');
            this.stopPolling();
            this.waitForPix();
          }
          return;
        }
        this.unconfirmedReads = 0;
        this.firstUnconfirmedAt = null;
      },
      error: () => {
        // keep polling on transient errors; timeout guard will resolve
      },
    });
  }

  private stopPolling(): void {
    this.pixCheck?.unsubscribe();
    this.pixCheck = null;
    this.pixMayBeLate.set(false);
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
    if (this.timeoutHandle) {
      clearTimeout(this.timeoutHandle);
      this.timeoutHandle = null;
    }
  }
}
