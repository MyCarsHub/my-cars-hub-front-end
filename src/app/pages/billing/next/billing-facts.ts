import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';
import type { BillingSummary } from '../../../types/billing.types';
import { formatDayMonth, formatMonthShort } from '../../../utils/server-time';
import { finesFact, heroBreakdown, listAddsToCards } from '../billing-charges';
import { brandName, formatCents } from '../billing-format';
import { BillingWhatYouPay } from '../billing-what-you-pay/billing-what-you-pay';
import type { StageMoney } from './stage-view';

/** "R$ 1.234,56" repartido para o número grande. */
function money(cents: number): StageMoney {
  const text = formatCents(cents).replace(/^R\$\s*/, '');
  return { reais: text.slice(0, -3), cents: text.slice(-2) };
}

/**
 * Próxima cobrança, cartão e buscas de multas (prancha AssinaturaTela), e a lista "O que você paga"
 * quando ela conta algo que os três não contam (cupom, bônus, ajuste). Os valores são os do servidor.
 */
@Component({
  selector: 'app-billing-facts',
  imports: [RouterLink, Icon, BillingWhatYouPay],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './billing-facts.html',
  styleUrl: './billing-facts.css',
})
export class BillingFacts {
  readonly summary = input.required<BillingSummary | null>();
  readonly loaded = input(false);
  /** O dia da próxima cobrança; nulo quando não há (devendo ou cancelamento marcado). */
  readonly chargeAt = input<Date | null>(null);
  readonly amount = input<StageMoney | null>(null);
  readonly yearly = input(false);
  /** "Visa final 4242 recusado em 10/12: saldo insuficiente." */
  readonly failure = input<string | null>(null);
  readonly canUpdateCard = input(false);
  readonly cardBusy = input(false);
  readonly updateCard = output<void>();

  protected readonly charge = computed(() => {
    const at = this.chargeAt();
    if (!at) return null;
    const [day, month] = formatDayMonth(at).split('/');
    return {
      day,
      month: formatMonthShort(at),
      amount: this.amount(),
      when: this.yearly()
        ? `Todo ano em ${day}/${month}, cobrança anual`
        : `Todo dia ${Number(day)}, cobrança mensal`,
      /** Cada valor numa peça só: "R$" não fica sozinho no fim da linha. */
      math: heroBreakdown(this.summary())?.replace(/R\$ /g, 'R$\u00A0') ?? null,
    };
  });

  protected readonly card = computed(() => {
    const pm = this.summary()?.paymentMethod;
    if (!pm?.last4) return null;
    const expiry =
      pm.expMonth && pm.expYear
        ? `, vence em ${String(pm.expMonth).padStart(2, '0')}/${pm.expYear}`
        : '';
    return { last4: pm.last4, text: `${brandName(pm.brand)}${expiry}.` };
  });

  protected readonly fines = computed(() => {
    const fact = finesFact(this.summary());
    return fact && { ...money(fact.cents), text: fact.text };
  });

  protected readonly showsList = computed(() => listAddsToCards(this.summary()));
}
