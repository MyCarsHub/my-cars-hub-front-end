import { ChangeDetectionStrategy, Component, input, output, viewChild } from '@angular/core';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';

export interface ConfirmLine {
  readonly label: string;
  readonly hint: string;
  readonly change: string;
}

/** Folha "Salvar os novos preços?" (canvas PrecoMultasAdmin, quadro 2). Os valores chegam prontos. */
@Component({
  selector: 'app-fines-pricing-confirm-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet],
  template: `
    <app-bottom-sheet title="Salvar os novos preços?" [busy]="busy()" (closed)="closed.emit()">
      <div class="flex flex-col gap-6" data-confirm-body>
        <p class="text-[0.9375rem] leading-normal text-fg-body">
          @if (unitText(); as unit) {
            O novo preço, <b class="font-semibold text-fg">{{ unit }} por consulta</b>,
          } @else {
            O novo preço
          }
          @if (fromText(); as from) {
            vale a partir de <b class="font-semibold text-fg">{{ from }}</b>;
          } @else {
            vale depois do aviso;
          }
          as locadoras serão avisadas com 30 dias. O que já foi cobrado não muda.
        </p>
        <ul class="flex flex-col gap-4">
          @for (line of lines(); track line.label) {
            <li class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <b class="block text-sm font-semibold text-fg">{{ line.label }}</b>
                <small class="block text-xs text-fg-muted mt-1">{{ line.hint }}</small>
              </div>
              <span class="text-[0.8125rem] tabular-nums whitespace-nowrap text-fg-body">{{
                line.change
              }}</span>
            </li>
          }
          @if (unitChange(); as change) {
            <li class="flex items-start justify-between gap-3" data-confirm-unit>
              <b class="text-sm font-semibold text-fg">Preço por consulta</b>
              <span class="text-[0.8125rem] tabular-nums whitespace-nowrap text-fg-body">{{
                change
              }}</span>
            </li>
          }
        </ul>
      </div>
      <div sheetFooter class="grid grid-cols-2 gap-3 lg:flex lg:justify-end">
        <button
          type="button"
          (click)="sheet().requestClose()"
          [disabled]="busy()"
          data-confirm-cancel
          class="press min-h-14 lg:min-h-12 lg:w-44 px-6 rounded-full text-base font-medium text-fg bg-canvas disabled:opacity-60
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          Cancelar
        </button>
        <button
          type="button"
          (click)="confirmed.emit()"
          [disabled]="busy()"
          data-confirm-save
          class="press min-h-14 lg:min-h-12 lg:w-44 px-6 rounded-full text-base font-semibold text-white bg-primary-500 hover:bg-primary-600
                 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
        >
          {{ busy() ? 'Salvando…' : 'Salvar preços' }}
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class FinesPricingConfirmSheet {
  readonly lines = input.required<readonly ConfirmLine[]>();
  /** "R$ 5,56", vindo da prévia do servidor; `null` quando ainda não chegou. */
  readonly unitText = input<string | null>(null);
  /** "01/02/2027": quando a mudança vale, da prévia do servidor; `null` quando ainda não chegou. */
  readonly fromText = input<string | null>(null);
  /** "R$ 5,36 → R$ 5,56", da prévia. */
  readonly unitChange = input<string | null>(null);
  readonly busy = input(false);

  readonly confirmed = output<void>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
}
