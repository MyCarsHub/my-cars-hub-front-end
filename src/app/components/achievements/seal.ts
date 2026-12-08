import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { SealCode } from '../../types/achievements.types';

/** Uma peça da prancha `SelosArte.dc.html`: os 6 selos, os 3 níveis e o selo do motorista. */
export type SealArt = SealCode | 'LEVEL_1' | 'LEVEL_2' | 'LEVEL_3' | 'VERIFIED';

type Shape = 'circle' | 'shield' | 'hex' | 'star' | 'diamond' | 'calendar' | 'ribbon' | 'rosette';
type Glyph = 'car' | 'cycle' | 'key' | 'ten' | 'camera' | 'check' | 'level';

interface ArtSpec {
  shape: Shape;
  glyph: Glyph;
  color: string;
  /** Contorno da forma cheia na mesma cor (arredonda as pontas do polígono); `null` = sem. */
  earnedStroke: number | null;
  /** Deslocamento vertical do desenho (escudo sobe 1, calendário desce 3). */
  dy: number;
  label: string;
  lockedSuffix: string;
}

const NOT_EARNED = ', ainda não conquistado';
const NOT_REACHED = ', ainda não alcançado';

/** Valores copiados da prancha, sem arredondar. */
const ART: Record<SealArt, ArtSpec> = {
  FIRST_VEHICLE: {
    shape: 'circle', glyph: 'car', color: '#F63B04', earnedStroke: null, dy: 0,
    label: 'Primeiro carro', lockedSuffix: NOT_EARNED,
  },
  AUTO_CHARGE: {
    shape: 'shield', glyph: 'cycle', color: '#059669', earnedStroke: null, dy: -1,
    label: 'Cobrança automática', lockedSuffix: NOT_EARNED,
  },
  FIRST_RENTAL: {
    shape: 'hex', glyph: 'key', color: '#2563EB', earnedStroke: 4, dy: 0,
    label: 'Primeiro aluguel', lockedSuffix: NOT_EARNED,
  },
  TEN_RENTALS: {
    shape: 'star', glyph: 'ten', color: '#B45309', earnedStroke: 2.5, dy: 0,
    label: '10 aluguéis', lockedSuffix: NOT_EARNED,
  },
  INSPECTIONS_ON_TIME: {
    shape: 'diamond', glyph: 'camera', color: '#0D9488', earnedStroke: null, dy: 0,
    label: 'Vistorias em dia', lockedSuffix: NOT_EARNED,
  },
  MONTH_NO_OVERDUE: {
    shape: 'calendar', glyph: 'check', color: '#7C3AED', earnedStroke: null, dy: 3,
    label: 'Mês sem atraso', lockedSuffix: NOT_EARNED,
  },
  LEVEL_1: {
    shape: 'ribbon', glyph: 'level', color: '#C22F00', earnedStroke: null, dy: 0,
    label: 'Nível 1: Locadora iniciante', lockedSuffix: NOT_REACHED,
  },
  LEVEL_2: {
    shape: 'ribbon', glyph: 'level', color: '#F63B04', earnedStroke: null, dy: 0,
    label: 'Nível 2: Locadora ativa', lockedSuffix: NOT_REACHED,
  },
  LEVEL_3: {
    shape: 'ribbon', glyph: 'level', color: '#059669', earnedStroke: null, dy: 0,
    label: 'Nível 3: Locadora destaque', lockedSuffix: NOT_REACHED,
  },
  VERIFIED: {
    shape: 'rosette', glyph: 'check', color: '#F63B04', earnedStroke: 3, dy: 0,
    label: 'Locadora verificada MyCarsHub', lockedSuffix: ', ainda não liberado',
  },
};

const LOCKED = '#8E8E97';
const WHITE = '#FFFFFF';

/** Nome do selo como o leitor de tela o lê (o mesmo `aria-label` da prancha). */
export function sealLabel(art: SealArt, earned: boolean): string {
  const spec = ART[art];
  return earned ? spec.label : spec.label + spec.lockedSuffix;
}

/**
 * Selo da prancha `SelosArte.dc.html` (canvas de 07/12), em SVG inline.
 *
 * Conquistado: forma cheia na cor, anel branco fino por dentro (só no 64 px) e o desenho em
 * branco. Não conquistado: só o contorno cinza, sem preenchimento. No 24 px o desenho engrossa
 * e o anel some. As cores são da arte (não seguem o tema): a prancha é a mesma no claro e no
 * escuro.
 */
