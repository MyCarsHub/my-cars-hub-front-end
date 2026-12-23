import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A edição antes de o registro chegar: as colunas do `app-form-board` com blocos nos campos. */
@Component({
  selector: 'app-form-loading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_24.5rem]',
    role: 'status',
    'aria-busy': 'true',
  },
  template: `
    <span class="sr-only">{{ label() }}</span>
    <div class="min-w-0 space-y-stack" aria-hidden="true">
      @for (fields of cards(); track $index) {
        <div class="@container rounded-card bg-surface p-4 sm:p-6">
          <div [class]="'h-6 w-32 ' + block"></div>
          <div class="mt-6 grid gap-5 @lg:grid-cols-2">
            @for (field of fields; track field) {
              <div class="space-y-2">
                <div [class]="'h-4 w-24 ' + block"></div>
                <div [class]="'h-12 ' + block"></div>
              </div>
            }
          </div>
        </div>
      }
    </div>
    <div class="hidden space-y-5 rounded-card bg-surface p-6 lg:block" aria-hidden="true">
      <div [class]="'h-6 w-24 ' + block"></div>
      <div [class]="'h-4 w-3/4 ' + block"></div>
      <div [class]="'h-4 w-1/2 ' + block"></div>
      <div [class]="'h-12 ' + block"></div>
    </div>
  `,
})
export class FormLoading {
  /** O que o leitor de tela ouve: "Abrindo os dados do motorista." */
  readonly label = input.required<string>();
  /** Os campos de cada cartão à vista: `[[1, 2], [1, 2, 3]]`. */
  readonly cards = input<readonly (readonly number[])[]>([[1, 2, 3, 4], [1, 2, 3, 4]]);

  protected readonly block =
    'rounded-field bg-placeholder-fill animate-pulse motion-reduce:animate-none';
}
