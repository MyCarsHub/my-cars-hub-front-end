import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';

/** Conta: dados de cobrança, ajuda e a saída (desfazer a mudança agendada OU cancelar, nunca as duas). */
@Component({
  selector: 'app-billing-account',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './billing-rows.css',
  template: `
    <section class="block" aria-labelledby="account-title" data-testid="billing-account">
      <header><h2 id="account-title">Conta</h2></header>
      <ul class="rows">
        @if (plansRow()) {
          <li>
            <button type="button" class="go-row" (click)="plans.emit()" data-testid="row-plan">
              <i><app-icon name="refresh" /></i>
              <span><b>Mudar de plano</b><small>Planos e preços</small></span>
              <app-icon name="chevron-right" />
            </button>
          </li>
        }
        <li>
          <a class="go-row" routerLink="/configuracoes">
            <i><app-icon name="building" /></i>
            <span><b>Dados de cobrança</b><small>Razão social, CNPJ e e-mail</small></span>
            <app-icon name="chevron-right" />
          </a>
        </li>
        <li>
          <button type="button" class="go-row" (click)="help.emit()" data-testid="billing-help-wa">
            <i><app-icon name="chat" /></i>
            <span><b>Falar com a gente</b><small>Dúvida sobre plano ou fatura</small></span>
            <app-icon name="chevron-right" />
          </button>
        </li>
        @if (canUndo()) {
          <li>
            <button
              type="button"
              class="go-row"
              [disabled]="busy()"
              (click)="undo.emit()"
              data-testid="row-undo-plan-change"
            >
              <i><app-icon name="undo" /></i>
              <span
                ><b>Desfazer mudança de plano</b
                ><small data-testid="scheduled-change">{{ scheduled() }}</small></span
              >
              <app-icon name="chevron-right" />
            </button>
          </li>
        } @else if (canCancel()) {
          <li>
            <button
              type="button"
              class="go-row danger"
              [disabled]="busy()"
              (click)="leave.emit()"
              data-testid="row-cancel"
            >
              <i><app-icon name="close" /></i>
              <span><b>Cancelar assinatura</b></span>
              <app-icon name="chevron-right" />
            </button>
          </li>
        }
      </ul>
    </section>
  `,
})
export class BillingAccount {
  /** "Muda para Starter mensal em 10/01/2027". */
  readonly scheduled = input<string | null>(null);
  readonly canUndo = input(false);
  readonly canCancel = input(false);
  readonly busy = input(false);
  /** Devendo, os planos não estão na página: esta linha os abre. */
  readonly plansRow = input(false);

  readonly plans = output<void>();
  readonly help = output<void>();
  readonly undo = output<void>();
  /** "Cancelar assinatura": abre a confirmação, não cancela. */
  readonly leave = output<void>();
}
