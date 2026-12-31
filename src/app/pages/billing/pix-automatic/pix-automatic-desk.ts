import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { timeout } from 'rxjs';

import { ApiErrorService } from '../../../services/api-error.service';
import { BillingService } from '../../../services/billing.service';
import { SessionService } from '../../../services/session.service';
import type { BillingSummary } from '../../../types/billing.types';
import {
  PixFailure,
  checkoutTakesPix,
  pixDiscarded,
  pixFailure,
  pixFallsShort,
  pixFirst,
  pixIsWorking,
  pixMethod,
  pixOffer,
  planNotCovered,
} from './pix-automatic-view';
import { pixHold, planLock } from './pix-confirmation';

/** Quem troca a forma de pagamento é o webhook: relê o resumo nesta cadência… */
export const PIX_RETURN_POLL_MS = 4000;
/** …por no máximo este tempo; depois a tela diz que ainda não confirmou e para. */
export const PIX_RETURN_LIMIT_MS = 2 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;
const RETURN_PARAM = 'pix-automatico';
/** Esta aba foi mesmo ao banco. Sem a marca, o endereço da volta foi digitado ou reaberto. */
const ASKED_KEY = 'pixAutomaticAsked';

/**
 * A volta do banco. `done` só com o servidor dizendo que o Pix é a forma de pagamento; `discarded`,
 * quando a espera acabou e ele diz por que a autorização não vale (abriu uma fatura, por exemplo).
 * `short`, autorizado com um máximo que não cobre a próxima cobrança. `quiet`, a volta que esta aba não
 * pediu: consulta sem dizer que espera.
 */
export type PixReturn = 'waiting' | 'quiet' | 'done' | 'short' | 'late' | 'discarded' | 'cancelled';

/**
 * O estado do Pix Automático na Assinatura: a folha, a ida ao banco e a volta. Um por página
 * (`providers` de `Billing`): sair da página para a consulta.
 */
@Injectable()
export class PixAutomaticDesk {
  private readonly billing = inject(BillingService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  private readonly summary = this.billing.summary;

  /** O Pix como forma de pagamento; nulo quando quem paga é o cartão. */
  readonly method = computed(() => pixMethod(this.summary()));
  /** "Pix Automático" onde a página diz por onde sai a próxima cobrança; nulo se ela não vai passar. */
  readonly payer = computed(() => (pixIsWorking(this.summary()) ? 'Pix Automático' : null));
  /** Um pagamento está no banco, ou não deu para ler: nada na página pede para pagar. */
  readonly hold = computed(() => pixHold(this.summary()));
  readonly planLock = computed(() => planLock(this.hold()));
  readonly atCheckout = computed(() => checkoutTakesPix(this.summary()));
  readonly checkoutNote = computed(
    () =>
      this.planLock() ??
      `Pague com ${this.atCheckout() ? 'cartão ou Pix' : 'cartão'}. Cancele quando quiser.`,
  );
  readonly offer = computed(() => pixOffer(this.summary()));
  readonly first = computed(() => pixFirst(this.summary()));
  readonly discarded = computed(() => pixDiscarded(this.summary()));

  /** A troca de plano que a autorização não cobre: o texto da folha que oferece o cartão. */
  readonly planRefusal = signal<string | null>(null);
  readonly open = signal(false);
  readonly busy = signal(false);
  readonly failure = signal<PixFailure | null>(null);
  readonly back = signal<PixReturn | null>(null);

  private returnRead = false;
  private reread: () => void = () => undefined;
  private poll: ReturnType<typeof setInterval> | null = null;
  private deadline = 0;

  constructor() {
    this.destroyRef.onDestroy(() => this.stop());
  }

  show(): void {
    if (!this.offer()) return;
    this.failure.set(null);
    this.open.set(true);
  }

  close(): void {
    this.open.set(false);
    // Uma recusa quer dizer que a página estava desatualizada: relê o que dá para fazer agora.
    if (this.failure()?.retry === false) this.reread();
  }

  /** Pede a página de autorização e vai para ela nesta aba. Nada é cobrado aqui. */
  authorize(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.billing
      .pixAutomaticUrl()
      .pipe(timeout(REQUEST_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (url) => {
          // Continua ocupado até a página sair: um segundo toque pediria outra sessão.
          if (!url) {
            this.fail(null);
            return;
          }
          this.session.setItem(ASKED_KEY, '1');
          this.document.location.assign(url);
        },
        error: (err: unknown) => this.fail(err),
      });
  }

  /** O "voltar" do navegador traz a página como estava, ainda ocupada. */
  cameBack(): void {
    this.session.removeItem(ASKED_KEY);
    this.busy.set(false);
  }

  /** Cada leitura do resumo passa por aqui. `reread` é a leitura da página, que também cuida do resto. */
  read(sum: BillingSummary, reread: () => void): void {
    this.reread = reread;
    if (!this.returnRead) this.readReturn(sum);
    const back = this.back();
    if (back === null || back === 'done' || back === 'short' || back === 'cancelled') return;
    if (pixIsWorking(sum)) {
      this.stop();
      this.back.set('done');
    } else if (back !== 'quiet' && pixFallsShort(sum)) {
      this.stop();
      this.back.set('short');
    } else if (back === 'late' && pixDiscarded(sum)) {
      this.back.set('discarded');
    } else if (back === 'discarded' && !pixDiscarded(sum)) {
      // O motivo passou (a fatura foi paga): a página volta a oferecer a autorização.
      this.back.set(null);
    }
  }

  /** A recusa da troca de plano é desta autorização? Então a folha com o caminho do cartão abre. */
  refusesPlan(code: string | null, message: string | null): boolean {
    this.planRefusal.set(planNotCovered(code, message));
    return this.planRefusal() !== null;
  }

  checkAgain(): void {
    this.wait('waiting');
    this.reread();
  }

  dismissReturn(): void {
    this.stop();
    this.back.set(null);
  }

  rereadNow(): void {
    this.reread();
  }

  /**
   * O endereço é só uma dica, lida uma vez. Digitado ou reaberto, não diz nada na tela: só consulta,
   * porque o celular pode ter aberto a volta fora da aba que foi ao banco.
   */
  private readReturn(sum: BillingSummary): void {
    this.returnRead = true;
    const answer = this.route.snapshot.queryParamMap.get(RETURN_PARAM);
    if (answer === null) return;
    const asked = this.session.getItem(ASKED_KEY) !== null;
    this.session.removeItem(ASKED_KEY);
    void this.router.navigate([], {
      queryParams: { [RETURN_PARAM]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (!sum.pixAutomatic || !sum.canManage) return;
    const working = pixIsWorking(sum);
    if (answer === 'autorizado' && (asked || !working)) this.wait(asked ? 'waiting' : 'quiet');
    else if (answer === 'cancelado' && asked && !working) this.back.set('cancelled');
  }

  private wait(how: 'waiting' | 'quiet'): void {
    this.stop();
    this.back.set(how);
    this.deadline = Date.now() + PIX_RETURN_LIMIT_MS;
    this.poll = setInterval(() => {
      if (Date.now() < this.deadline) {
        this.reread();
        return;
      }
      this.stop();
      if (how === 'quiet') this.back.set(null);
      else this.back.set(this.discarded() ? 'discarded' : 'late');
    }, PIX_RETURN_POLL_MS);
  }

  private stop(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }

  private fail(err: unknown): void {
    this.busy.set(false);
    this.apiErrors.claim(err);
    this.failure.set(pixFailure(err));
  }
}
