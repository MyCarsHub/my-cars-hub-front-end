import {
  DestroyRef,
  Directive,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';

/** De que lado da fileira há mais opções fora da vista. */
export type EdgeFadeMore = 'start' | 'end' | 'both';

/**
 * Diz em `data-more` de que lado uma fileira que rola tem conteúdo escondido, para o CSS de quem
 * usa apagar essa borda aos poucos em vez de cortar uma palavra no meio. Sem nada escondido o
 * atributo não existe. Recebe as opções da fileira (mudaram, mede de novo); `null` desliga.
 */
@Directive({
  selector: '[appEdgeFade]',
  host: { '[attr.data-more]': 'more()', '(scroll)': 'measure()' },
})
export class EdgeFade {
  readonly among = input.required<readonly unknown[] | null>({ alias: 'appEdgeFade' });

  private readonly row: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly more = signal<EdgeFadeMore | null>(null);
  private observer: ResizeObserver | null = null;

  constructor() {
    afterRenderEffect(() => {
      this.among();
      untracked(() => {
        this.watch();
        this.measure();
      });
    });
    inject(DestroyRef).onDestroy(() => this.observer?.disconnect());
  }

  /** A fileira e cada opção: a letra que chega ou uma contagem nova muda o que cabe. */
  private watch(): void {
    this.observer?.disconnect();
    if (this.among() === null || typeof ResizeObserver !== 'function') return;
    this.observer ??= new ResizeObserver(() => this.measure());
    this.observer.observe(this.row);
    for (const option of Array.from(this.row.children)) this.observer.observe(option);
  }

  protected measure(): void {
    if (this.among() === null) {
      this.more.set(null);
      return;
    }
    // Um pixel de folga: em tela com zoom a rolagem para em fração.
    const start = this.row.scrollLeft > 1;
    const end = this.row.scrollWidth - this.row.clientWidth - this.row.scrollLeft > 1;
    this.more.set(start && end ? 'both' : start ? 'start' : end ? 'end' : null);
  }
}
