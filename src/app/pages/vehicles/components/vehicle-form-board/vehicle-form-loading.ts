import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * A edição do veículo antes de o carro chegar, no visual novo: os cartões e o Resumo do
 * `app-vehicle-form-board` nas mesmas colunas, com blocos no lugar dos campos.
 */
@Component({
  selector: 'app-vehicle-form-loading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_24.5rem]',
    role: 'status',
    'aria-busy': 'true',
  },
  template: `
    <span class="sr-only">Abrindo os dados do veículo.</span>
    <div class="min-w-0 space-y-stack" aria-hidden="true">
      @for (fields of cards; track $index) {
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
      <div [class]="'h-44 ' + block"></div>
      <div [class]="'h-4 w-3/4 ' + block"></div>
      <div [class]="'h-4 w-1/2 ' + block"></div>
      <div [class]="'h-12 ' + block"></div>
    </div>
  `,
})
export class VehicleFormLoading {
  /** Quantos campos tem cada cartão à vista: Placa, O carro, Documento. */
  protected readonly cards = [
    [1, 2],
    [1, 2, 3, 4, 5, 6],
    [1, 2, 3, 4],
  ];
  protected readonly block =
    'rounded-field bg-placeholder-fill animate-pulse motion-reduce:animate-none';
}
