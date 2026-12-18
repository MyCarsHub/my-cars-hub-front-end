import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Anel «6/10» do resumo do inventário. O arco nasce do zero na primeira pintura e, depois,
 * desliza até o novo valor quando a conferência muda (transição, não animação: dá para
 * interromper). Movimento reduzido: o arco já aparece no lugar.
 */
@Component({
  selector: 'app-inventory-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative inline-grid shrink-0 place-items-center',
    role: 'img',
    '[attr.aria-label]': 'label()',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
  },
  styles: `
    .arc {
      transition: stroke-dashoffset 700ms cubic-bezier(0.2, 0.9, 0.3, 1);
      animation: ir-draw 900ms cubic-bezier(0.2, 0.9, 0.3, 1) 120ms backwards;
    }
    @keyframes ir-draw { from { stroke-dashoffset: 100; } }
    @media (prefers-reduced-motion: reduce) {
      .arc { transition: none; animation: none; }
    }
  `,
  template: `
    <svg class="absolute inset-0 -rotate-90" [attr.viewBox]="'0 0 ' + size() + ' ' + size()" aria-hidden="true">
      <circle class="stroke-canvas" fill="none" [attr.cx]="c()" [attr.cy]="c()" [attr.r]="r()" [attr.stroke-width]="stroke()" />
      <circle
        class="arc stroke-primary-500"
        fill="none"
        stroke-linecap="round"
        pathLength="100"
        stroke-dasharray="100"
        [attr.cx]="c()"
        [attr.cy]="c()"
        [attr.r]="r()"
        [attr.stroke-width]="stroke()"
        [style.stroke-dashoffset]="offset()"
        [class.opacity-0]="done() === 0"
        data-ring-arc
      />
    </svg>
    <b class="relative font-display text-[15px] font-bold tabular-nums text-fg" aria-hidden="true">{{ done() }}/{{ total() }}</b>
  `,
})
export class InventoryRing {
  readonly done = input.required<number>();
  readonly total = input.required<number>();
  readonly size = input(64);
  readonly stroke = input(6);

  protected readonly c = computed(() => this.size() / 2);
  protected readonly r = computed(() => (this.size() - this.stroke()) / 2);
  /** Percentual que falta (o traço todo tem comprimento 100 por `pathLength`). */
  protected readonly offset = computed(() => {
    const total = this.total();
    const pct = total > 0 ? Math.min(1, Math.max(0, this.done() / total)) : 0;
    return 100 - pct * 100;
  });
  protected readonly label = computed(() => `${this.done()} de ${this.total()} itens conferidos`);
}
