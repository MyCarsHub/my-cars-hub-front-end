import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { FineListItem } from '../../types/fine.types';
import { fineRights, mayCharge, mayDecide, mayPay } from './fine-rights';
import { FINE_DETAIL_ACTION_QUERY, FineRowView } from './fine-row';

const MENU_ITEM =
  'flex items-center w-full px-3 min-h-[44px] text-sm text-fg-soft hover:bg-surface-sunken text-left';
const MENU_DANGER =
  'flex items-center w-full px-3 min-h-[44px] text-sm text-rose-600 dark:text-rose-300 ' +
  'hover:bg-rose-50 dark:hover:bg-rose-500/10 text-left';

/**
 * As linhas da lista de Multas (canvas "Multas: redesenho (15/12)", `MultRedLista`):
 *
 * - celular (< md): cada multa é um cartão — placa e modelo com o chip, a infração, e
 *   "motorista · vence" com o valor;
 * - iPad (md): uma linha — placa, infração com "motorista · vence" embaixo, valor, chip, ⋮;
 * - computador (xl): as sete colunas Veículo, Infração, Motorista, Vencimento, Valor, Status, ⋮.
 *
 * A cor só no chip; nada de linha entre as informações (só espaço). A placa é texto, não
 * desenho de placa. Tocar a linha abre o detalhe; o ⋮ (`app-actions-menu`) tem as ações.
 */
