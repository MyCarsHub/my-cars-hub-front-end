import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import { RentalInventoryDiff } from '../../../../types/inventory.types';
import {
  diffLineDetail,
  inventoryChangeChip,
  isInventoryProblem,
} from '../../../../utils/inventory-view';

/**
 * «Faltando na devolução»: os itens que saíram no início do aluguel e voltaram faltando, com
 * menos unidades ou avariados. Só aparece depois que a devolução foi conferida.
 */
@Component({
  selector: 'app-rental-inventory-missing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip],
  template: `
    @if (diff(); as d) {
      @if (d.returnConfirmedAt) {
        <section class="mt-3 flex flex-col gap-3" aria-labelledby="inv-missing-title" data-inventory-missing>
          <!-- Quem conferiu e quando já está na linha de cima («Confirmados em … por …»). -->
          <h3 id="inv-missing-title" class="m-0 text-base font-semibold text-fg">Faltando na devolução</h3>
          @if (problems().length === 0) {
            <p class="m-0 text-base text-fg-soft" data-inventory-complete>Todos os itens voltaram como saíram.</p>
          } @else {
            <ul class="m-0 list-none p-0 flex flex-col gap-4">
              @for (p of problems(); track p.itemId) {
                <li class="flex flex-col gap-1" data-inventory-problem>
                  <!-- Chip ao lado do nome: o detalhe usa a largura toda em vez de quebrar ao lado dele. -->
                  <span class="flex items-center justify-between gap-3">
                    <span class="min-w-0 text-base font-semibold text-fg">{{ p.itemName }}</span>
                    <app-status-chip size="sm" [tone]="p.chip.tone">{{ p.chip.label }}</app-status-chip>
                  </span>
                  <span class="text-sm text-fg-soft text-pretty tabular-nums">{{ p.detail }}</span>
                </li>
              }
            </ul>
          }
          @if (unchecked() > 0) {
            <p class="m-0 text-sm text-fg-subtle">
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
        chip: inventoryChangeChip(l.change),
      })),
  );
  protected readonly unchecked = computed(
    () => (this.diff()?.lines ?? []).filter((l) => l.change === 'NOT_CHECKED').length,
  );
}
