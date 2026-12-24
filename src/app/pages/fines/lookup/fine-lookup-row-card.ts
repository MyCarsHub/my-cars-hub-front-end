import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Icon } from '../../../components/core/icon/icon';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { UiNext } from '../../../services/ui-next.service';

/** O visual do botão outline do cartão, sem a largura (quem usa decide como ele ocupa a linha). */
export const LOOKUP_OUTLINE_LOOK =
  'shrink-0 min-h-[44px] px-5 rounded-xl border border-edge bg-surface ' +
  'text-sm font-semibold text-fg-soft hover:bg-surface-muted transition-colors ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2';

/** O botão outline único do cartão (o mesmo do "Editar" de Vistorias automáticas). */
export const LOOKUP_OUTLINE_BUTTON = `${LOOKUP_OUTLINE_LOOK} w-full @min-[592px]:w-auto`;

const LOOKUP_SHEET_BUTTON =
  'inline-flex items-center justify-center min-h-[48px] px-5 rounded-xl text-[15px] font-semibold ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-60';

/**
 * O botão laranja do rodapé das folhas da busca ("Buscar", "Buscar 3 carros · <total>", o total
 * pelo preço do servidor).
 */
export const LOOKUP_SHEET_PRIMARY = `${LOOKUP_SHEET_BUTTON} bg-primary-500 hover:bg-primary-600 text-white`;

/**
 * Canvas "Multas: redesenho (15/12)": confirmar a busca é verde; um tom abaixo do tile "Com o
 * motorista" (`emerald-700`) para o texto branco passar o AA (5,5:1). O laranja fica no "Nova multa".
 */
export const LOOKUP_SHEET_CONFIRM = `${LOOKUP_SHEET_BUTTON} bg-emerald-700 hover:bg-emerald-800 text-white`;

/** "Buscar agora" do cartão: verde sólido, 44 px, o toque afunda (0,97). */
export const LOOKUP_NOW_LOOK =
  'press shrink-0 min-h-[44px] px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 ' +
  'text-sm font-semibold text-white transition-colors ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2';

/** O botão de contorno do rodapé das folhas da busca ("Cancelar", "Fechar"). */
export const LOOKUP_SHEET_SECONDARY = `${LOOKUP_SHEET_BUTTON} border border-edge text-fg-soft hover:bg-surface-muted`;

/** Link de texto dentro do cartão ("2 carros sem RENAVAM: completar"), alvo de 44 px. */
export const LOOKUP_TEXT_LINK =
  'inline-flex items-center min-h-[44px] -my-2.5 text-sm font-semibold text-primary-700 dark:text-primary-300 ' +
  'underline underline-offset-[3px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 rounded';

/**
 * FEAT-0652 — o casco do cartão de linha neutro de Vistorias (`inspection-schedules-block`):
 * ícone, título, chip, as linhas de resumo (conteúdo) e UM botão outline (`[cardAction]`).
 * Uma coluna no celular; linha com o botão à direita a partir de 592 px do `@container`.
 * Neutro de propósito: a cor de estado fica só no chip.
 */
@Component({
  selector: 'app-fine-lookup-row-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, StatusChip],
  host: { class: '@container block' },
  template: `
    <section
      [attr.aria-labelledby]="headingId()"
      class="rounded-2xl bg-surface border border-edge shadow-sm px-4 sm:px-6 py-4
             flex flex-col @min-[592px]:flex-row @min-[592px]:items-center
             @min-[592px]:justify-between gap-3 next:gap-4 next:p-4"
    >
      <div class="flex items-start gap-3 min-w-0">
        @if (next()) {
          <!-- Visual novo: a lupa sozinha, sem fundo; a cor de estado é só do chip. -->
          <app-icon name="search" [size]="20" class="mt-0.5 shrink-0 text-fg-body" data-lookup-icon />
        } @else {
        <span
          data-lookup-icon
          class="shrink-0 w-11 h-11 rounded-xl flex items-center justify-center"
          [class]="active() ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-surface-sunken next:bg-chip-neutral text-fg-subtle'"
          aria-hidden="true"
        >
          <ng-content select="[cardIcon]" />
        </span>
        }
        <div class="min-w-0 flex flex-col gap-0.5">
          <div class="flex flex-wrap items-center gap-2">
            <h2 [id]="headingId()" class="text-base font-semibold text-fg">{{ title() }}</h2>
            @if (chip(); as text) {
              <app-status-chip [tone]="active() ? 'green' : 'neutral'" size="sm" data-lookup-state>{{ text }}</app-status-chip>
            }
          </div>
          <ng-content />
        </div>
      </div>
      <ng-content select="[cardAction]" />
    </section>
  `,
})
export class FineLookupRowCard {
  readonly title = input.required<string>();
  readonly headingId = input.required<string>();
  readonly chip = input<string | null>(null);
  /** Ícone verde só com a busca ativa e nada a bloqueando; neutro no resto (como Vistorias). */
  readonly active = input(true);

  protected readonly next = inject(UiNext).on;
}