@Component({
  selector: 'app-fines-list-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, ActionsMenu, StatusChip],
  host: { class: 'block min-w-0' },
  template: `
    <!-- Celular: cartões -->
    <ul class="md:hidden flex flex-col gap-3" aria-label="Multas">
      @for (r of rows(); track r.fine.id; let i = $index) {
        <li>
          <!--
            O cartão não é um link (ele contém o ⋮): o link é a placa, esticado sobre o cartão
            por um ::after; o ⋮ fica acima dele (relative z-10) e segue um botão à parte.
          -->
          <article
            data-fine-card
            class="enter-up press press-soft relative flex flex-col gap-1.5 rounded-2xl bg-surface p-4 pr-2
                   cursor-pointer"
            [style.--stagger-i]="i"
          >
            <div class="flex items-center justify-between gap-3">
              <p class="min-w-0 truncate">
                <a
                  data-fine-card-link
                  [routerLink]="['/multas', r.fine.id]"
                  [attr.aria-label]="r.ariaLabel"
                  class="focus:outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']
                         focus-visible:after:ring-2 focus-visible:after:ring-primary-400"
                >
                  <span class="text-[15px] font-semibold text-fg tabular-nums">{{ r.plate }}</span>
                  <span class="ml-1.5 text-[13px] text-fg-subtle">{{ r.model }}</span>
                </a>
              </p>
              <div class="relative z-10 flex items-center gap-1 shrink-0">
                <app-status-chip [tone]="r.status.tone" size="sm" data-fine-status>{{ r.status.label }}</app-status-chip>
                <ng-container [ngTemplateOutlet]="menu" [ngTemplateOutletContext]="{ $implicit: r }" />
              </div>
            </div>
            <p class="text-[15px] text-fg-body pr-2">{{ r.fine.description }}</p>
            <p class="flex items-baseline justify-between gap-3 pr-2 text-[13px] text-fg-subtle">
              <span class="min-w-0 truncate">{{ r.meta }}</span>
              <span class="text-[15px] font-semibold text-fg tabular-nums whitespace-nowrap">{{ r.amount }}</span>
            </p>
          </article>
        </li>
      }
    </ul>

    <!-- iPad e computador: linhas -->
    <div class="hidden md:block" role="table" aria-label="Multas">
      <div role="row" class="hidden xl:grid {{ grid }} px-3 py-2 text-xs font-medium uppercase tracking-wide text-fg-subtle">
        <span role="columnheader">Veículo</span>
        <span role="columnheader">Infração</span>
        <span role="columnheader">Motorista</span>
        <span role="columnheader">Vencimento</span>
        <span role="columnheader" class="text-right">Valor</span>
        <span role="columnheader">Status</span>
        <span role="columnheader"><span class="sr-only">Ações</span></span>
      </div>
      @for (r of rows(); track r.fine.id; let i = $index) {
        <div
          data-fine-row
          role="row"
          tabindex="0"
          class="enter-up press press-soft grid {{ grid }} items-center min-h-[64px] px-3 py-2.5 rounded-xl
                 cursor-pointer text-sm text-fg-soft hover:bg-canvas focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400"
          [style.--stagger-i]="i"
          [attr.aria-label]="r.ariaLabel"
          (click)="opened.emit(r.fine)"
          (keydown.enter)="opened.emit(r.fine)"
          (keydown.space)="$event.preventDefault(); opened.emit(r.fine)"
        >
          <div role="cell" class="min-w-0">
            <p class="text-[15px] font-semibold text-fg tabular-nums">{{ r.plate }}</p>
            <p class="text-[13px] text-fg-subtle truncate">{{ r.model }}</p>
          </div>
          <div role="cell" class="min-w-0">
            <p class="text-[15px] text-fg-body truncate">{{ r.fine.description }}</p>
            <p class="xl:hidden text-[13px] text-fg-subtle truncate">{{ r.meta }}</p>
          </div>
          <div role="cell" class="hidden xl:block min-w-0 truncate">{{ r.driver }}</div>
          <div role="cell" class="hidden xl:block tabular-nums">{{ r.due }}</div>
          <div role="cell" class="text-right text-[15px] font-semibold text-fg tabular-nums whitespace-nowrap">
            {{ r.amount }}
          </div>
          <div role="cell" class="min-w-0">
            <app-status-chip [tone]="r.status.tone" size="sm" [wrap]="true" data-fine-status>{{ r.status.label }}</app-status-chip>
          </div>
          <div role="cell" class="flex justify-end">
            <ng-container [ngTemplateOutlet]="menu" [ngTemplateOutletContext]="{ $implicit: r }" />
          </div>
        </div>
      }
    </div>

    <ng-template #menu let-r>
      @if (can.any()) {
      <app-actions-menu label="Ações da multa" [menuWidth]="208">
        @if (mayDecide(can, r.fine)) {
          <button type="button" role="menuitem" data-fine-decide [class]="menuItem" (click)="decide.emit(r.fine)">
            Decidir quem paga
          </button>
        }
        <!-- O detalhe abre já na ação: ?acao=cobrar / ?acao=paga (FINE_DETAIL_ACTION_QUERY). -->
        @if (mayCharge(can, r)) {
          <a role="menuitem" data-fine-charge [routerLink]="['/multas', r.fine.id]" [queryParams]="chargeQuery" [class]="menuItem">
            Cobrar do motorista
          </a>
        }
        @if (mayPay(can, r.fine)) {
          <a role="menuitem" data-fine-paid [routerLink]="['/multas', r.fine.id]" [queryParams]="paidQuery" [class]="menuItem">
            Marcar como paga
          </a>
        }
        @if (can.change()) {
          <a role="menuitem" [routerLink]="['/multas', r.fine.id, 'editar']" [class]="menuItem">Editar</a>
        }
        @if (can.remove()) {
          <button type="button" role="menuitem" [class]="menuDanger" (click)="remove.emit(r.fine)">Excluir</button>
        }
      </app-actions-menu>
      }
    </ng-template>
  `,
})
export class FinesListRows {
  readonly rows = input.required<readonly FineRowView[]>();
  readonly opened = output<FineListItem>();
  readonly decide = output<FineListItem>();
  readonly remove = output<FineListItem>();

  protected readonly can = fineRights();
  protected readonly mayDecide = mayDecide;
  protected readonly mayCharge = mayCharge;
  protected readonly mayPay = mayPay;

  /** iPad: 5 colunas; computador (xl): as 7 do canvas. Classes inteiras para o Tailwind achar. */
  protected readonly grid =
    'gap-x-3 grid-cols-[104px_minmax(0,1fr)_112px_140px_44px] ' +
    'xl:gap-x-4 xl:grid-cols-[104px_minmax(0,1fr)_160px_104px_112px_136px_44px]';
  protected readonly chargeQuery = { [FINE_DETAIL_ACTION_QUERY.param]: FINE_DETAIL_ACTION_QUERY.charge };
  protected readonly paidQuery = { [FINE_DETAIL_ACTION_QUERY.param]: FINE_DETAIL_ACTION_QUERY.paid };
  protected readonly menuItem = MENU_ITEM;
  protected readonly menuDanger = MENU_DANGER;
}
