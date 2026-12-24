import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { MenuRound } from '../../../components/core/actions-menu/menu-round';
import { Icon } from '../../../components/core/icon/icon';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { DriverService } from '../../../services/driver.service';
import { FeatureFlagsService } from '../../../services/feature-flags.service';
import { ownedErrors } from '../../../services/http-errors.context';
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
    @if (asking() || whatsApp()) {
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
    <button type="button" dataListMenuItem="danger" (click)="act.emit('delete')">
      <app-icon name="trash" [size]="24" /> Excluir
    </button>
  `,
})
export class RentalRowActions {
  readonly rental = input.required<RentalListItemDto>();
  /** O menu está aberto: só aí o telefone do motorista é buscado. */
  readonly opened = input(false);
  readonly act = output<'activate' | 'cancel' | 'delete'>();

  private readonly drivers = inject(DriverService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly flags = inject(FeatureFlagsService);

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

  private readonly driverId = computed(() => this.rental().driverId);
  /** `undefined`: ainda não se sabe. `null`: não tem, ou não deu para ler; o botão não aparece. */
  private readonly phone = linkedSignal<string, string | null | undefined>({
    source: this.driverId,
    computation: () => undefined,
  });
  protected readonly asking = computed(() => this.phone() === undefined);
  protected readonly whatsApp = computed(() => {
    const digits = nationalPhone(this.phone());
    return digits ? `https://wa.me/55${digits}` : null;
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.driverId();
      if (!this.opened() || untracked(this.phone) !== undefined) return;
      const read = this.drivers
        .getOne(id, ownedErrors())
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (driver) => this.phone.set(driver.contact?.phone ?? null),
          error: () => this.phone.set(null),
        });
      onCleanup(() => read.unsubscribe());
    });
  }
}
