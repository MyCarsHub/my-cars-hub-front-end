import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';

export type StatusChipTone = 'green' | 'orange' | 'amber' | 'neutral' | 'blue' | 'red' | 'white';

/** As mesmas classes de `status-maps.ts`, para o chip dizer a mesma coisa em todo lugar. */
const TONE: Record<StatusChipTone, string> = {
  green: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
  orange: 'bg-primary-50 dark:bg-primary-500/15 text-primary-700 dark:text-primary-300',
  amber: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200',
  neutral: 'bg-surface-sunken dark:bg-surface-strong next:bg-chip-neutral text-fg-muted',
  blue: 'bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300',
  red: 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200',
  white: 'bg-white/15 text-white',
};

const BASE =
  'inline-flex items-center rounded-full font-semibold whitespace-nowrap flex-none ' +
  'transition-colors duration-300 motion-reduce:transition-none';

/**
 * `wrap`: rótulo longo quebra em mais de uma linha dentro da coluna em vez de ser cortado.
 * Altura mínima no lugar da fixa; `rounded-xl` (12px) é igual a `rounded-full` numa linha só
 * (o chip tem 22-26px) e não vira uma bolha em duas.
 */
const WRAP_BASE =
  'inline-flex items-center rounded-xl font-semibold whitespace-normal break-words ' +
  '[overflow-wrap:anywhere] max-w-full min-w-0 text-left leading-tight ' +
  'transition-colors duration-300 motion-reduce:transition-none';

/**
 * Chip de situação: só texto sobre o fundo tingido. Sem bolinha, por decisão do dono:
 * a cor já diz o estado, e o texto já diz qual.
 *
 * `colorClass` existe para quem já tem a classe pronta em `status-maps.ts`, que
 * continua sendo a fonte das cores de status (`Alugado`, `Disponível`...).
 */
@Component({
  selector: 'app-status-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  /*
   * No visual novo o azul é o oficial da marca, venha ele do tom ou de uma classe pronta de
   * `status-maps.ts` ("Ativo", "Agendada"): todo chip azul do app muda aqui, num lugar só.
   */
  styles: `
    .ui-next app-status-chip[class*='bg-blue-']:not(.theme-paper *) {
      background-color: var(--color-brand-blue-soft);
      color: var(--color-brand-blue-strong);
    }
  `,
  host: { '[class]': 'hostClass()' },
  template: `<ng-content />`,
})
export class StatusChip {
  readonly tone = input<StatusChipTone>('neutral');
  readonly size = input<'sm' | 'md'>('md');
  readonly colorClass = input<string | null>(null);
  /** Opt-in: o rótulo quebra linha em vez de passar da coluna (texto longo, celular). */
  readonly wrap = input(false);

  protected readonly hostClass = computed(() => {
    const color = this.colorClass() ?? TONE[this.tone()];
    if (this.wrap()) {
      const size = this.size() === 'sm' ? 'min-h-[22px] py-0.5 px-2 text-xs' : 'min-h-[26px] py-1 px-2.5 text-[12.5px]';
      return `${WRAP_BASE} ${size} ${color}`;
    }
    const size = this.size() === 'sm' ? 'h-[22px] px-2 text-xs' : 'h-[26px] px-2.5 text-[12.5px]';
    // The new look has one small chip, 24px high.
    const room = this.size() === 'sm' ? ' next:h-6 next:px-2.5' : '';
    return `${BASE} ${size}${room} ${color}`;
  });
}
