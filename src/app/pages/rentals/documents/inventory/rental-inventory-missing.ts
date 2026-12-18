import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import { InventoryIcon } from '../../../../components/inventory/inventory-icon';
import { InventoryChange, RentalInventoryDiff } from '../../../../types/inventory.types';
import { INVENTORY_CHIP_CLASS } from '../../../../utils/inventory-board';
import {
  diffLineDetail,
  inventoryChangeChip,
  isInventoryProblem,
} from '../../../../utils/inventory-view';

/** Faltou unidade conta como faltando; voltou avariado, como avariado (as cores do quadro). */
function chipClassFor(change: InventoryChange): string {
  return change === 'DAMAGED' ? INVENTORY_CHIP_CLASS.DAMAGED : INVENTORY_CHIP_CLASS.MISSING;
}

/**
 * «Faltando na devolução»: os itens que saíram no início do aluguel e voltaram faltando, com
 * menos unidades ou avariados, nos mesmos ladrilhos do inventário do carro. Só aparece
 * depois que a devolução foi conferida.
 */
@Component({
  selector: 'app-rental-inventory-missing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip, InventoryIcon],
  template: `
    @if (diff(); as d) {
      @if (d.returnConfirmedAt) {
        <section class="mt-4 flex flex-col gap-3" aria-labelledby="inv-missing-title" data-inventory-missing>
          <!-- Quem conferiu e quando já está na linha de cima («Confirmados em … por …»). -->
          <h3 id="inv-missing-title" class="m-0 px-1 text-[13px] font-semibold text-fg-muted">Faltando na devolução</h3>
          @if (problems().length === 0) {
            <p class="m-0 flex items-center gap-3 rounded-2xl bg-canvas p-4 text-[15px] text-fg" data-inventory-complete>
              <span class="inline-grid size-8 shrink-0 place-items-center rounded-full bg-success-100 text-success-900" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5l10 -10" /></svg>
              </span>
              Todos os itens voltaram como saíram.
            </p>
          } @else {
            <ul class="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
              @for (p of problems(); track p.itemId) {
                <li class="flex min-w-0 flex-col gap-3 rounded-2xl bg-canvas p-4 enter-up" [style.--stagger-i]="$index" data-inventory-problem>
                  <span class="flex items-start justify-between gap-3">
                    <span class="flex min-w-0 items-center gap-3">
                      <span class="text-fg-soft"><app-inventory-icon [name]="p.itemName" [size]="22" /></span>
                      <span class="min-w-0 text-[15px] font-semibold text-fg [overflow-wrap:anywhere]">{{ p.itemName }}</span>
                    </span>
                    <app-status-chip size="sm" [colorClass]="p.chipClass">{{ p.chipLabel }}</app-status-chip>
                  </span>
                  <span class="text-[13px] leading-snug text-fg-subtle tabular-nums [text-wrap:pretty]">{{ p.detail }}</span>
                </li>
              }
            </ul>
          }
          @if (unchecked() > 0) {
            <p class="m-0 px-1 text-[13px] text-fg-subtle">
              {{ unchecked() }} {{ unchecked() === 1 ? 'item não foi conferido' : 'itens não foram conferidos' }} em uma das pontas.
            </p>
          }
        </section>
      }
    }
  `,
})
export class RentalInventoryMissing {
  readonly diff = input<RentalInventoryDiff | null>(null);

  protected readonly problems = computed(() =>
    (this.diff()?.lines ?? [])
      .filter((l) => isInventoryProblem(l.change))
      .map((l) => ({
        itemId: l.itemId,
        itemName: l.itemName,
        detail: diffLineDetail(l),
        chipLabel: inventoryChangeChip(l.change).label,
        chipClass: chipClassFor(l.change),
      })),
  );
  protected readonly unchecked = computed(
    () => (this.diff()?.lines ?? []).filter((l) => l.change === 'NOT_CHECKED').length,
  );
}
