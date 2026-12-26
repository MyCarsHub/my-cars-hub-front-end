import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BottomSheet } from '../../../../components/core/bottom-sheet/bottom-sheet';
import { formatBrl } from '../../../../pipes/brl.pipe';
import { AccessService } from '../../../../services/access.service';
import { ACTION_ACCESS } from '../../../../services/action-access';
import { FineLookupService } from '../../../../services/fine-lookup.service';
import { ROUTE_ACCESS } from '../../../../services/route-access';
import { UiNext } from '../../../../services/ui-next.service';
import type { IconName } from '../../../../components/core/icon/icon-set';
import { ActionsMenu } from '../../../../components/core/actions-menu/actions-menu';
import { VehicleStatus } from '../../../../types/vehicle.types';
import { VehicleActionBody } from './vehicle-action-body';

export type VehicleStatusTarget = 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE';

/** Por que Marcar em manutenção e Marcar inativo não respondem enquanto há aluguel. */
export const RENTED_LOCK_REASON = 'Encerre o aluguel para alterar';

/** Excluir travado pelo aluguel: a mesma frase do `app-detail-actions` de antes. */
export const RENTED_DELETE_REASON = 'Veículo está alugado. Finalize o aluguel para excluir.';

/** Visual novo: a mesma regra, na frase curta que cabe embaixo do nome. */
export const RENTED_DELETE_HINT = 'Finalize o aluguel para excluir';

/** No vendido a frase longa fica no `title`; aqui ela se repetiria em cada item. */
export const SOLD_LOCK_HINT = 'Desfaça a venda para alterar';

interface StatusItem {
  readonly target: VehicleStatusTarget;
  readonly label: string;
  readonly glyph: IconName;
  /** Frase curta embaixo do item travado; `null` com o item livre. */
  readonly hint: string | null;
  /** Frase inteira do `title`; `null` com o item livre. */
  readonly reason: string | null;
}

const ITEM =
  'flex min-h-11 w-full flex-col justify-center gap-0.5 px-3 py-2 text-left text-sm no-underline ' +
  'hover:bg-surface-muted disabled:cursor-default disabled:opacity-55 disabled:hover:bg-transparent ' +
  // Visual novo: ícone na frente; travado, apagam o ícone e o nome, e o motivo continua legível.
  'next:flex-row next:items-center next:justify-start next:gap-4 next:disabled:opacity-100 ' +
  'next:disabled:[&_app-icon]:opacity-50 next:disabled:[&_[data-label]]:opacity-50';

/**
 * Todas as ações do carro no menu de 3 pontos (VdCel e VdDesk, 19/12), igual no celular e no
 * computador. Editar e Excluir moram aqui por pedido do dono (19/12): o detalhe do veículo é a
 * exceção da regra que os deixa em `app-detail-actions`.
 *
 * Item travado continua visível, desligado e com o motivo embaixo: esconder faria o operador
 * procurar um bug onde existe uma regra. Quem chama a API é a página.
 */
