import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from '@angular/core';

import { UiNext } from '../../../services/ui-next.service';
import { Icon } from '../icon/icon';
import type { IconName } from '../icon/icon-set';

/** Um dado da faixa: nome embaixo, valor em cima e, se houver, o traçado de um ícone de 24px. */
export interface SpecStripItem {
  readonly label: string;
  readonly value: string | number | null | undefined;
  /** Atributo `d` de um `path` em viewBox 24x24, traço de 1.8 (ícones Tabler do canvas). */
  readonly icon?: string;
  /** Visual novo: o mesmo ícone, no desenho de dois tons do app. */
  readonly glyph?: IconName;
}

interface SpecStripCell {
  readonly label: string;
  readonly value: string;
  readonly icon: string | null;
  readonly glyph: IconName | null;
  readonly empty: boolean;
}

/** O que a faixa mostra no lugar de um dado que ainda não foi informado. */
export const SPEC_STRIP_EMPTY = '—';

function display(value: SpecStripItem['value']): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

/**
 * Faixa de dados do herói (KM, Combustível, Câmbio, FIPE): ícone, valor e nome, lado a lado.
 * Em `dl`, com `dt` antes de `dd` no DOM; a ordem visual (ícone, valor, nome) vem do
 * `flex-col-reverse`. O valor nunca é cortado: em largura estreita (o cartão do herói no
 * celular e na coluna do computador) a faixa vira duas colunas, para o dinheiro inteiro da
 * FIPE caber ("R$ 71.400,00"); a partir de 24rem de cartão, quatro. A largura é a do
 * próprio componente (`@container`), não a da tela.
 */
@Component({
  selector: 'app-spec-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [Icon],
  /* Visual novo: ícone à esquerda e, ao lado, o valor sobre o nome. */
  styles: `
    .ui-next app-spec-strip:not(.theme-paper *) > dl {
      /* Colunas iguais, que cedem espaço à vizinha antes de partir o dinheiro em duas linhas. */
      grid-template-columns: repeat(2, minmax(min-content, 1fr));
      gap: calc(var(--spacing) * 5) calc(var(--spacing) * 4);
    }
    .ui-next app-spec-strip:not(.theme-paper *) [data-spec] {
      display: grid;
      grid-template-columns: auto minmax(min-content, 1fr);
      gap: 0 calc(var(--spacing) * 3);
      text-align: left;
    }
    .ui-next app-spec-strip:not(.theme-paper *) dt {
      grid-column-start: 2;
      font-size: var(--text-sm);
      line-height: var(--text-sm--line-height);
    }
    .ui-next app-spec-strip:not(.theme-paper *) dd {
      grid-area: 1 / 2;
      overflow-wrap: break-word;
      font-size: var(--text-base);
      line-height: var(--text-base--line-height);
    }
    .ui-next app-spec-strip:not(.theme-paper *) :is(svg, app-icon) {
      grid-row: 1 / span 2;
    }
    /* Meia página com o menu lateral aberto: aperta o vão, e "42.000 km" segue numa linha. */
    @container (max-width: 17rem) {
      .ui-next app-spec-strip:not(.theme-paper *) > dl {
        column-gap: var(--spacing);
      }
      .ui-next app-spec-strip:not(.theme-paper *) [data-spec] {
        column-gap: calc(var(--spacing) * 2);
      }
    }
  `,
  host: { class: '@container block min-w-0' },
  template: `
    <dl
      class="m-0 grid grid-cols-2 @min-[24rem]:grid-cols-4 gap-x-1 gap-y-3"
      [attr.aria-label]="ariaLabel()"
    >
      @for (cell of cells(); track $index) {
        <div class="flex min-w-0 flex-col-reverse items-center gap-1 text-center" data-spec>
          <dt class="text-xs text-fg-subtle">{{ cell.label }}</dt>
          <dd
            class="m-0 max-w-full text-sm font-semibold tabular-nums [overflow-wrap:anywhere]"
            [class.text-fg]="!cell.empty"
            [class.text-fg-subtle]="cell.empty"
            [attr.aria-label]="cell.empty ? 'Não informado' : null"
          >
            {{ cell.value }}
          </dd>
          @if (next() && cell.glyph; as glyph) {
            <app-icon class="self-center text-fg-muted" [name]="glyph" [size]="24" />
          } @else if (cell.icon; as d) {
            <svg
              class="h-[22px] w-[22px] flex-none text-fg-muted"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path [attr.d]="d" />
            </svg>
          }
        </div>
      }
    </dl>
  `,
})
export class SpecStrip {
  readonly items = input.required<readonly SpecStripItem[]>();
  readonly ariaLabel = input<string | null>(null);
  protected readonly next = inject(UiNext).on;

  protected readonly cells = computed<readonly SpecStripCell[]>(() =>
    this.items().map((item) => {
      const value = display(item.value);
      return {
        label: item.label,
        value: value ?? SPEC_STRIP_EMPTY,
        icon: item.icon ?? null,
        glyph: item.glyph ?? null,
        empty: value === null,
      };
    }),
  );
}
