import { ChangeDetectionStrategy, Component, computed, input, output, viewChild } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { formatBrl } from '../../../pipes/brl.pipe';
import type { ExtraChargeAction, ExtraChargeRow } from '../../../types/admin-extra-charges.types';
import { ACTION_COPY, kindLabel, periodLabel } from './extras-copy';

/**
 * Folha de confirmação de Adotar / Retirar / Cancelar: o que vai acontecer, a linha e o aviso
 * de que o Stripe é relido. Um 409 deixa a folha aberta com o aviso que veio da API e sem o
 * botão de confirmar; a lista é relida por trás (a retirada pode já ter apagado o item no Stripe).
 */
@Component({
  selector: 'app-extra-action-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, BottomSheet, KvList],
  template: `
    <app-bottom-sheet
      [title]="copy().title"
      [subtitle]="copy().lead"
      [busy]="busy()"
      (closed)="closed.emit()"
    >
      <div class="flex flex-col gap-3.5 pb-1" data-testid="extra-sheet">
        <dl appKvList class="rounded-xl bg-canvas !px-3.5 !py-1.5">
          <div><dt>Empresa</dt><dd>{{ row().companyName ?? 'Empresa sem nome' }}</dd></div>
          <div><dt>Tipo</dt><dd>{{ kind() }}</dd></div>
          <div><dt>Período</dt><dd>{{ period() }}</dd></div>
          <div><dt>Valor</dt><dd>{{ amount() }}</dd></div>
          @if (row().stripeInvoiceItemId; as item) {
            <div><dt>Item no Stripe</dt><dd class="font-mono text-[13px]">{{ item }}</dd></div>
          }
        </dl>
        @if (conflict(); as message) {
          <app-alert-banner variant="warning" [message]="message" data-testid="extra-sheet-conflict" />
        } @else {
          <p class="text-[13.5px] leading-normal text-fg-soft">{{ copy().note }}</p>
        }
      </div>
      <div sheetFooter class="flex flex-col gap-2 pt-2 lg:flex-row-reverse lg:justify-start">
        @if (!conflict()) {
          <button
            type="button"
            data-testid="extra-sheet-confirm"
            class="press min-h-12 rounded-xl bg-primary-500 px-4 text-[15px] font-semibold text-white
                   hover:bg-primary-600 disabled:opacity-40
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            [disabled]="busy()"
            [attr.aria-busy]="busy()"
            (click)="confirmed.emit()"
          >
            {{ busy() ? 'Conferindo o Stripe…' : copy().confirm }}
          </button>
        }
        <button
          type="button"
          data-testid="extra-sheet-back"
          class="press min-h-12 rounded-xl bg-surface-sunken px-4 text-[15px] font-semibold text-fg
                 hover:bg-surface-strong disabled:opacity-40
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="busy()"
          (click)="close()"
        >
          Voltar
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class ExtraActionSheet {
  readonly row = input.required<ExtraChargeRow>();
  readonly action = input.required<ExtraChargeAction>();
  readonly busy = input(false);
  /** Mensagem do 409: o Stripe disse outra coisa ao reler. */
  readonly conflict = input<string | null>(null);
  readonly confirmed = output<void>();
  readonly closed = output<void>();

  private readonly sheet = viewChild.required(BottomSheet);

  protected readonly copy = computed(() => ACTION_COPY[this.action()]);
  protected readonly kind = computed(() => kindLabel(this.row().kind));
  protected readonly period = computed(() => periodLabel(this.row().periodMonth));
  protected readonly amount = computed(() => formatBrl(this.row().amountCents));

  /** Fecha com a animação; `closed` sai no fim dela. */
  close(): void {
    this.sheet().requestClose(true);
  }
}
