import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * A placa desenhada das folhas da busca de multas (carros sem RENAVAM e "qual carro?"):
 * faixa azul e o texto. Decorativa: a linha diz "Placa XXX" para o leitor de tela.
 */
@Component({
  selector: 'app-fine-lookup-plate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex flex-col w-14 flex-none rounded overflow-hidden bg-white text-neutral-900 ring-[1.5px] ring-inset ring-neutral-800',
    'aria-hidden': 'true',
  },
  template: `
    <i class="block h-[7px] bg-blue-900"></i>
    <span class="text-center text-xs font-bold tracking-wide pt-0.5 pb-1">{{ plate() }}</span>
  `,
})
export class FineLookupPlate {
  readonly plate = input.required<string>();
}
