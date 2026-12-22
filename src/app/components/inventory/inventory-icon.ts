import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { Icon } from '../core/icon/icon';
import { LEGACY_ICONS, nearestIconSize } from '../core/icon/legacy-icons';

/** Traço de cada ícone (canvas InvCel), num viewBox 24×24 com traço arredondado. */
const PATHS = {
  spare:
    'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M12 3v6M12 15v6M3 12h6M15 12h6',
  jack: 'M4 20h16M7 20v-3h10v3M9 17l3 -8l3 8M9 9h6M12 9v-5',
  wrench: 'M7 10h3v-3l-3.5 -3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1 -3 3l-6 -6a6 6 0 0 1 -8 -8l3.5 3.5',
  triangle: 'M12 4l9 16h-18zM12 10v4M12 17v.01',
  key: 'M8 15m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M10.85 12.15l8.15 -8.15M18 5l2 2M15 8l2 2',
  document:
    'M14 3v4a1 1 0 0 0 1 1h4M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2zM9 9h1M9 13h6M9 17h6',
  tag: 'M7.5 7.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3z',
  phone: 'M6 5a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-14zM11 4h2M12 17v.01',
  cable:
    'M9.785 6l8.215 8.215l-2.054 2.054a5.81 5.81 0 1 1 -8.215 -8.215l2.054 -2.054zM4 20l3.5 -3.5M15 4l-3.5 3.5M20 9l-3.5 3.5',
  mat: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1v-14a1 1 0 0 1 1 -1zM8 8h8M8 12h8M8 16h8',
  box: 'M12 3l8 4.5v9l-8 4.5l-8 -4.5v-9l8 -4.5M12 12l8 -4.5M12 12v9M12 12l-8 -4.5',
} as const;

export type InventoryIconKey = keyof typeof PATHS;

/** Os dez itens padrão do catálogo (`InventoryDefaultItem` no backend). */
const BY_CODE: Readonly<Record<string, InventoryIconKey>> = {
  SPARE_TIRE: 'spare',
  JACK: 'jack',
  WHEEL_WRENCH: 'wrench',
  WARNING_TRIANGLE: 'triangle',
  SPARE_KEY: 'key',
  CRLV: 'document',
  TOLL_TAG: 'tag',
  PHONE_HOLDER: 'phone',
  CHARGER_CABLE: 'cable',
  FLOOR_MATS: 'mat',
};

/** Sem código (item da locadora, área do proprietário, histórico): tenta pelo nome. */
const BY_WORD: readonly (readonly [RegExp, InventoryIconKey])[] = [
  [/estepe|pneu/, 'spare'],
  [/macaco/, 'jack'],
  [/chave de roda|chave roda/, 'wrench'],
  [/triangulo/, 'triangle'],
  [/chave/, 'key'],
  [/documento|crlv/, 'document'],
  [/tag|pedagio|sem parar|conectcar/, 'tag'],
  [/suporte|celular/, 'phone'],
  [/cabo|carregador/, 'cable'],
  [/tapete/, 'mat'],
];

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Ícone do item: o código manda; sem código, a palavra do nome; senão, a caixa. */
export function inventoryIconKey(code: string | null | undefined, name: string): InventoryIconKey {
  if (code && BY_CODE[code]) return BY_CODE[code];
  const n = normalize(name);
  return BY_WORD.find(([re]) => re.test(n))?.[1] ?? 'box';
}

/**
 * Ícone de linha do item do inventário. Decorativo: o nome sempre vem escrito ao lado. No visual
 * novo é o `app-icon` com outro nome (ver `legacy-icons.ts`), e `stroke` não tem efeito.
 */
@Component({
  selector: 'app-inventory-icon',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', 'aria-hidden': 'true' },
  template: `
    @if (ui.on()) {
      <app-icon [name]="names[key()]" [size]="snap(size())" [attr.data-icon]="key()" />
    } @else {
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      [attr.stroke-width]="stroke()"
      stroke-linecap="round"
      stroke-linejoin="round"
      [attr.data-icon]="key()"
    >
      <path [attr.d]="path()" />
    </svg>
    }
  `,
})
export class InventoryIcon {
  protected readonly ui = inject(UiNext);
  protected readonly names = LEGACY_ICONS.inventory;
  protected readonly snap = nearestIconSize;

  readonly code = input<string | null>(null);
  readonly name = input.required<string>();
  readonly size = input(24);
  readonly stroke = input(1.8);

  protected readonly key = computed(() => inventoryIconKey(this.code(), this.name()));
  protected readonly path = computed(() => PATHS[this.key()]);
}
