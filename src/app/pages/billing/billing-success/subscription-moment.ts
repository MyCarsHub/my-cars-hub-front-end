import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';
import type { AddCompanyReturnNote } from '../../../services/add-company-return-note';
import { BillingService } from '../../../services/billing.service';
import { SessionService } from '../../../services/session.service';
import type { BillingSummary, SubscriptionResponse } from '../../../types/billing.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatFullDate, parseServerTime } from '../../../utils/server-time';
import { displayPlanName, formatCents } from '../billing-format';

/** Acima disto as bolinhas viram textura: só o número conta. */
const MAX_DOTS = 104;
/** A fatura nasce junto do período; a folga cobre o relógio dos dois lados. */
const SAME_PAYMENT_MS = 60 * 60 * 1000;

/**
 * "Seu Pro está ativo": a tela cheia depois do pagamento confirmado (prancha AssinaturaAtivadaTela).
 * Quem decide que foi pago é o `BillingSuccess`; aqui só aparece o que o servidor respondeu, e a
 * linha sem dado some. O valor pago é o da FATURA, já com o cupom, nunca o preço de tabela.
 *
 * É um `dialog` modal: cobre o menu do app e tira ele do teclado e do leitor de tela.
 */
@Component({
  selector: 'app-subscription-moment',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  templateUrl: './subscription-moment.html',
  styleUrl: './subscription-moment.css',
})
export class SubscriptionMoment implements OnInit {
  private readonly billing = inject(BillingService);
  private readonly session = inject(SessionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly subscription = input.required<SubscriptionResponse>();
  /** De volta do pagamento de "Adicionar locadora": a sessão já está na empresa nova. */
  readonly added = input<AddCompanyReturnNote | null>(null);

  private readonly summary = signal<BillingSummary | null>(null);

  protected readonly plan = computed(
    () => displayPlanName(this.subscription().planName) || 'plano',
  );
  protected readonly company = computed(
    () => this.added()?.companyName || this.session.getItem('selectedCompanyName') || '',
  );
  protected readonly initial = computed(() => this.company().trim().charAt(0).toUpperCase());

  protected readonly since = computed(() => {
    const start = parseServerTime(this.subscription().currentPeriodStart);
    return start ? formatFullDate(start) : null;
  });

  /** O período acabou de começar. Fora disso a página foi só reaberta, e ela não anuncia pagamento. */
  protected readonly justStarted = computed(() => {
    const start = parseServerTime(this.subscription().currentPeriodStart)?.getTime();
    return start !== undefined && Date.now() - start < SAME_PAYMENT_MS;
  });

  /** Uma bolinha por vaga: acesa a livre, apagada a que já tem carro. */
  protected readonly slots = computed(() => {
    const usage = this.summary()?.usage;
    const limit = usage?.vehicleLimit;
    if (!usage || !limit) return null;
    const total = limit + (usage.bonusVehicles ?? 0);
    const free = Math.max(0, total - usage.vehicles);
    return {
      total,
      free: free === total ? 'todas livres' : free === 1 ? '1 livre' : `${free} livres`,
      dots: total > MAX_DOTS ? [] : Array.from({ length: total }, (_, i) => i < free),
    };
  });

  /** A fatura paga deste período. Sem ela (o provedor ainda não listou), a linha não aparece. */
  protected readonly paid = computed(() => {
    const start = parseServerTime(this.subscription().currentPeriodStart)?.getTime();
    if (start === undefined) return null;
    for (const invoice of this.summary()?.invoices ?? []) {
      const at = parseServerTime(invoice.createdAt);
      if (invoice.status !== 'PAID' || !at || at.getTime() < start - SAME_PAYMENT_MS) continue;
      const today = todayInBusinessTz(at) === todayInBusinessTz();
      return {
        label: today ? 'Pago hoje' : `Pago em ${formatFullDate(at)}`,
        value: formatCents(invoice.amountCents),
      };
    }
    return null;
  });

  protected readonly next = computed(() => {
    const summary = this.summary();
    const at = parseServerTime(summary?.currentPeriodEnd);
    if (!summary || !at || summary.cancelAtPeriodEnd) return null;
    const cents = summary.nextChargeAmountCents;
    return cents == null ? formatFullDate(at) : `${formatFullDate(at)}, ${formatCents(cents)}`;
  });

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      // Sem suporte a `showModal` a tela abre igual, só que sem prender o foco.
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    });
  }

  ngOnInit(): void {
    // Sem o resumo a confirmação continua de pé: só as vagas e os valores ficam de fora.
    this.billing
      .loadSummary()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (summary) => this.summary.set(summary), error: () => void 0 });
  }
}
