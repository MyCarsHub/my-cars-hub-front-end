import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { animate, style, transition, trigger } from '@angular/animations';
import { BlockReason } from '../../types/billing-access.types';
import { TOP_RANK, raiseAboveAll, stayAbove } from '../core/bottom-sheet/top-layer';
import { ScrollLock } from '../core/overlay/scroll-lock.service';
import { PLAN_CAPACITY } from '../../utils/plan-limits';
import { PLAN_PRICES } from '../../pages/landing/landing-plans';
import { PlanIntent, PlanIntentService } from '../../services/plan-intent.service';
import { UiNext } from '../../services/ui-next.service';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { Button } from '../core/button/button';

interface PaywallCopy {
  title: string;
  body: string;
  cta: string;
}

/** One paid plan as the trial-over sheet lists it: "Starter · Até 15 carros · R$ 79,90 por mês". */
interface PaywallPlanRow {
  tier: PlanIntent;
  name: string;
  cap: string;
  price: string;
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * The real plans instead of "Assine o PRO" (canvas "Onboarding: fluxo revisado (07/12)",
 * OnbFxTestePaywallProp). Prices and caps come from the same copies of the `plans` table the
 * landing reads (`PLAN_PRICES`, `PLAN_CAPACITY`): never typed here.
 */
const TRIAL_OVER_PLANS: readonly PaywallPlanRow[] = [
  {
    tier: 'STARTER',
    name: 'Starter',
    cap: `Até ${PLAN_CAPACITY.STARTER.vehicles} carros`,
    price: BRL.format(PLAN_PRICES.starterMonthly),
  },
  {
    tier: 'PRO',
    name: 'Pro',
    cap: `Até ${PLAN_CAPACITY.PRO.vehicles} carros`,
    price: BRL.format(PLAN_PRICES.proMonthly),
  },
  {
    tier: 'SCALE',
    name: 'Scale',
    cap: `Até ${PLAN_CAPACITY.SCALE.vehicles} carros`,
    price: BRL.format(PLAN_PRICES.scaleMonthly),
  },
];

const CTA_SEE_PLANS = 'Ver planos';
const CTA_UNDERSTOOD = 'Entendi';
const CTA_PAY_NOW = 'Pagar agora';

/**
 * Quem NÃO é o dono não pode regularizar o plano (a rota `/billing` é `roleGuard(['OWNER'])`
 * e o backend recusa as escritas), então a tela não manda assinar: diz quem resolve. Uma
 * cópia só para todos os motivos, porque a pessoa não tem o que fazer com a diferença entre
 * "teste terminou" e "pagamento pendente" — o próximo passo é o mesmo.
 */
const NON_OWNER_COPY: PaywallCopy = {
  title: 'Esta empresa está sem plano ativo',
  body: 'Só o dono da empresa pode regularizar o plano. Fale com ele para voltar a usar o MyCarsHub.',
  cta: CTA_UNDERSTOOD,
};

@Component({
  selector: 'app-paywall-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button],
  templateUrl: './paywall-dialog.html',
  styles: `
    /* Desfaz o que o navegador põe em todo popover; sem o atributo nada disto se aplica. */
    [popover] {
      width: auto; height: auto; margin: 0; border: 0; padding: 0;
      background: none; color: inherit; overflow: visible;
    }
    /* Atraso (mockup 07): borda acesa no tom de bloqueio, mesma receita do cartão de status. */
    .paused { isolation: isolate; overflow: visible; }
    .paused::before {
      content: ''; position: absolute; inset: -1px; border-radius: inherit; padding: 2px; pointer-events: none;
      background: linear-gradient(180deg, rgba(194, 47, 0, 0.45) 0%, rgba(225, 29, 72, 0.7) 55%, #E11D48 100%);
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
      -webkit-mask-composite: xor; mask-composite: exclude;
    }
    .paused::after {
      content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 140px; z-index: -1; pointer-events: none;
      border-radius: inherit; background: radial-gradient(75% 95% at 50% 100%, rgba(225, 29, 72, 0.14), transparent 72%);
    }
    .paywall-kv { margin: 0; border: 1px solid var(--color-edge); border-radius: 12px; }
    .paywall-kv div { display: flex; justify-content: space-between; gap: 12px; padding: 12px 16px; font-size: 14.5px; }
    .paywall-kv dt { color: var(--color-fg-subtle); }
    .paywall-kv dd { margin: 0; color: var(--color-fg); font-weight: 600; font-family: var(--font-mono); }
  `,
  animations: [
    trigger('backdrop', [
      transition(':enter', [
        style({ opacity: 0 }),
        animate('180ms ease-out', style({ opacity: 1 })),
      ]),
      transition(':leave', [animate('160ms ease-in', style({ opacity: 0 }))]),
    ]),
    trigger('sheet', [
      transition(':enter', [
        style({ opacity: 0, transform: 'translateY(24px)' }),
        animate(
          '260ms cubic-bezier(0.4, 0, 0.2, 1)',
          style({ opacity: 1, transform: 'translateY(0)' }),
        ),
      ]),
      transition(':leave', [
        animate(
          '180ms cubic-bezier(0.4, 0, 0.2, 1)',
          style({ opacity: 0, transform: 'translateY(24px)' }),
        ),
      ]),
    ]),
  ],
})
export class PaywallDialog {
  protected readonly next = inject(UiNext).on;
  protected readonly textAction =
    'press min-h-11 w-full rounded-button px-5 text-base text-fg-muted hover:text-fg ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

