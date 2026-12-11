import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** One of the car's four corners: where the driver stands for a diagonal photo (V186). */
export type CarCorner = 'FRONT_LEFT' | 'FRONT_RIGHT' | 'REAR_LEFT' | 'REAR_RIGHT';

interface CornerSpot {
  /** The driver's spot (orange dot). */
  readonly cx: number;
  readonly cy: number;
  /** The dashed line from the dot to the car's corner. */
  readonly path: string;
  readonly name: string;
}

/** Car body: x 31–61, y 18–74 in a 92×92 box; the front is at the top. */
const SPOTS: Readonly<Record<CarCorner, CornerSpot>> = {
  FRONT_LEFT: { cx: 14, cy: 10, path: 'M19 15 L30 24', name: 'dianteiro esquerdo' },
  FRONT_RIGHT: { cx: 78, cy: 10, path: 'M73 15 L62 24', name: 'dianteiro direito' },
  REAR_LEFT: { cx: 14, cy: 82, path: 'M19 77 L30 68', name: 'traseiro esquerdo' },
  REAR_RIGHT: { cx: 78, cy: 82, path: 'M73 77 L62 68', name: 'traseiro direito' },
};

/**
 * The car seen from above with the driver's spot, shown under the viewfinder of a diagonal
 * photo (the owner's canvas, 2026-12-11). The written tip says the same thing in words.
 */
@Component({
  selector: 'app-car-corner-diagram',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div data-corner-diagram class="flex items-center gap-3.5 rounded-2xl border border-edge bg-surface px-3.5 py-3">
      <svg width="92" height="92" viewBox="0 0 92 92" role="img" class="flex-none" [attr.aria-label]="ariaLabel()">
        <rect x="31" y="18" width="30" height="56" rx="9" fill="none" stroke-width="2" class="stroke-current text-fg-faint" />
        <rect x="35" y="27" width="22" height="10" rx="3" fill="none" stroke-width="1.5" class="stroke-current text-fg-faint" />
        <text x="46" y="12" text-anchor="middle" font-size="8" class="fill-current text-fg-muted">FRENTE</text>
        <text x="2" y="49" font-size="8" class="fill-current text-fg-muted">ESQ.</text>
        <text x="90" y="49" text-anchor="end" font-size="8" class="fill-current text-fg-muted">DIR.</text>
        <path [attr.d]="spot().path" stroke-width="2" stroke-dasharray="3 3" stroke-linecap="round" class="stroke-primary-500" />
        <circle [attr.cx]="spot().cx" [attr.cy]="spot().cy" r="6" class="fill-primary-500" />
      </svg>
      <p class="text-[13px] leading-snug text-fg-muted">
        O ponto laranja é onde você fica. Mire no canto do carro, entre a {{ side() }} e a lateral.
      </p>
    </div>
  `,
})
export class CarCornerDiagram {
  readonly corner = input.required<CarCorner>();

  protected readonly spot = computed(() => SPOTS[this.corner()]);
  protected readonly side = computed(() => (this.corner().startsWith('FRONT') ? 'frente' : 'traseira'));
  protected readonly ariaLabel = computed(
    () => `Carro visto de cima, com a posição da pessoa no canto ${this.spot().name}`,
  );
}
