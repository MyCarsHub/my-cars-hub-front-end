import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { VehicleInventoryItem } from '../../types/inventory.types';
import { INVENTORY_CHIP_CLASS, InventoryTileState, countDraft } from '../../utils/inventory-board';
import { InventoryDraft } from '../../utils/inventory-view';
import { StatusChip } from '../core/status-chip/status-chip';
import { InventoryIcon } from './inventory-icon';

interface AttentionRow {
  readonly key: string;
  /** Passo para onde o toque volta. */
  readonly index: number;
  readonly code: string | null;
  readonly name: string;
  readonly detail: string;
  readonly state: InventoryTileState;
  readonly chip: string;
  readonly chipLabel: string;
}

/**
 * Último passo da conferência (canvas InvConferir, «Revisar e concluir»): os quatro números
 * do rascunho e o que precisa de atenção (faltando, avariado e pulados). Cada linha volta ao
 * passo do item. A tarefa em Anotações e os botões ficam com quem usa.
 */
@Component({
  selector: 'app-inventory-step-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip, InventoryIcon],
  host: { class: 'flex flex-col gap-6' },
  template: `
    <div class="flex items-center justify-between gap-2">
      <h2 [id]="headingId()" class="m-0 font-display text-xl font-bold tracking-[-0.02em] text-fg">Revisar e concluir</h2>
    </div>

    <dl class="m-0 grid grid-cols-4 gap-2 text-center" data-inventory-summary-counts>
      @for (s of stats(); track s.label; let i = $index) {
        <!-- dt antes do dd no DOM (lista de definição válida); o número aparece em cima. -->
        <div class="flex flex-col-reverse items-center gap-1 enter-up" [style.--stagger-i]="i">
          <dt class="text-xs text-fg-subtle">{{ s.label }}</dt>
          <dd class="m-0 font-display text-2xl font-bold leading-none tabular-nums text-fg">{{ s.value }}</dd>
        </div>
      }
    </dl>

    @if (rows().length > 0) {
      <div class="flex flex-col gap-2">
        <p class="m-0 text-[13px] font-semibold text-fg-muted">Precisa de atenção</p>
        <ul class="m-0 flex list-none flex-col gap-1 p-0">
          @for (r of rows(); track r.key; let i = $index) {
            <li class="enter-up" [style.--stagger-i]="i + 2" [attr.data-attention]="r.state">
              <button type="button" (click)="jump.emit(r.index)"
                class="press press-soft -mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-2xl px-2 py-2 text-left
                       hover:bg-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                [attr.aria-label]="r.name + ', ' + r.chipLabel + '. Voltar a este item'">
                <span class="inline-grid size-11 shrink-0 place-items-center rounded-full bg-canvas text-fg-soft" aria-hidden="true">
                  <app-inventory-icon [code]="r.code" [name]="r.name" [size]="20" />
                </span>
                <span class="min-w-0 flex-1" aria-hidden="true">
                  <b class="block text-[15px] font-semibold text-fg [overflow-wrap:anywhere]">{{ r.name }}</b>
                  <span class="mt-1 block text-[13px] leading-snug text-fg-subtle [text-wrap:pretty]">{{ r.detail }}</span>
                </span>
                <span class="mt-2.5" aria-hidden="true"><app-status-chip size="sm" [colorClass]="r.chip">{{ r.chipLabel }}</app-status-chip></span>
              </button>
            </li>
          }
        </ul>
      </div>
    } @else {
      <p class="m-0 rounded-2xl bg-canvas px-4 py-3 text-[15px] text-fg-soft" data-inventory-all-ok>Tudo presente. Nada precisa de atenção.</p>
    }
  `,
})
export class InventoryStepSummary {
  readonly items = input.required<readonly VehicleInventoryItem[]>();
  readonly draft = input.required<InventoryDraft>();
  /** Conferência do aluguel: pulado não vale, o rótulo diz «Falta conferir». */
  readonly requireAll = input(false);
  readonly headingId = input('inv-summary-title');

  readonly jump = output<number>();

  protected readonly stats = computed(() => {
    const c = countDraft(this.items(), this.draft());
    return [
      { label: 'Presentes', value: c.present },
      { label: 'Faltando', value: c.missing },
      { label: c.damaged === 1 ? 'Avariado' : 'Avariados', value: c.damaged },
      { label: this.requireAll() ? 'Sem estado' : 'Pulados', value: c.skipped },
    ];
  });

  protected readonly rows = computed<AttentionRow[]>(() => {
    const draft = this.draft();
    const items = this.items();
    const out: AttentionRow[] = [];
    for (const state of ['MISSING', 'DAMAGED'] as const) {
      items.forEach((item, index) => {
        const d = draft[item.itemId];
        if (d?.status !== state) return;
        const photos = item.photos.length;
        const bits = [d.note.trim(), photos > 0 ? (photos === 1 ? '1 foto' : `${photos} fotos`) : '']
          .filter(Boolean)
          .join(' · ');
        out.push({
          key: item.itemId,
          index,
          code: item.code,
          name: item.name,
          detail: bits || (state === 'MISSING' ? 'Não estava no carro.' : 'Sem observação.'),
          state,
          chip: INVENTORY_CHIP_CLASS[state],
          chipLabel: state === 'MISSING' ? 'Faltando' : 'Avariado',
        });
      });
    }
    const skipped = items.map((item, index) => ({ item, index })).filter(({ item }) => !draft[item.itemId]?.status);
    if (skipped.length > 0) {
      const first = skipped[0];
      const names = skipped.map(({ item }) => item.name);
      const joined = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
      out.push({
        key: 'skipped',
        index: first.index,
        code: first.item.code,
        name: joined,
        detail: this.requireAll()
          ? 'Escolha o estado antes de confirmar. Toque para conferir.'
          : skipped.length === 1
            ? 'Pulado. Fica como «Falta conferir».'
            : 'Pulados. Ficam como «Falta conferir».',
        state: 'TODO',
        chip: INVENTORY_CHIP_CLASS.TODO,
        chipLabel: this.requireAll() ? 'Falta conferir' : skipped.length === 1 ? 'Pulado' : 'Pulados',
      });
    }
    return out;
  });
}
