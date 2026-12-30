import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, timer } from 'rxjs';

import type { AlertVariant } from '../../../components/alert-banner/alert-banner';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverPlanService } from '../../../services/driver-plan.service';
import { LEAVE_TO, lostAnswer } from '../../../services/lost-answer';
import type { DriverPlan, DriverPlanAddress } from '../../../types/driver-plan.types';
import { httpsLink } from '../../../utils/https-link';

/** How long the page waits for the bank by itself, after he comes back from the payment. */
export const CONFIRM_EVERY_MS = 4_000;
export const CONFIRM_TRIES = 15;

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
  /**
   * He came back from the payment. `waiting`: the page asks for the bank's answer, and there is nothing
   * to press again. `late`: it did not come in time, and he checks when he wants.
   */
  readonly payment = signal<'none' | 'waiting' | 'late'>('none');
  readonly confirming = computed(() => this.payment() === 'waiting');
  readonly askAddress = signal(false);
  /** Reading the plan again: until it answers, what is on the screen may be old. */
  readonly rereading = signal(false);
  readonly busy = computed(() => this.step() !== null || this.rereading());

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

  /**
   * The state may be another (the browser's back, a lost answer). If it cannot be read, the old plan
   * leaves the screen with its buttons, and he can only try to read it again.
   */
  readAgain(done?: () => void): void {
    this.step.set(null);
    this.rereading.set(true);
    this.api
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) => {
          this.rereading.set(false);
          this.show(plan);
          done?.();
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.rereading.set(false);
          this.plan.set(null);
          this.failure.set('Não foi possível conferir o seu plano agora.');
          this.state.set('error');
        },
      });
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
    const url = httpsLink(this.plan()?.openInvoice?.payUrl);
    if (!url || this.busy()) return;
    this.step.set('pay');
    this.leave(url, 'pay');
  }

  /**
   * `?pagamento=enviado` proves nothing: only the server says what became of the payment, so the page
   * asks for a while.
   */
  waitForPayment(): void {
    this.payment.set('waiting');
    let tries = 0;
    this.waiting?.unsubscribe();
    this.waiting = timer(CONFIRM_EVERY_MS, CONFIRM_EVERY_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        tries += 1;
        const last = tries >= CONFIRM_TRIES;
        if (last) this.waiting?.unsubscribe();
        const late = () => {
          if (last && this.confirming()) this.payment.set('late');
        };
        this.api
          .get()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (plan) => {
              this.show(plan);
              late();
            },
            error: (err: unknown) => {
              this.apiErrors.claim(err);
              late();
            },
          });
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
          this.unsure(
            'Ainda não confirmamos o cartão novo.',
            'Confira abaixo qual cartão está no plano.',
          );
        },
      });
  }

  /** He gave the address on the page: the checkout goes straight to the payment. */
  addressGiven(): void {
    this.plan.update((plan) => plan && { ...plan, addressMissing: false });
  }

  private show(plan: DriverPlan): void {
    this.plan.set(plan);
    this.state.set('ready');
    if (this.payment() === 'none') return;
    // `NONE`, `TRIAL` and `ENDED` are also what he had before paying: with the payment page still
    // open at the server, they do not say what became of it.
    const active = plan.status === 'ACTIVE';
    if (!active && plan.status !== 'PAYMENT_FAILED' && plan.checkoutPending) return;
    this.payment.set('none');
    this.waiting?.unsubscribe();
    if (active) {
      this.notice.set({ variant: 'success', text: 'Pagamento confirmado. Seu plano está ativo.' });
    } else if (plan.status !== 'PAYMENT_FAILED') {
      this.notice.set({ variant: 'info', text: 'Não há pagamento esperando confirmação.' });
    }
  }

  /** What is not known, and only after a good read where to look. */
  private unsure(text: string, look: string): void {
    this.notice.set({ variant: 'warning', text });
    this.readAgain(() => this.notice.set({ variant: 'warning', text: `${text} ${look}` }));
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
      this.unsure(UNKNOWN[step], 'Confira o seu plano abaixo antes de tentar de novo.');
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
