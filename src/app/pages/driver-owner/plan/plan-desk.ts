import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, timer } from 'rxjs';

import type { AlertVariant } from '../../../components/alert-banner/alert-banner';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverPlanService } from '../../../services/driver-plan.service';
import { LEAVE_TO, lostAnswer } from '../../../services/lost-answer';
import type { DriverPlan, DriverPlanAddress } from '../../../types/driver-plan.types';

/** How long the page waits for the bank by itself, after he comes back from the payment. */
export const CONFIRM_EVERY_MS = 4_000;
const CONFIRM_TRIES = 15;

export type PlanStep = 'trial' | 'subscribe' | 'cancel' | 'reactivate' | 'card' | 'pay';

export interface PlanNotice {
  readonly variant: AlertVariant;
  readonly text: string;
}

const FAILED: Record<PlanStep, string> = {
  trial: 'Não deu para começar o teste. Tente de novo.',
  subscribe: 'Não deu para abrir o pagamento. Tente de novo.',
  cancel: 'Não deu para cancelar agora. Tente de novo.',
  reactivate: 'Não deu para manter o plano agora. Tente de novo.',
  card: 'Não deu para abrir a página do cartão. Tente de novo.',
  pay: 'Não deu para abrir o pagamento. Tente de novo.',
};

const UNKNOWN: Record<PlanStep, string> = {
  trial: 'Ficamos sem resposta e não sabemos se o teste começou.',
  subscribe: 'Ficamos sem resposta e não sabemos se o pagamento foi aberto.',
  cancel: 'Ficamos sem resposta e não sabemos se o plano foi cancelado.',
  reactivate: 'Ficamos sem resposta e não sabemos se o plano foi mantido.',
  card: 'Ficamos sem resposta e não sabemos se a página do cartão foi aberta.',
  pay: 'Ficamos sem resposta e não sabemos se o pagamento foi aberto.',
};

/** Refusals after which what is on the screen is old: the page reads the plan again. */
const STALE = new Set([
  'PLAN_ALREADY_ACTIVE',
  'PAYMENT_PENDING',
  'PAYMENT_CONFIRMING',
  'CHECKOUT_CHANGED',
  'PLAN_NOT_ON_SALE',
  'PLAN_CAP_REACHED',
  'TRIAL_USED',
  'TRIAL_UNAVAILABLE',
  'TRIAL_CARD_REQUIRED',
  'NO_LIVE_PLAN',
]);

