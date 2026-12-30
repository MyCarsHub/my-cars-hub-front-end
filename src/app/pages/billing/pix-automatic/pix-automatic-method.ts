import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Icon } from '../../../components/core/icon/icon';
import type { BillingSummary } from '../../../types/billing.types';
import { PixAutomaticDesk } from './pix-automatic-desk';
import { pixNotice } from './pix-automatic-view';
import { PixMark } from './pix-mark';

/**
 * Embaixo da forma de pagamento: o aviso do momento e a linha que abre a autorização. Sem o Pix
 * Automático no resumo não desenha nada, nem ocupa espaço na grade (`contents`).
 */
@Component({
  selector: 'app-pix-automatic-method',
  imports: [AlertBanner, Icon, PixMark],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  styleUrl: '../next/billing-rows.css',
  template: `
    @if (!waiting()) {
      @if (notice(); as n) {
        <app-alert-banner [variant]="n.tone" data-testid="pix-auto-notice">
          {{ n.text }}
          @if (n.reread) {
            <button
              type="button"
              class="block min-h-11 font-semibold underline underline-offset-4"
              (click)="desk.rereadNow()"
              data-testid="pix-auto-reread"
            >
              Tentar de novo
            </button>
          }
        </app-alert-banner>
      }
      @if (desk.offer(); as o) {
        <ul class="rows" data-testid="pix-auto-offer">
          <li>
            <button type="button" class="go-row" (click)="desk.show()" data-testid="pix-auto-open">
              <i><app-pix-mark /></i>
              <span>
                @if (o.again) {
                  <b>Autorizar de novo</b>
                  <small>Uma nova autorização do Pix Automático, no app do seu banco.</small>
                } @else {
                  <b>Pagar com Pix Automático</b>
                  <small
                    >Autorize uma vez no app do seu banco. Depois a
                    {{ o.yearly ? 'anuidade' : 'mensalidade' }} sai sozinha, sem cartão.</small
                  >
                }
              </span>
              <app-icon name="chevron-right" />
            </button>
          </li>
        </ul>
      } @else if (desk.first(); as f) {
        <ul class="rows">
          <li>
            <button
              type="button"
              class="go-row"
              (click)="f.kind === 'pay' ? pay.emit() : help.emit()"
              [attr.data-testid]="'pix-auto-' + f.kind"
            >
              <i><app-pix-mark /></i>
              <span>
                <b>{{ f.label }}</b>
                <small>{{ f.detail }}</small>
              </span>
              <app-icon name="chevron-right" />
            </button>
          </li>
        </ul>
      }
    }
  `,
})
export class PixAutomaticMethod {
  protected readonly desk = inject(PixAutomaticDesk);

  readonly summary = input.required<BillingSummary | null>();
  readonly canUpdateCard = input(false);
  /** "Cobrança não paga em 22/12: saldo insuficiente." */
  readonly failure = input<string | null>(null);
  /** A fatura em aberto, antes de autorizar: o "Pagar agora" da página. */
  readonly pay = output<void>();
  /** A ajuda da página. */
  readonly help = output<void>();

  /** De volta do banco, o que o resumo ainda diz é de antes da autorização. */
  protected readonly waiting = computed(() => this.desk.back() === 'waiting');
  protected readonly notice = computed(() =>
    pixNotice(this.summary(), this.canUpdateCard(), this.failure()),
  );
}
