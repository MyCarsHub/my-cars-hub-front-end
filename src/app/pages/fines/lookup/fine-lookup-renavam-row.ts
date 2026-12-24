import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** "3 veículos sem RENAVAM" e "Completar", dentro do bloco ou da linha da busca automática. */
@Component({
  selector: 'app-fine-lookup-renavam-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'flex min-h-13 items-center justify-between gap-2.5 rounded-full bg-current/6 py-1 pr-1 pl-4 text-sm leading-5',
    'data-lookup-renavam': '',
  },
  template: `
    <span class="min-w-0">{{ text() }}</span>
    @if (ids().length > 0) {
      <button
        type="button"
        class="press inline-flex h-11 shrink-0 items-center rounded-full px-4 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        [class]="strong() ? 'bg-white text-black dark:bg-black dark:text-white' : 'bg-surface-strong text-fg'"
        [attr.aria-haspopup]="ids().length === 1 ? null : 'dialog'"
        (click)="complete.emit(ids())"
      >Completar</button>
    }
  `,
})
export class FineLookupRenavamRow {
  readonly count = input.required<number>();
  readonly ids = input.required<readonly string[]>();
  /** No bloco grande, que diz que ficam de fora e tem botão cheio. */
  readonly strong = input(false);
  readonly complete = output<readonly string[]>();

  protected readonly text = computed(() => {
    const n = this.count();
    const cars = n === 1 ? '1 veículo sem RENAVAM' : `${n} veículos sem RENAVAM`;
    if (!this.strong()) return cars;
    return n === 1 ? `${cars} fica de fora` : `${cars} ficam de fora`;
  });
}
