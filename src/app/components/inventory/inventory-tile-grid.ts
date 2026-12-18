import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { StatusChip } from '../core/status-chip/status-chip';
import {
  INVENTORY_CHIP_CLASS,
  INVENTORY_TILE_LABEL,
  InventoryTile,
  InventoryTileState,
  groupTiles,
  sortTiles,
} from '../../utils/inventory-board';
import { InventoryIcon } from './inventory-icon';

export type InventoryTileFilter = InventoryTileState | 'ALL';

interface TileView extends InventoryTile {
  readonly i: number;
  readonly chip: string;
  readonly label: string;
}

interface GroupView {
  readonly state: InventoryTileState;
  readonly label: string;
  readonly tiles: readonly TileView[];
}

/**
 * Grade de ladrilhos do inventário (canvas InvCel/InvDesk). Celular: grupos com título
 * (faltando primeiro), duas colunas. Quando o próprio bloco é largo (container ≥ 42rem) a
 * grade fica corrida, de 4 a 5 colunas, e os títulos somem: o filtro de chips faz o papel.
 * Estado só no chip; o selo «4×» só quando passa de 1 e a câmera só quando tem foto.
 */
@Component({
  selector: 'app-inventory-tile-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, StatusChip, InventoryIcon],
  host: { class: '@container block min-w-0' },
  template: `
    <div class="flex flex-col gap-5 @2xl:grid @2xl:grid-cols-[repeat(auto-fill,minmax(156px,1fr))]" [class]="surface() === 'card' ? '@2xl:gap-3' : '@2xl:gap-x-4 @2xl:gap-y-6'">
      @for (g of groups(); track g.state) {
        <div role="group" class="flex flex-col gap-2 @2xl:contents" [attr.aria-label]="g.label" [attr.data-tile-group]="g.state">
          <p class="m-0 flex items-baseline justify-between px-1 text-[13px] font-semibold text-fg-muted @2xl:hidden" aria-hidden="true">
            <span>{{ g.label }}</span>
            <span class="font-medium text-fg-subtle tabular-nums">{{ g.tiles.length }}</span>
          </p>
          <ul class="m-0 grid list-none grid-cols-2 p-0 @2xl:contents" [class]="surface() === 'card' ? 'gap-3' : 'gap-x-4 gap-y-5'">
            @for (t of g.tiles; track t.itemId) {
              <li class="min-w-0 enter-up" [style.--stagger-i]="t.i" data-inventory-tile [attr.data-item]="t.itemId" [attr.data-state]="t.state">
                @if (interactive()) {
                  <button type="button" [class]="tileClass() + ' press press-soft lift cursor-pointer'"
                    [attr.aria-label]="t.aria + '. Conferir este item'" (click)="opened.emit(t.itemId)">
                    <ng-container [ngTemplateOutlet]="body" [ngTemplateOutletContext]="{ $implicit: t }" />
                  </button>
                } @else {
                  <div [class]="tileClass()" role="group" [attr.aria-label]="t.aria">
                    <ng-container [ngTemplateOutlet]="body" [ngTemplateOutletContext]="{ $implicit: t }" />
                  </div>
                }
              </li>
            }
          </ul>
        </div>
      } @empty {
        <p class="m-0 rounded-2xl px-4 py-6 text-center text-[15px] text-fg-subtle @2xl:col-span-full" [class]="surface() === 'card' ? 'bg-surface' : 'px-1'" data-tile-empty>
          Nenhum item neste filtro.
        </p>
      }
    </div>

    <ng-template #body let-t>
      <span class="flex items-start justify-between gap-2 text-fg-soft" aria-hidden="true">
        <app-inventory-icon [code]="t.code" [name]="t.name" [size]="24" />
        @if (t.quantity) {
          <span [class]="qtyClass()" data-tile-qty>{{ t.quantity }}×</span>
        }
      </span>
      <span class="min-h-9 text-sm font-semibold leading-snug text-fg [overflow-wrap:anywhere] [text-wrap:balance] line-clamp-2" aria-hidden="true">{{ t.name }}</span>
      <span class="mt-auto flex items-center justify-between gap-2" aria-hidden="true">
        <app-status-chip size="sm" [colorClass]="t.chip">{{ t.label }}</app-status-chip>
        @if (t.photos > 0) {
          <span class="inline-flex items-center gap-1 text-xs font-semibold text-fg-subtle tabular-nums" data-tile-photos>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" />
            </svg>
            {{ t.photos }}
          </span>
        }
      </span>
    </ng-template>
  `,
})
export class InventoryTileGrid {
  readonly tiles = input.required<readonly InventoryTile[]>();
  readonly filter = input<InventoryTileFilter>('ALL');
  /** Toque abre a conferência naquele item. Desligado: só leitura (vendido, proprietário). */
  readonly interactive = input(false);
  /**
   * `card`: a grade está sobre a página (ladrilho cartão). `plain`: já dentro de um cartão, sem
   * fundo próprio (só dois tons): os itens se separam pelo espaço.
   */
  readonly surface = input<'card' | 'plain'>('card');

  readonly opened = output<string>();

  protected readonly tileClass = computed(
    () =>
      'flex h-full w-full min-w-0 flex-col rounded-2xl text-left text-fg ' +
      'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ' +
      (this.surface() === 'card' ? 'gap-3 bg-surface p-4' : 'gap-2 px-1 py-1'),
  );
  /** O selo «4×» tem fundo só no ladrilho cartão; dentro de cartão é só o texto. */
  protected readonly qtyClass = computed(
    () =>
      'inline-flex h-6 items-center text-xs font-bold text-fg-soft tabular-nums ' +
      (this.surface() === 'card' ? 'rounded-lg bg-canvas px-2' : ''),
  );

  protected readonly groups = computed<GroupView[]>(() => {
    const filter = this.filter();
    const shown = sortTiles(this.tiles()).filter((t) => filter === 'ALL' || t.state === filter);
    let i = 0;
    return groupTiles(shown).map((g) => ({
      state: g.state,
      label: g.label,
      tiles: g.tiles.map((t) => ({
        ...t,
        i: i++,
        chip: INVENTORY_CHIP_CLASS[t.state],
        label: INVENTORY_TILE_LABEL[t.state],
      })),
    }));
  });
}
