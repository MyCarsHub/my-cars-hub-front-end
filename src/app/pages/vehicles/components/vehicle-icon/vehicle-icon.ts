import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { Icon } from '../../../../components/core/icon/icon';
import { LEGACY_ICONS, nearestIconSize } from '../../../../components/core/icon/legacy-icons';
import { UiNext } from '../../../../services/ui-next.service';

export type VehicleIconName =
  | 'fine'
  | 'money'
  | 'card'
  | 'insurance'
  | 'inspection'
  | 'maintenance'
  | 'key'
  | 'car'
  | 'document'
  | 'pen'
  | 'pause'
  | 'tag'
  | 'check'
  | 'plus'
  | 'user'
  | 'calendar'
  | 'clock'
  | 'alert'
  | 'wrench'
  | 'shield'
  | 'camera'
  | 'swap'
  | 'x'
  | 'map-pin';

/** Nomes das pranchas de lista/detalhe que reaproveitam o desenho de um nome mais antigo. */
const ALIASES: Partial<Record<VehicleIconName, VehicleIconName>> = {
  alert: 'fine',
  wrench: 'maintenance',
  shield: 'insurance',
  camera: 'inspection',
};

/**
 * Os ícones das linhas da página do veículo, os mesmos da barra lateral. No visual novo é o
 * `app-icon` com outro nome (ver `legacy-icons.ts`), e `strokeWidth` não tem efeito.
 */
@Component({
  selector: 'app-vehicle-icon',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (ui.on()) {
      <app-icon [name]="names[name()]" [size]="snap(size())" />
    } @else {
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      [attr.stroke-width]="strokeWidth()"
      [attr.width]="size()"
      [attr.height]="size()"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      @switch (glyph()) {
        @case ('fine') {
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        }
        @case ('money') {
          <line x1="12" y1="1" x2="12" y2="23" />
          <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        }
        @case ('card') {
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        }
        @case ('insurance') {
          <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
        }
        @case ('inspection') {
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        }
        @case ('maintenance') {
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        }
        @case ('key') {
          <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
        }
        @case ('car') {
          <path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2" />
          <circle cx="6.5" cy="16.5" r="2.5" />
          <circle cx="16.5" cy="16.5" r="2.5" />
        }
        @case ('document') {
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M9 13h6M9 17h4" />
        }
        @case ('pen') {
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
        }
        @case ('pause') {
          <circle cx="12" cy="12" r="10" />
          <path d="M10 9v6M14 9v6" />
        }
        @case ('tag') {
          <path d="M12 2H2v10l9.3 9.3a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z" />
          <circle cx="7.5" cy="7.5" r=".5" />
        }
        @case ('check') {
          <path d="M20 6 9 17l-5-5" />
        }
        @case ('plus') {
          <path d="M12 5v14M5 12h14" />
        }
        @case ('user') {
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        }
        @case ('calendar') {
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        }
        @case ('clock') {
          <circle cx="12" cy="12" r="10" />
          <path d="M12 6v6l4 2" />
        }
        @case ('swap') {
          <path d="m16 3 4 4-4 4" />
          <path d="M20 7H4" />
          <path d="m8 21-4-4 4-4" />
          <path d="M4 17h16" />
        }
        @case ('x') {
          <path d="M18 6 6 18M6 6l12 12" />
        }
        @case ('map-pin') {
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" />
          <circle cx="12" cy="10" r="3" />
        }
      }
    </svg>
    }
  `,
})
export class VehicleIcon {
  protected readonly ui = inject(UiNext);
  protected readonly names = LEGACY_ICONS.vehicle;
  protected readonly snap = nearestIconSize;

  readonly name = input.required<VehicleIconName>();
  protected readonly glyph = computed(() => ALIASES[this.name()] ?? this.name());
  readonly size = input(18);
  readonly strokeWidth = input(1.8);
}
