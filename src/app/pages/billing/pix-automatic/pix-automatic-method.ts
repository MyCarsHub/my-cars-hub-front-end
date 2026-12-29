import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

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
        <app-alert-banner [variant]="n.tone" [message]="n.text" data-testid="pix-auto-notice" />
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

  /** De volta do banco, o que o resumo ainda diz é de antes da autorização. */
  protected readonly waiting = computed(() => this.desk.back() === 'waiting');
  protected readonly notice = computed(() =>
    pixNotice(this.summary(), this.canUpdateCard(), this.failure()),
  );
}