@Component({
  selector: 'app-vehicle-actions-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, BottomSheet, NgTemplateOutlet, RouterLink, VehicleActionBody],
  host: {
    class: 'inline-flex',
    '(pointerdown)': 'loadPrice()',
    '(focusin)': 'loadPrice()',
  },
  template: `
    @if (!hasActions()) {
      <!-- Sem nenhuma ação para esta pessoa, sem botão. -->
    } @else if (variant() === 'sheet' && !next()) {
      <!-- Celular (VdCel): o menu abre como folha de baixo. No visual novo, o próprio
           app-actions-menu faz isso. -->
      <button
        type="button"
        aria-label="Ações do veículo"
        aria-haspopup="dialog"
        [attr.aria-expanded]="sheetOpen()"
        class="press grid h-11 w-11 place-items-center rounded-full bg-surface text-fg
               focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400"
        (click)="sheetOpen.set(true)"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      @if (sheetOpen()) {
        <app-bottom-sheet title="Ações do veículo" (closed)="sheetOpen.set(false)">
          <div
            role="menu"
            aria-label="Ações do veículo"
            class="-mx-2 flex flex-col"
            (click)="onSheetClick($event)"
          >
            <ng-container [ngTemplateOutlet]="items" />
          </div>
        </app-bottom-sheet>
      }
    } @else {
      <app-actions-menu
        label="Ações do veículo"
        [page]="variant() === 'sheet'"
        [heading]="heading()"
        [subtitle]="subtitle()"
        [photo]="photo()"
        [menuWidth]="288"
        [pop]="true"
      >
        <ng-container [ngTemplateOutlet]="items" />
      </app-actions-menu>
    }

    <ng-template #items>
      @if (!canChange()) {
        <!-- Quem só vê o carro: nada que o muda. -->
      } @else if (sold()) {
        <button
          type="button"
          role="menuitem"
          data-menu="edit"
          [class]="item"
          disabled
          [attr.title]="lockReason()"
        >
          <app-vehicle-action-body glyph="edit" label="Editar" [hint]="soldHint" />
        </button>
      } @else {
        <a
          role="menuitem"
          data-menu="edit"
          [class]="item"
          [routerLink]="['/veiculos', vehicleId(), 'editar']"
        >
          <app-vehicle-action-body glyph="edit" label="Editar" />
        </a>
      }
      @if (canChangePhoto()) {
        <button
          type="button"
          role="menuitem"
          data-menu="photo"
          [class]="item"
          (click)="changePhoto.emit()"
        >
          <app-vehicle-action-body glyph="image" label="Trocar foto" />
        </button>
      }
      @for (s of statusItems(); track s.target) {
        <button
          type="button"
          role="menuitem"
          [attr.data-menu]="'status-' + s.target"
          [class]="item"
          [disabled]="busy() || !!s.reason"
          [attr.title]="s.reason"
          (click)="transition.emit(s.target)"
        >
          <app-vehicle-action-body [glyph]="s.glyph" [label]="s.label" [hint]="s.hint" />
        </button>
      }
      @if (canChange()) {
        <button
          type="button"
          role="menuitem"
          data-menu="inventory"
          [class]="item"
          [disabled]="sold()"
          [attr.title]="lockReason()"
          (click)="checkInventory.emit()"
        >
          <app-vehicle-action-body
            glyph="list-checks"
            label="Conferir inventário"
            [hint]="sold() ? soldHint : null"
          />
        </button>
      }
      @if (access.canChange('INSPECTIONS')) {
        <a
          role="menuitem"
          data-menu="inspection"
          [class]="item"
          [routerLink]="['/vistorias', 'nova']"
          [queryParams]="{ vehicleId: vehicleId() }"
        >
          <app-vehicle-action-body glyph="camera" label="Nova vistoria" />
        </a>
      }
      @if (looksUpFines()) {
        <a
          role="menuitem"
          data-menu="fines-lookup"
          [class]="item"
          [routerLink]="['/veiculos', vehicleId(), 'multas']"
        >
          <app-vehicle-action-body glyph="search" [label]="finesLabel()" />
        </a>
      }
      @if (access.canChange('NOTES')) {
        <button
          type="button"
          role="menuitem"
          data-menu="note"
          [class]="item"
          (click)="newNote.emit()"
        >
          <app-vehicle-action-body glyph="note" label="Nova anotação" />
        </button>
      }
      @if (!sells()) {
        <!-- Vender e desfazer a venda têm chave própria. -->
      } @else if (sold()) {
        <button
          type="button"
          role="menuitem"
          data-menu="undo-sale"
          [class]="item"
          [disabled]="undoing()"
          (click)="undoSale.emit()"
        >
          <app-vehicle-action-body
            glyph="undo"
            [label]="undoing() ? 'Desfazendo…' : 'Desfazer venda'"
          />
        </button>
      } @else {
        <button type="button" role="menuitem" data-menu="sell" [class]="item" (click)="sell.emit()">
          <app-vehicle-action-body glyph="tag" label="Vender" />
        </button>
      }
      @if (deletes()) {
        <button
          type="button"
          role="menuitem"
          data-menu="delete"
          [class]="item"
          [disabled]="!!deleteReason()"
          [attr.title]="deleteReason()"
          (click)="delete.emit()"
        >
          <app-vehicle-action-body
            glyph="trash"
            label="Excluir"
            [hint]="deleteHint()"
            [danger]="true"
          />
        </button>
      }
    </ng-template>
  `,
})
export class VehicleActionsMenu {
  private readonly fineLookup = inject(FineLookupService);
  private readonly destroyRef = inject(DestroyRef);

  /** `sheet`: folha de baixo (celular, VdCel); `menu`: menu suspenso (computador, VdDesk). */
  readonly variant = input<'menu' | 'sheet'>('menu');
  readonly vehicleId = input.required<string>();
  readonly status = input.required<VehicleStatus>();
  readonly sold = input(false);
  /** O carro, no topo da folha do visual novo. */
  readonly heading = input<string | null>(null);
  readonly subtitle = input<string | null>(null);
  readonly photo = input<string | null>(null);
  /** Motivo único do veículo vendido; nulo fora dele. */
  readonly lockReason = input<string | null>(null);
  /** O carro tem foto para trocar (anexo ou vistoria). Sem foto, o herói mostra o upload. */
  readonly hasPhoto = input(false);
  readonly busy = input(false);
  readonly undoing = input(false);