  open = input.required<boolean>();
  reason = input<BlockReason | null>(null);
  /** When true, no backdrop-close, no dismiss button. */
  hardBlock = input<boolean>(true);
  /**
   * `true` only for the OWNER — the one role that can open `/billing`. Defaults to `true`
   * so a caller that never passes it keeps the subscribe copy and CTA.
   */
  canRegularize = input<boolean>(true);
  /** "Starter" — plano da fatura em aberto (atraso). */
  planName = input<string | null>(null);
  /** "R$ 79,90" — valor em aberto (atraso). */
  amountDue = input<string | null>(null);

  /** OWNER pressed the plans CTA: the host navigates to `/billing`. */
  confirmed = output<void>();
  /** Non-owner pressed "Entendi": the host only closes the dialog, it navigates nowhere. */
  acknowledged = output<void>();
  dismissed = output<void>();
  /** Atraso: "Trocar cartão". */
  changeCard = output<void>();
  /** Atraso: "Falar com o suporte". */
  contactSupport = output<void>();

  private readonly lock = inject(ScrollLock);
  private readonly layer = viewChild<ElementRef<HTMLElement>>('layer');

  constructor() {
    // Uma folha aberta não pode esconder o bloqueio. A trava avisa a pilha de folhas que há algo por
    // cima delas: param de responder ao Esc e ao Tab até ele fechar.
    afterRenderEffect((onCleanup) => {
      const layer = this.layer()?.nativeElement;
      if (layer && raiseAboveAll(layer, TOP_RANK.paywall)) onCleanup(this.lock.hold());
    });
    // O que abre depois (uma novidade, outra folha) também não.
    inject(DestroyRef).onDestroy(
      stayAbove(inject(DOCUMENT), TOP_RANK.paywall, () => this.layer()?.nativeElement ?? null),
    );
  }

  /** Dono com fatura em aberto: o paywall vira a folha "Acesso pausado". */
  protected readonly paymentPaused = computed(() => {
    const r = this.reason();
    return this.canRegularize() && (r === 'PAYMENT_FAILED' || r === 'PAST_DUE');
  });

  protected readonly copy = computed<PaywallCopy>(() => {
    if (!this.canRegularize()) return NON_OWNER_COPY;
    switch (this.reason()) {
      case 'TRIAL_EXPIRED':
        return {
          title: 'Seu teste grátis terminou',
          body: 'Escolha um plano para continuar. Seus carros, motoristas e aluguéis continuam salvos.',
          cta: CTA_SEE_PLANS,
        };
      case 'PAYMENT_FAILED':
      case 'PAST_DUE': {
        // Mockup 07: quem deve vai direto para o pagamento, nunca para a grade
        // de planos (onde o plano atual aparece desabilitado — beco sem saída).
        const plan = this.planName();
        return {
          title: 'Acesso pausado',
          body: plan
            ? `A fatura do plano ${plan} não foi paga. Seus carros, motoristas e cobranças continuam salvos.`
            : 'A fatura da assinatura não foi paga. Seus carros, motoristas e cobranças continuam salvos.',
          cta: CTA_PAY_NOW,
        };
      }
      case 'SUBSCRIPTION_CANCELED':
        return {
          title: 'Sua assinatura foi cancelada',
          body: 'Você não deve nada. Escolha um plano para voltar a usar a plataforma.',
          cta: CTA_SEE_PLANS,
        };
      case 'CANCELED':
        return {
          title: 'Sua assinatura foi cancelada',
          body: 'Escolha um plano para retomar o acesso completo à plataforma.',
          cta: CTA_SEE_PLANS,
        };
      case 'NO_SUBSCRIPTION':
      default:
        return {
          title: 'Escolha um plano para começar',
          body: 'Você precisa de um plano ativo para acessar sua conta.',
          cta: CTA_SEE_PLANS,
        };
    }
  });

  private readonly planIntent = inject(PlanIntentService);

  /**
   * "Sua escolha" (canvas 7d): o plano pago que a pessoa escolheu na landing, lido do mesmo
   * armazenamento da intenção (`PlanIntentService`), sem apagá-lo. Relido quando a folha
   * abre ou o motivo muda. Sem intenção guardada, nenhuma linha é marcada.
   */
  protected readonly chosenTier = computed<PlanIntent | null>(() =>
    this.open() && this.trialPlans().length ? this.planIntent.peek() : null,
  );

  /** Dono com o teste vencido: a folha lista os planos reais acima de "Ver planos". */
  protected readonly trialPlans = computed<readonly PaywallPlanRow[]>(() =>
    this.canRegularize() && this.reason() === 'TRIAL_EXPIRED' ? TRIAL_OVER_PLANS : [],
  );

  protected onConfirm(): void {
    if (this.canRegularize()) this.confirmed.emit();
    else this.acknowledged.emit();
  }

  protected onDismiss(): void {
    if (this.hardBlock()) return;
    this.dismissed.emit();
  }

  protected onBackdropClick(): void {
    if (this.hardBlock()) return;
    this.dismissed.emit();
  }
}