/** The plan on the screen and the requests about it. Provided by the page. */
@Injectable()
export class PlanDesk {
  private readonly api = inject(DriverPlanService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly leaveTo = inject(LEAVE_TO);
  private waiting: Subscription | null = null;

  readonly plan = signal<DriverPlan | null>(null);
  readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  readonly failure = signal('');
  readonly step = signal<PlanStep | null>(null);
  readonly notice = signal<PlanNotice | null>(null);
  /** He came back from the payment and the bank has not confirmed yet: nothing to press again. */
  readonly confirming = signal(false);
  readonly askAddress = signal(false);
  readonly busy = computed(() => this.step() !== null);

  load(): void {
    this.state.set('loading');
    this.api
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) => this.show(plan),
        error: (err: unknown) => {
          this.failure.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o seu plano.'));
          this.state.set('error');
        },
      });
  }

  /** Back in the page with it already drawn (the browser's back): the state may be another. */
  readAgain(): void {
    this.step.set(null);
    this.api
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (plan) => this.show(plan), error: (err: unknown) => this.apiErrors.claim(err) });
  }

  startTrial(): void {
    this.run('trial', this.api.startTrial(), (plan) => {
      this.show(plan);
      this.notice.set({ variant: 'success', text: 'Teste grátis começou. Nada será cobrado.' });
    });
  }

  subscribe(address: DriverPlanAddress | null = null): void {
    if (!address && this.plan()?.addressMissing) {
      this.askAddress.set(true);
      return;
    }
    this.run('subscribe', this.api.checkout(address), (url) => this.leave(url, 'subscribe'));
  }

  cancel(): void {
    this.run('cancel', this.api.cancel(), (plan) => {
      this.show(plan);
      this.notice.set({ variant: 'success', text: 'Plano cancelado. Não haverá outra mensalidade.' });
    });
  }

  reactivate(): void {
    this.run('reactivate', this.api.reactivate(), (plan) => {
      this.show(plan);
      this.notice.set({ variant: 'success', text: 'Plano mantido. A cobrança segue na data de sempre.' });
    });
  }

  changeCard(): void {
    this.run('card', this.api.cardPage(), (url) => this.leave(url, 'card'));
  }

  payOpenInvoice(): void {
    const url = this.plan()?.openInvoice?.payUrl;
    if (!url || this.busy()) return;
    this.step.set('pay');
    this.leave(url, 'pay');
  }

  /** `?pagamento=enviado`: only the bank's confirmation turns the plan on, so the page asks for a while. */
  waitForPayment(): void {
    this.confirming.set(true);
    let tries = 0;
    this.waiting?.unsubscribe();
    this.waiting = timer(CONFIRM_EVERY_MS, CONFIRM_EVERY_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        tries += 1;
        this.api
          .get()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ next: (plan) => this.show(plan), error: (err: unknown) => this.apiErrors.claim(err) });
        if (tries >= CONFIRM_TRIES) this.waiting?.unsubscribe();
      });
  }

  /** `?cartao=atualizado`: the plan starts to charge the new card only after this. */
  cardChanged(): void {
    this.api
      .cardUpdated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.notice.set(
            outcome === 'NO_CUSTOMER_DEFAULT'
              ? { variant: 'warning', text: 'Nenhum cartão novo foi salvo. O plano segue no cartão de antes.' }
              : { variant: 'success', text: 'Cartão atualizado.' },
          );
          this.readAgain();
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.notice.set({
            variant: 'warning',
            text: 'Ainda não confirmamos o cartão novo. Confira abaixo qual cartão está no plano.',
          });
        },
      });
  }

  private show(plan: DriverPlan): void {
    this.plan.set(plan);
    this.state.set('ready');
    if (this.confirming() && plan.status === 'ACTIVE') {
      this.confirming.set(false);
      this.waiting?.unsubscribe();
      this.notice.set({ variant: 'success', text: 'Pagamento confirmado. Seu plano está ativo.' });
    }
  }

  /** The step stays busy until the other page opens. */
  private leave(url: string, step: PlanStep): void {
    if (this.leaveTo(url)) {
      this.step.set(step);
      return;
    }
    this.step.set(null);
    this.notice.set({ variant: 'error', text: FAILED[step] });
  }

  private run<T>(step: PlanStep, request: Observable<T>, done: (answer: T) => void): void {
    if (this.busy()) return;
    this.step.set(step);
    this.notice.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (answer) => {
        this.step.set(null);
        this.askAddress.set(false);
        done(answer);
      },
      error: (err: unknown) => {
        this.step.set(null);
        this.refused(step, err);
      },
    });
  }

  private refused(step: PlanStep, err: unknown): void {
    if (lostAnswer(err)) {
      this.apiErrors.claim(err);
      this.askAddress.set(false);
      this.notice.set({
        variant: 'warning',
        text: `${UNKNOWN[step]} Confira o seu plano abaixo antes de tentar de novo.`,
      });
      this.readAgain();
      return;
    }
    const { code } = parseApiError(err);
    if (code === 'ADDRESS_REQUIRED') {
      this.apiErrors.claim(err);
      this.askAddress.set(true);
      return;
    }
    this.notice.set({ variant: 'error', text: this.apiErrors.messageFor(err, FAILED[step]) });
    if (code && STALE.has(code)) {
      this.askAddress.set(false);
      this.readAgain();
    }
  }
}
