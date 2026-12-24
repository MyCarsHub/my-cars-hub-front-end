import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MenuRound } from '../../../components/core/actions-menu/menu-round';
import { Icon } from '../../../components/core/icon/icon';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { FeatureFlagsService } from '../../../services/feature-flags.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import type { RentalListItemDto } from '../../../types/rental.types';
import { nationalPhone } from '../../../utils/phone-mask';
import { askedState } from '../open-asked';

/**
 * O menu de um aluguel na lista, no visual novo (pranchas `FolhaAcoes` e `LuxoAcoes`). Iniciar,
 * cancelar e excluir são pedidos à página da lista; o resto é da página do aluguel e abre lá, com as
 * regras de lá (`open-asked.ts`), sem repetir nada aqui.
 */
@Component({
  selector: 'app-rental-row-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataListMenuItem, Icon, MenuRound, RouterLink],
  host: { class: 'contents' },
  template: `
    @let r = rental();
    @let page = ['/alugueis', r.id];
    <a menuRound="money" main [routerLink]="page" [state]="asked.charges">Cobranças</a>
    @if (whatsApp(); as chat) {
      <a menuRound="whatsapp" [href]="chat" target="_blank" rel="noopener">WhatsApp</a>
    }
    <a menuRound="file" [routerLink]="page" [queryParams]="{ step: 'contract' }">Contrato</a>
    <a menuRound="camera" [routerLink]="page" [queryParams]="{ step: inspection() }">Vistoria</a>

    @if (r.status === 'RESERVED' || r.status === 'ACTIVE') {
      <a dataListMenuItem [routerLink]="['/alugueis', r.id, 'editar']"
        ><app-icon name="edit" [size]="24" /> Editar</a
      >
    }
    @if (canActivate()) {
      <button type="button" dataListMenuItem (click)="act.emit('activate')">
        <app-icon name="key" [size]="24" /> Iniciar aluguel
      </button>
    }
    @if (canRenew()) {
      <a dataListMenuItem [routerLink]="page" [state]="asked.renew"
        ><app-icon name="refresh" [size]="24" /> Renovar aluguel</a
      >
    }
    @if (r.status === 'ACTIVE') {
      <a dataListMenuItem [routerLink]="page" [state]="asked.complete"
        ><app-icon name="check" [size]="24" /> Concluir aluguel</a
      >
    }
    <a dataListMenuItem [routerLink]="page" [state]="asked.note"
      ><app-icon name="note" [size]="24" /> Nova anotação</a
    >
    @if (r.status === 'RESERVED') {
      <button type="button" dataListMenuItem (click)="act.emit('cancel')">
        <app-icon name="ban" [size]="24" /> Cancelar
      </button>
    }
    @if (!onlyLooking()) {
      <button type="button" dataListMenuItem="danger" (click)="act.emit('delete')">
        <app-icon name="trash" [size]="24" /> Excluir
      </button>
    }
  `,
})
export class RentalRowActions {
  readonly rental = input.required<RentalListItemDto>();
  /** O do motorista, do cadastro que a lista já tem. Sem um que sirva, não há botão. */
  readonly phone = input<string | null>(null);
  readonly act = output<'activate' | 'cancel' | 'delete'>();

  private readonly flags = inject(FeatureFlagsService);
  /** O suporte que só olha: excluir seria recusado depois de cinco segundos de "excluído". */
  protected readonly onlyLooking = inject(ImpersonationService).readOnly;

  protected readonly asked = {
    charges: askedState('charges'),
    renew: askedState('renew'),
    complete: askedState('complete'),
    note: askedState('note'),
  };

  /** Cobrança automática ativa sozinha quando o pagamento cai; o servidor recusa à mão. */
  protected readonly canActivate = computed(
    () => this.rental().status === 'RESERVED' && this.rental().automaticCharge === false,
  );
  protected readonly canRenew = computed(
    () => this.flags.chargesFlex() && this.rental().status === 'ACTIVE',
  );
  /** A vistoria da vez: a de devolução só existe depois que o aluguel começou. */
  protected readonly inspection = computed(() =>
    this.rental().status === 'ACTIVE' || this.rental().status === 'COMPLETED'
      ? 'checkout'
      : 'checkin',
  );

  protected readonly whatsApp = computed(() => {
    const digits = nationalPhone(this.phone());
    return digits ? `https://wa.me/55${digits}` : null;
  });
}