  readonly transition = output<VehicleStatusTarget>();
  readonly sell = output<void>();
  readonly undoSale = output<void>();
  readonly changePhoto = output<void>();
  /** Nova anotação: a folha de criar do painel de anotações da página. */
  readonly newNote = output<void>();
  /** Conferir inventário: a conferência passo a passo do inventário da página. */
  readonly checkInventory = output<void>();
  readonly delete = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly access = inject(AccessService);
  protected readonly canChange = computed(() => this.access.canChange('VEHICLES'));
  protected readonly sells = computed(() => this.access.meets(ACTION_ACCESS.vehicleSell));
  protected readonly deletes = computed(() => this.access.meets(ACTION_ACCESS.vehicleDelete));
  /** O item abre a página de multas do carro, onde a consulta paga tem a trava dela. */
  protected readonly looksUpFines = computed(() => this.access.admits(ROUTE_ACCESS.vehicleFines));
  /** Vender e excluir pedem mudar o carro: não abrem o menu sozinhos. */
  protected readonly hasActions = computed(
    () =>
      this.canChange() ||
      this.looksUpFines() ||
      this.access.canChange('INSPECTIONS') ||
      this.access.canChange('NOTES'),
  );
  protected readonly item = ITEM;
  protected readonly sheetOpen = signal(false);

  private readonly sheet = viewChild(BottomSheet);

  /** Na folha, escolher um item fecha a folha, com a saída animada (o item já fez a ação dele). */
  protected onSheetClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    const chosen = target?.closest<HTMLElement>('[role="menuitem"]');
    if (chosen && !chosen.hasAttribute('disabled')) this.sheet()?.requestClose();
  }

  /**
   * "Buscar multas agora · R$ 5,36" (VdCel): o preço por consulta que o servidor cobra, o mesmo
   * da página de Multas, só formatado. Lido uma vez, quando o menu é tocado; sem ele, só o nome.
   */
  private readonly lookupPrice = signal<number | null>(null);
  private priceRequested = false;
  protected readonly finesLabel = computed(() => {
    const cents = this.lookupPrice();
    if (cents == null) return 'Buscar multas agora';
    return this.next()
      ? `Buscar multas, ${formatBrl(cents)}`
      : `Buscar multas agora · ${formatBrl(cents)}`;
  });

  protected loadPrice(): void {
    if (this.priceRequested || !this.looksUpFines()) return;
    this.priceRequested = true;
    this.fineLookup
      .vehicle(this.vehicleId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (st) => this.lookupPrice.set(st?.priceCents ?? null),
        // Sem preço, o item continua com o nome: a falha não é desta tela.
        error: () => this.lookupPrice.set(null),
      });
  }
  protected readonly soldHint = SOLD_LOCK_HINT;
  /** Por que Excluir não responde: a venda primeiro, depois o aluguel em curso. */
  protected readonly deleteReason = computed(
    () => this.lockReason() ?? (this.status() === 'RENTED' ? RENTED_DELETE_REASON : null),
  );
  /** O que vai embaixo de Excluir: no visual novo, a frase curta (a inteira segue no `title`). */
  protected readonly deleteHint = computed(() => {
    const reason = this.deleteReason();
    if (!reason || !this.next()) return reason;
    return this.sold() ? SOLD_LOCK_HINT : RENTED_DELETE_HINT;
  });
  protected readonly canChangePhoto = computed(
    () => this.canChange() && this.hasPhoto() && !this.sold(),
  );

  protected readonly statusItems = computed<readonly StatusItem[]>(() => {
    if (!this.canChange()) return [];
    const s = this.status();
    const sold = this.lockReason();
    const reason = sold ?? (s === 'RENTED' ? RENTED_LOCK_REASON : null);
    const hint = sold ? SOLD_LOCK_HINT : reason;
    const items: StatusItem[] = [];
    if (s === 'MAINTENANCE' || s === 'INACTIVE' || s === 'SINISTRO') {
      // Do Sinistro o carro volta "para aluguel": é a frase da prancha SinDetalhe (09/12).
      const label = s === 'SINISTRO' ? 'Liberar para aluguel' : 'Marcar disponível';
      items.push({
        target: 'AVAILABLE',
        glyph: 'check-circle',
        label,
        hint: sold ? hint : null,
        reason: sold,
      });
    }
    if (s !== 'MAINTENANCE') {
      items.push({
        target: 'MAINTENANCE',
        glyph: 'wrench',
        label: 'Marcar em manutenção',
        hint,
        reason,
      });
    }
    if (s !== 'INACTIVE')
      items.push({
        target: 'INACTIVE',
        glyph: 'pause-circle',
        label: 'Marcar inativo',
        hint,
        reason,
      });
    return items;
  });
}
