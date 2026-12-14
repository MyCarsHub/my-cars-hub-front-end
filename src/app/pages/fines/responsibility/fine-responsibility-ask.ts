import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { FineListItem } from '../../../types/fine.types';
import { responsibilityCardLine, responsibilityRowLine } from './fine-responsibility';

/**
 * FEAT-0658 — a pergunta "Quem vai assumir esta multa?" na linha da lista (tela 25). A linha
 * inteira abre a multa; o botão só abre a escolha, então o clique e o teclado não sobem.
 */
@Component({
  selector: 'app-fine-responsibility-ask',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-start gap-0.5 mt-2', 'data-responsibility-ask': '' },
  template: `
    <span class="text-sm font-semibold text-fg">Quem vai assumir esta multa?</span>
    <small class="text-sm text-fg-subtle">{{ line() }}</small>
    <button
      type="button"
      aria-haspopup="dialog"
      data-responsibility-choose
      class="-my-1.5 inline-flex min-h-11 items-center p-0 text-sm font-semibold underline underline-offset-2
             text-primary-700 dark:text-primary-400 rounded
             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      (click)="onChoose($event)"
      (keydown.enter)="$event.stopPropagation()"
      (keydown.space)="$event.stopPropagation()"
    >
      Escolher quem assume
    </button>
  `,
})
export class FineResponsibilityAsk {
  readonly fine = input.required<Pick<FineListItem, 'rental'>>();
  readonly driverName = input<string | null>(null);
  readonly choose = output<void>();

  protected readonly line = computed(() => responsibilityRowLine(this.fine(), this.driverName()));

  protected onChoose(event: Event): void {
    event.stopPropagation();
    this.choose.emit();
  }
}

/**
 * FEAT-0658 — o cartão pintado no topo do detalhe (tela 26): pergunta enquanto a decisão está
 * pendente e some quando ela é tomada (quem usa controla com `@if`).
 */
@Component({
  selector: 'app-fine-responsibility-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PaintedCard],
  host: { class: 'block', 'data-responsibility-card': '' },
  template: `
    <app-painted-card tone="orange">
      <section class="flex flex-col gap-2" aria-labelledby="fine-responsibility-q">
        <span class="text-xs font-semibold uppercase tracking-wider text-white/85">Decisão pendente</span>
        <p id="fine-responsibility-q" class="m-0 text-[22px] lg:text-[26px] leading-tight font-bold tracking-tight">
          Quem vai assumir esta multa?
        </p>
        <p class="m-0 text-sm leading-snug text-white/90">{{ line() }}</p>
        <button
          type="button"
          aria-haspopup="dialog"
          data-responsibility-choose
          class="mt-2 inline-flex min-h-11 w-full lg:w-auto lg:self-start items-center justify-center rounded-xl px-5
                 bg-surface text-primary-700 dark:text-primary-400 text-sm font-semibold
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2
                 focus-visible:ring-offset-primary-500"
          (click)="choose.emit()"
        >
          Escolher quem assume
        </button>
      </section>
    </app-painted-card>
  `,
})
export class FineResponsibilityCard {
  readonly fine = input.required<Pick<FineListItem, 'rental' | 'infractionDate'>>();
  readonly driverName = input<string | null>(null);
  readonly choose = output<void>();

  protected readonly line = computed(() => responsibilityCardLine(this.fine(), this.driverName()));
}
