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
import { FineLookupService } from '../../../../services/fine-lookup.service';
import { UiNext } from '../../../../services/ui-next.service';
import { ActionsMenu } from '../../../../components/core/actions-menu/actions-menu';
import { VehicleStatus } from '../../../../types/vehicle.types';

export type VehicleStatusTarget = 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE';

/** Por que Marcar em manutenção e Marcar inativo não respondem enquanto há aluguel. */
export const RENTED_LOCK_REASON = 'Encerre o aluguel para alterar';

/** Excluir travado pelo aluguel: a mesma frase do `app-detail-actions` de antes. */
export const RENTED_DELETE_REASON = 'Veículo está alugado. Finalize o aluguel para excluir.';

/** No vendido a frase longa fica no `title`; aqui ela se repetiria em cada item. */
export const SOLD_LOCK_HINT = 'Desfaça a venda para alterar';

interface StatusItem {
  readonly target: VehicleStatusTarget;
  readonly label: string;
  /** Frase curta embaixo do item travado; `null` com o item livre. */
  readonly hint: string | null;
  /** Frase inteira do `title`; `null` com o item livre. */
  readonly reason: string | null;
}

const ITEM =
  'flex min-h-11 w-full flex-col justify-center gap-0.5 px-3 py-2 text-left text-sm no-underline ' +
  'hover:bg-surface-muted disabled:cursor-default disabled:opacity-55 disabled:hover:bg-transparent';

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
  imports: [ActionsMenu, BottomSheet, NgTemplateOutlet, RouterLink],
  host: {
    class: 'inline-flex',
    '(pointerdown)': 'loadPrice()',
    '(focusin)': 'loadPrice()',
  },
  template: `
    @if (variant() === 'sheet' && !next()) {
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
        [menuWidth]="288"
        [pop]="true"
      >
        <ng-container [ngTemplateOutlet]="items" />
      </app-actions-menu>
    }

    <ng-template #items>
      @if (sold()) {
        <button
          type="button"
          role="menuitem"
          data-menu="edit"
          [class]="item"
          disabled
          [attr.title]="lockReason()"
        >
          <span class="text-fg">Editar</span
          ><small class="text-xs text-fg-muted">{{ soldHint }}</small>
        </button>
      } @else {
        <a
          role="menuitem"
          data-menu="edit"
          [class]="item"
          [routerLink]="['/veiculos', vehicleId(), 'editar']"
        >
          <span class="text-fg">Editar</span>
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
          <span class="text-fg">Trocar foto</span>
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
          <span class="text-fg">{{ s.label }}</span>
          @if (s.hint) {
            <small class="text-xs text-fg-muted">{{ s.hint }}</small>
          }
        </button>
      }
      <button
        type="button"
        role="menuitem"
        data-menu="inventory"
        [class]="item"
        [disabled]="sold()"
        [attr.title]="lockReason()"
        (click)="checkInventory.emit()"
      >
        <span class="text-fg">Conferir inventário</span>
        @if (sold()) {
          <small class="text-xs text-fg-muted">{{ soldHint }}</small>
        }
      </button>
      <a
        role="menuitem"
        data-menu="inspection"
        [class]="item"
        [routerLink]="['/vistorias', 'nova']"
        [queryParams]="{ vehicleId: vehicleId() }"
      >
        <span class="text-fg">Nova vistoria</span>
      </a>
      <a
        role="menuitem"
        data-menu="fines-lookup"
        [class]="item"
        [routerLink]="['/veiculos', vehicleId(), 'multas']"
      >
        <span class="text-fg">{{ finesLabel() }}</span>
      </a>
      <button
        type="button"
        role="menuitem"
        data-menu="note"
        [class]="item"
        (click)="newNote.emit()"
      >
        <span class="text-fg">Nova anotação</span>
      </button>
      @if (sold()) {
        <button
          type="button"
          role="menuitem"
          data-menu="undo-sale"
          [class]="item"
          [disabled]="undoing()"
          (click)="undoSale.emit()"
        >
          <span class="text-fg">{{ undoing() ? 'Desfazendo…' : 'Desfazer venda' }}</span>
        </button>
      } @else {
        <button type="button" role="menuitem" data-menu="sell" [class]="item" (click)="sell.emit()">
          <span class="text-fg">Vender</span>
        </button>
      }
      <button
        type="button"
        role="menuitem"
        data-menu="delete"
        [class]="item"
        [disabled]="!!deleteReason()"
        [attr.title]="deleteReason()"
        (click)="delete.emit()"
      >
        <span class="text-rose-700 dark:text-rose-300">Excluir</span>
        @if (deleteReason(); as reason) {
          <small class="text-xs text-fg-muted">{{ reason }}</small>
        }
      </button>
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
    return cents == null ? 'Buscar multas agora' : `Buscar multas agora · ${formatBrl(cents)}`;
  });

  protected loadPrice(): void {
    if (this.priceRequested) return;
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
  protected readonly canChangePhoto = computed(() => this.hasPhoto() && !this.sold());

  protected readonly statusItems = computed<readonly StatusItem[]>(() => {
    const s = this.status();
    const sold = this.lockReason();
    const reason = sold ?? (s === 'RENTED' ? RENTED_LOCK_REASON : null);
    const hint = sold ? SOLD_LOCK_HINT : reason;
    const items: StatusItem[] = [];
    if (s === 'MAINTENANCE' || s === 'INACTIVE' || s === 'SINISTRO') {
      // Do Sinistro o carro volta "para aluguel": é a frase da prancha SinDetalhe (09/12).
      const label = s === 'SINISTRO' ? 'Liberar para aluguel' : 'Marcar disponível';
      items.push({ target: 'AVAILABLE', label, hint: sold ? hint : null, reason: sold });
    }
    if (s !== 'MAINTENANCE') {
      items.push({ target: 'MAINTENANCE', label: 'Marcar em manutenção', hint, reason });
    }
    if (s !== 'INACTIVE') items.push({ target: 'INACTIVE', label: 'Marcar inativo', hint, reason });
    return items;
  });
}
