import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { MenuRound } from '../../../components/core/actions-menu/menu-round';
import { Icon } from '../../../components/core/icon/icon';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { AccessService } from '../../../services/access.service';
import { ACTION_ACCESS } from '../../../services/action-access';
import { DriverService } from '../../../services/driver.service';
import { FeatureFlagsService } from '../../../services/feature-flags.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { ImpersonationService } from '../../../services/impersonation.service';
import type { RentalListItemDto } from '../../../types/rental.types';
import { nationalPhone } from '../../../utils/phone-mask';
import { whatsAppLink } from '../due/whatsapp-charge';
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
    @if (access.canSee('CHARGES')) {
      <a menuRound="money" main [routerLink]="page" [state]="asked.charges">Cobranças</a>
    }
    @if (reminds() && !onlyLooking() && !asking() && digits()) {
      <!-- Há o que cobrar: a mensagem pronta, conferida antes (prancha ZapMenu). -->
      <button type="button" menuRound="whatsapp" (click)="remind.emit(digits()!)">WhatsApp</button>
    } @else if (asking() || whatsApp()) {
      <!-- Apagado até o telefone chegar: guarda o lugar, e as outras não andam. -->
      <a
        menuRound="whatsapp"
        class="transition-[opacity,transform]! duration-200! motion-reduce:transition-none!"
        [class.opacity-0]="asking()"
        [class.pointer-events-none]="asking()"
        [attr.role]="asking() ? 'none' : 'menuitem'"
        [attr.aria-hidden]="asking() || null"
        [attr.href]="whatsApp()"
        target="_blank"
        rel="noopener"
        >WhatsApp</a
      >
    }
    <a menuRound="file" [routerLink]="page" [queryParams]="{ step: 'contract' }">Contrato</a>
    @if (access.canSee('INSPECTIONS')) {
      <a menuRound="camera" [routerLink]="page" [queryParams]="{ step: inspection() }">Vistoria</a>
    }

    @if (canChange() && (r.status === 'RESERVED' || r.status === 'ACTIVE')) {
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
    @if (canChange() && r.status === 'ACTIVE') {
      <a dataListMenuItem [routerLink]="page" [state]="asked.complete"
        ><app-icon name="check" [size]="24" /> Concluir aluguel</a
      >
    }
    @if (access.canChange('NOTES')) {
      <a dataListMenuItem [routerLink]="page" [state]="asked.note"
        ><app-icon name="note" [size]="24" /> Nova anotação</a
      >
    }
    @if (r.status === 'RESERVED' && access.meets(needs.rentalCancel)) {
      <button type="button" dataListMenuItem (click)="act.emit('cancel')">
        <app-icon name="ban" [size]="24" /> Cancelar
      </button>
    }
    @if (!onlyLooking() && access.meets(needs.rentalDelete)) {
      <button type="button" dataListMenuItem="danger" (click)="act.emit('delete')">
        <app-icon name="trash" [size]="24" /> Excluir
      </button>
    }
  `,
})
export class RentalRowActions {
  readonly rental = input.required<RentalListItemDto>();
  /**
   * O do motorista, do cadastro que a lista já tem; `null` se lá ele não tem. `undefined`: ele não está
   * entre os carregados (o servidor manda no máximo 100), e aí só ele é lido, quando o menu abre.
   */
  readonly phone = input<string | null | undefined>();
  readonly opened = input(false);
  /**
   * O aluguel tem cobrança vencendo ou em atraso: o WhatsApp abre com a mensagem pronta. Menos para o
   * suporte que só olha: ela sai assinada pela locadora.
   */
  readonly reminds = input(false);
  readonly act = output<'activate' | 'cancel' | 'delete'>();
  /** O telefone do cadastro do motorista, só os dígitos. */
  readonly remind = output<string>();

  private readonly drivers = inject(DriverService);
  private readonly flags = inject(FeatureFlagsService);
  protected readonly access = inject(AccessService);
  protected readonly needs = ACTION_ACCESS;
  protected readonly canChange = computed(() => this.access.canChange('RENTALS'));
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
    () =>
      this.canChange() &&
      this.rental().status === 'RESERVED' &&
      this.rental().automaticCharge === false,
  );
  protected readonly canRenew = computed(
    () => this.canChange() && this.flags.chargesFlex() && this.rental().status === 'ACTIVE',
  );
  /** A vistoria da vez: a de devolução só existe depois que o aluguel começou. */
  protected readonly inspection = computed(() =>
    this.rental().status === 'ACTIVE' || this.rental().status === 'COMPLETED'
      ? 'checkout'
      : 'checkin',
  );

  private readonly driverId = computed(() => this.rental().driverId);
  /** O lido à parte. `null` também quando não deu para ler: o botão não aparece. */
  private readonly read = linkedSignal<string, string | null | undefined>({
    source: this.driverId,
    computation: () => undefined,
  });
  private readonly known = computed(() => {
    // O telefone é do cadastro do motorista: quem não vê motoristas não o lê.
    if (!this.access.canSee('DRIVERS')) return null;
    return this.phone() === undefined ? this.read() : this.phone();
  });
  protected readonly asking = computed(() => this.known() === undefined);
  protected readonly digits = computed(() => nationalPhone(this.known()));
  protected readonly whatsApp = computed(() => {
    const digits = this.digits();
    return digits ? whatsAppLink(digits) : null;
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.driverId();
      if (!this.opened() || !this.asking()) return;
      const reading = this.drivers.getOne(id, ownedErrors()).subscribe({
        next: (driver) => this.read.set(driver.contact?.phone ?? null),
        error: () => this.read.set(null),
      });
      onCleanup(() => reading.unsubscribe());
    });
  }
}