@Component({
  selector: 'app-seal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block shrink-0', '[style.width.px]': 'size()', '[style.height.px]': 'size()' },
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 64 64"
      role="img"
      [attr.aria-label]="ariaLabel()"
      class="block"
    >
      @switch (spec().shape) {
        @case ('circle') {
          <circle cx="32" cy="32" r="29.5" [attr.fill]="fill()" [attr.stroke]="stroke()"
            [attr.stroke-width]="strokeWidth()" stroke-linejoin="round" />
          @if (ring()) {
            <circle cx="32" cy="32" r="24.5" fill="none" stroke="#FFFFFF" stroke-opacity=".5"
              stroke-width="1.5" stroke-linejoin="round" />
          }
        }
        @case ('shield') {
          <path d="M32 3.5 55.5 11.5V30c0 14.5-9.6 24.6-23.5 30.5C18.1 54.6 8.5 44.5 8.5 30V11.5z"
            [attr.fill]="fill()" [attr.stroke]="stroke()" [attr.stroke-width]="strokeWidth()"
            stroke-linejoin="round" />
          @if (ring()) {
            <path d="M32 9 50.5 15.3V30c0 11.6-7.6 19.8-18.5 24.8C21.1 49.8 13.5 41.6 13.5 30V15.3z"
              fill="none" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round" />
          }
        }
        @case ('hex') {
          <polygon points="32.00,3.50 56.68,17.75 56.68,46.25 32.00,60.50 7.32,46.25 7.32,17.75"
            [attr.fill]="fill()" [attr.stroke]="stroke()" [attr.stroke-width]="strokeWidth()"
            stroke-linejoin="round" />
          @if (ring()) {
            <polygon points="32.00,9.50 51.49,20.75 51.49,43.25 32.00,54.50 12.51,43.25 12.51,20.75"
              fill="none" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round" />
          }
        }
        @case ('star') {
          <polygon
            points="32.00,2.50 41.38,9.36 52.86,11.14 54.64,22.62 61.50,32.00 54.64,41.38 52.86,52.86 41.38,54.64 32.00,61.50 22.62,54.64 11.14,52.86 9.36,41.38 2.50,32.00 9.36,22.62 11.14,11.14 22.62,9.36"
            [attr.fill]="fill()" [attr.stroke]="stroke()" [attr.stroke-width]="strokeWidth()"
            stroke-linejoin="round" />
          @if (ring()) {
            <circle cx="32" cy="32" r="18.5" fill="none" stroke="#FFFFFF" stroke-opacity=".5"
              stroke-width="1.5" stroke-linejoin="round" />
          }
        }
        @case ('diamond') {
          <rect x="11" y="11" width="42" height="42" rx="9" transform="rotate(45 32 32)"
            [attr.fill]="fill()" [attr.stroke]="stroke()" [attr.stroke-width]="strokeWidth()"
            stroke-linejoin="round" />
          @if (ring()) {
            <rect x="16" y="16" width="32" height="32" rx="6" transform="rotate(45 32 32)" fill="none"
              stroke="#FFFFFF" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round" />
          }
        }
        @case ('calendar') {
          @if (earned()) {
            <rect x="7" y="12" width="50" height="46" rx="10" [attr.fill]="spec().color" />
            <rect x="17.5" y="4" width="7" height="14" rx="3.5" [attr.fill]="spec().color" />
            <rect x="39.5" y="4" width="7" height="14" rx="3.5" [attr.fill]="spec().color" />
          } @else {
            <rect x="7" y="12" width="50" height="46" rx="10" fill="none" [attr.stroke]="stroke()"
              [attr.stroke-width]="strokeWidth()" stroke-linejoin="round" />
            <path d="M21 5.5v10M43 5.5v10" [attr.stroke]="stroke()" [attr.stroke-width]="strokeWidth()"
              stroke-linecap="round" />
          }
          @if (ring()) {
            <rect x="12" y="17" width="40" height="36" rx="6" fill="none" stroke="#FFFFFF"
              stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round" />
          }
        }
        @case ('ribbon') {
          <path d="M12 4h40a4 4 0 0 1 4 4v52L32 50 8 60V8a4 4 0 0 1 4-4z" [attr.fill]="fill()"
            [attr.stroke]="stroke()" [attr.stroke-width]="strokeWidth()" stroke-linejoin="round" />
          @if (ring()) {
            <path d="M14.5 8.5h35a2 2 0 0 1 2 2V53L32 44.8 12.5 53V10.5a2 2 0 0 1 2-2z" fill="none"
              stroke="#FFFFFF" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round" />
          }
        }
        @case ('rosette') {
          <polygon
            points="32.00,2.00 38.86,6.40 47.00,6.02 50.74,13.26 57.98,17.00 57.60,25.14 62.00,32.00 57.60,38.86 57.98,47.00 50.74,50.74 47.00,57.98 38.86,57.60 32.00,62.00 25.14,57.60 17.00,57.98 13.26,50.74 6.02,47.00 6.40,38.86 2.00,32.00 6.40,25.14 6.02,17.00 13.26,13.26 17.00,6.02 25.14,6.40"
            [attr.fill]="fill()" [attr.stroke]="stroke()" [attr.stroke-width]="strokeWidth()"
            stroke-linejoin="round" />
          @if (ring()) {
            <circle cx="32" cy="32" r="21" fill="none" stroke="#FFFFFF" stroke-opacity=".5"
              stroke-width="1.5" stroke-linejoin="round" />
          }
        }
      }

      @switch (spec().glyph) {
        @case ('ten') {
          <text x="32" [attr.y]="big() ? 39.5 : 43" text-anchor="middle"
            font-family="Sora, DM Sans, sans-serif" font-weight="700" [attr.font-size]="big() ? 21 : 30"
            [attr.fill]="ink()">10</text>
        }
        @case ('level') {
          @if (big()) {
            <path
              d="M64.4805 119.04C100.091 119.04 128.96 147.909 128.96 183.52C128.96 219.131 100.092 248 64.4805 248C28.8691 248 0 219.131 0 183.52C0.000255641 147.908 28.8693 119.04 64.4805 119.04ZM265.431 0.0488281C291.229 1.05239 313.137 17.2147 322.499 39.8779L352.16 99.2002L389.36 119.04H471.2L472.033 119.045C507.26 119.491 535.679 148.187 535.68 183.52C535.68 219.131 506.811 248 471.2 248C446.161 248 424.454 233.728 413.773 212.874L376.96 147.56L339.76 128.96H186V128.913C151.538 127.61 124 99.2611 124 64.4805C124 29.6996 151.538 1.34912 186 0.0458984V0H265.36L265.431 0.0488281Z"
              [attr.fill]="ink()" transform="translate(21.5 10.5) scale(0.0392)" />
          }
          <text x="32" [attr.y]="big() ? 42 : 40" text-anchor="middle"
            font-family="Sora, DM Sans, sans-serif" font-weight="700" [attr.font-size]="big() ? 20 : 34"
            [attr.fill]="ink()">{{ levelNumber() }}</text>
        }
        @default {
          <g [attr.transform]="glyphTransform()" fill="none" [attr.stroke]="ink()"
            [attr.stroke-width]="glyphWidth()" stroke-linecap="round" stroke-linejoin="round">
            @switch (spec().glyph) {
              @case ('car') {
                <path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2" />
                <circle cx="6.5" cy="16.5" r="2.5" />
                <circle cx="16.5" cy="16.5" r="2.5" />
              }
              @case ('cycle') {
                <path d="M20.5 12a8.5 8.5 0 1 1-2.5-6" />
                <path d="M19 2.5V6.5H15" />
                <path d="M12 7.8v8.4M14.3 9.6c-.5-.7-1.3-1-2.3-1-1.2 0-2.2.6-2.2 1.6 0 2.2 4.6 1.2 4.6 3.5 0 1-1 1.7-2.4 1.7-1 0-1.9-.4-2.4-1.1" />
              }
              @case ('key') {
                <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
              }
              @case ('camera') {
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <path d="M8.2 13.2l2.6 2.6 4.8-4.8" />
              }
              @case ('check') {
                <path d="M6 12.5l4 4L18.5 8" />
              }
            }
          </g>
        }
      }
    </svg>
  `,
})
export class SealComponent {
  readonly art = input.required<SealArt>();
  readonly earned = input(false);
  /** 64 (cartões e Configurações) ou 24 (menu, listas de níveis, motorista). */
  readonly size = input<64 | 24>(64);

  protected readonly spec = computed(() => ART[this.art()]);
  protected readonly big = computed(() => this.size() === 64);
  protected readonly ariaLabel = computed(() => sealLabel(this.art(), this.earned()));

  /** Anel branco de dentro: só no 64 px conquistado. */
  protected readonly ring = computed(() => this.big() && this.earned());

  protected readonly fill = computed(() => (this.earned() ? this.spec().color : 'none'));
  protected readonly stroke = computed(() => {
    if (!this.earned()) return LOCKED;
    return this.spec().earnedStroke === null ? null : this.spec().color;
  });
  protected readonly strokeWidth = computed(() => {
    if (!this.earned()) return this.big() ? 2 : 4;
    return this.spec().earnedStroke;
  });

  /** Cor do desenho: branco no conquistado, o mesmo cinza do contorno no não conquistado. */
  protected readonly ink = computed(() => (this.earned() ? WHITE : LOCKED));

  /** O visto do selo do motorista tem o mesmo traço nos dois tamanhos (prancha). */
  private readonly thick = computed(() => !this.big() || this.art() === 'VERIFIED');

  protected readonly glyphTransform = computed(() => {
    const dy = this.spec().dy;
    return this.thick()
      ? `translate(14.00 ${(14 + dy).toFixed(2)}) scale(1.5)`
      : `translate(17.60 ${(17.6 + dy).toFixed(2)}) scale(1.2)`;
  });
  protected readonly glyphWidth = computed(() => (this.thick() ? 2.7 : 1.9));

  protected readonly levelNumber = computed(() => {
    const art = this.art();
    return art === 'LEVEL_1' ? '1' : art === 'LEVEL_2' ? '2' : '3';
  });
}
