import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Um detalhe antes de ele chegar: as duas colunas da página com blocos no lugar do texto. Peça só do visual novo. */
@Component({
  selector: 'app-detail-loading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]',
    role: 'status',
    'aria-busy': 'true',
  },
  template: `
    <span class="sr-only">{{ label() }}</span>
    @for (column of columns(); track $index) {
      <div class="min-w-0 space-y-stack" aria-hidden="true">
        @for (lines of column; track $index) {
          <div class="space-y-4 rounded-card bg-surface p-4 sm:p-6">
            <div [class]="'h-6 w-32 ' + block"></div>
            @for (line of lines; track line) {
              <div [class]="'h-5 ' + block"></div>
            }
          </div>
        }
      </div>
    }
  `,
})
export class DetailLoading {
  /** O que o leitor de tela ouve ("Abrindo a manutenção."). */
  readonly label = input.required<string>();
  /** Cartões por coluna, e as linhas de cada um. */
  readonly columns = input<readonly (readonly (readonly number[])[])[]>([
    [[1, 2, 3, 4], [1, 2, 3]],
    [[1, 2, 3, 4, 5, 6], [1, 2], [1]],
  ]);

  protected readonly block = 'rounded-field bg-placeholder-fill animate-pulse motion-reduce:animate-none';
}
