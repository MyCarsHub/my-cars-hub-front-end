import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { StickyActionBar } from '../../../../components/core/sticky-action-bar/sticky-action-bar';
import { faltamLabel } from '../cards/first-rental';
import { MissingRow } from '../create-summary';

/**
 * O rodapé do Novo aluguel abaixo de 1024px, só no visual novo (prancha AlugueisNovoPhone): voltar,
 * "29 semanas" com o total e "Criar". Os números são os da prévia que a página já mostra; antes de
 * haver valor, diz o que falta, e tocar no texto leva ao primeiro cartão que falta.
 *
 * `contents`: a barra se prende ao fundo da página, não a esta caixa.
 */
@Component({
  selector: 'app-rc-create-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StickyActionBar],
  host: { class: 'contents' },
  template: `
    <app-sticky-action-bar
      data-testid="create-bar"
      ariaLabel="Criar aluguel"
      backLabel="Voltar para Aluguéis"
      [actionLabel]="busy() ? 'Conferindo…' : 'Criar'"
      [actionDisabled]="busy()"
      (actionClick)="create.emit()"
      (back)="back.emit()"
    >
      @if (total(); as value) {
        <span class="truncate text-sm text-fg-muted" data-testid="create-bar-periods">{{ periods() }}</span>
        <span class="truncate text-base text-fg tabular-nums" data-testid="create-bar-total">{{ value }}</span>
      } @else if (first(); as f) {
        <button
          type="button"
          class="flex min-h-11 min-w-0 flex-col justify-center rounded-field text-left
                 focus-visible:outline-2 focus-visible:outline-primary-400"
          data-testid="create-bar-missing"
          (click)="go.emit(f.card)"
        >
          <span class="max-w-full truncate text-sm text-fg-muted">{{ label() }}</span>
          <span class="max-w-full truncate text-base text-fg">{{ f.name }}</span>
        </button>
      }
    </app-sticky-action-bar>
  `,
})
export class RcCreateBar {
  readonly missing = input<readonly MissingRow[]>([]);
  /** "29 semanas". */
  readonly periods = input('');
  /** O total da prévia da página; `null` sem valor ou sem datas. */
  readonly total = input<string | null>(null);
  readonly busy = input(false);

  readonly create = output<void>();
  readonly back = output<void>();
  readonly go = output<number>();

  protected readonly first = computed(() => this.missing()[0] ?? null);
  protected readonly label = computed(() => faltamLabel(this.missing().length));
}
