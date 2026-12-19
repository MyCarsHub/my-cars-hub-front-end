import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Um dado da faixa: nome embaixo, valor em cima e, se houver, o traçado de um ícone de 24px. */
export interface SpecStripItem {
  readonly label: string;
  readonly value: string | number | null | undefined;
  /** Atributo `d` de um `path` em viewBox 24x24, traço de 1.8 (ícones Tabler do canvas). */
  readonly icon?: string;
}

interface SpecStripCell {
  readonly label: string;
  readonly value: string;
  readonly icon: string | null;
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
 * `flex-col-reverse`. As colunas têm largura mínima: no celular de 360px cabem quatro, e o
 * que não cabe desce para a linha de baixo em vez de cortar o valor.
 */
@Component({
  selector: 'app-spec-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <dl
      class="m-0 grid grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))] gap-x-1 gap-y-3"
      [attr.aria-label]="ariaLabel()"
    >
      @for (cell of cells(); track cell.label) {
        <div class="flex min-w-0 flex-col-reverse items-center gap-1 text-center" data-spec>
          <dt class="text-xs text-fg-subtle">{{ cell.label }}</dt>
          <dd
            class="m-0 max-w-full truncate text-sm font-semibold tabular-nums"
            [class.text-fg]="!cell.empty"
            [class.text-fg-subtle]="cell.empty"
            [attr.aria-label]="cell.empty ? 'Não informado' : null"
          >
            {{ cell.value }}
          </dd>
          @if (cell.icon; as d) {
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

  protected readonly cells = computed<readonly SpecStripCell[]>(() =>
    this.items().map((item) => {
      const value = display(item.value);
      return {
        label: item.label,
        value: value ?? SPEC_STRIP_EMPTY,
        icon: item.icon ?? null,
        empty: value === null,
      };
    }),
  );
}
