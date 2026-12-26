import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  contentChildren,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiNext } from '../../../services/ui-next.service';
import { DataListMenuItem } from '../../lists/data-list/data-list-menu-item';
import { ActionsMenu } from '../actions-menu/actions-menu';
import { Icon } from '../icon/icon';

/**
 * Editar e Excluir de um detalhe. Dois lugares, um por visual, e cada um só se desenha no seu:
 *
 * - hoje: os dois botões, em cima no computador e no fim da página no celular;
 * - visual novo (`menu`, no slot `pageActions` do layout): um só menu de 3 pontos ao lado do título,
 *   em qualquer largura. As outras ações da página entram por projeção, com `dataListMenuItem`,
 *   entre o Editar e o Excluir.
 *
 * @example
 * ```html
 * <app-detail-actions pageActions menu [heading]="d.name" [editRouterLink]="…" (delete)="askDelete()">
 *   <button type="button" dataListMenuItem (click)="invite()"><app-icon name="mail" [size]="24" /> Convidar</button>
 * </app-detail-actions>
 * ```
 */
@Component({
  selector: 'app-detail-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, DataListMenuItem, Icon, RouterLink],
  templateUrl: './detail-actions.html',
  host: {
    '[class]': 'hostClass()',
    // O layout põe o menu na linha do título também no celular.
    '[attr.data-page-menu]': "menu() && next() ? '' : null",
  },
})
export class DetailActions {
  readonly editRouterLink = input<unknown[] | null>(null);
  readonly editDisabled = input<boolean>(false);
  /** Who may not delete has no item at all; `deleteDisabled` is "not now", with its reason. */
  readonly deletable = input(true);
  readonly deleteDisabled = input<boolean>(false);
  readonly deleteDisabledReason = input<string | null>(null);
  /** É o menu de 3 pontos do visual novo. Sem ele, são os botões de hoje. */
  readonly menu = input(false, { transform: booleanAttribute });
  readonly label = input('Ações');
  /** De quem são as ações: o topo da folha no celular. */
  readonly heading = input<string | null>(null);
  readonly subtitle = input<string | null>(null);
  readonly photo = input<string | null>(null);
  readonly delete = output<void>();

  protected readonly next = inject(UiNext).on;
  private readonly others = contentChildren(DataListMenuItem, { descendants: true });
  /** Without one action left, the 3 dots go too. */
  protected readonly hasActions = computed(
    () => !!this.editRouterLink() || this.deletable() || (this.menu() && this.others().length > 0),
  );
  /** No visual que não é o dele, some de vez: vazio, ainda ocuparia o respiro de quem o contém. */
  protected readonly hostClass = computed(() => {
    if (this.menu() !== this.next() || !this.hasActions()) return 'hidden';
    return this.menu() ? 'block shrink-0' : 'block w-full lg:w-auto';
  });

  protected onDelete(): void {
    if (this.deleteDisabled()) return;
    this.delete.emit();
  }
}
