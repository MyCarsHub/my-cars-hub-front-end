import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';

import { UiNext } from '../../services/ui-next.service';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { hasTopLayer, raise } from '../core/bottom-sheet/top-layer';
import { Button } from '../core/button/button';
import { Icon } from '../core/icon/icon';
import { Calendar } from './calendar';
import { brDay } from './calendar-math';
import { placePanel } from './place-panel';

let nextId = 0;

/** Largura a partir da qual o painel flutua e mostra dois meses (a mesma do shell). */
const WIDE_QUERY = '(min-width: 1024px)';

/**
 * Campo de data que abre um calendário (`yyyy-MM-dd`). `value` é `model()`: use `[(value)]`.
 *
 * - Celular: o painel abre NO FLUXO, logo abaixo do campo. O host vira `display: contents`
 *   para o painel poder ocupar a linha inteira de uma grade (`grid-column: 1 / -1`) quando o
 *   campo divide a linha com outro (o "Às" ao lado do "Pega o carro em").
 * - Computador (≥ 1024px): o painel flutua sobre a página; com `months=2`, dois meses lado a
 *   lado.
 * - `rangeStart` pinta o período de `rangeStart` até o valor (a devolução).
 * - Tocar um dia escolhe; "Pronto", Esc ou um toque fora fecham. O texto do rodapé é do
 *   chamador (conteúdo projetado), porque é ele quem sabe o que a data significa.
 * - Os meses, o teclado e os dias marcados são do `app-calendar`.
 * - Visual novo no celular: o calendário abre numa folha, o motor de todos os popups.
 */
@Component({
  selector: 'app-calendar-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, Calendar, Icon, NgTemplateOutlet],
  templateUrl: './calendar-field.html',
  styleUrl: './calendar-field.css',
  host: {
    '[class.next]': 'next()',
    '(document:pointerdown)': 'onOutside($event)',
    '(focusout)': 'onFocusOut($event)',
  },
})
export class CalendarField {
  readonly label = input.required<string>();
  readonly required = input(false);
  /** yyyy-MM-dd */
  readonly value = model('');
  readonly min = input<string | null>(null);
  readonly max = input<string | null>(null);
  /** Início do período a pintar (a retirada, quando o campo é a devolução). */
  readonly rangeStart = input<string | null>(null);
  /** Fim do período a pintar (o "até", quando o campo é o "de"). */
  readonly rangeEnd = input<string | null>(null);
  /** Meses lado a lado no computador (no celular, sempre um). */
  readonly months = input<1 | 2>(1);
  /** Dias marcados: ver `Calendar`. */
  readonly blockedDays = input<ReadonlySet<string> | null>(null);
  readonly doneDays = input<ReadonlySet<string> | null>(null);
  readonly doneLabel = input('Já repassado');
  readonly markedDays = input<ReadonlySet<string> | null>(null);
  readonly markedLabel = input('Dia em que entrou aluguel');
  /** Mostra "Limpar" ao lado do "Pronto": para a data que pode ficar vazia. */
  readonly clearable = input(false);
  /** Texto de apoio abaixo do campo; dá lugar ao erro. */
  readonly hint = input('');
  readonly error = input<string | null>(null);
  readonly placeholder = input('dd/mm/aaaa');
  readonly testId = input('');
  /** O painel fechou (o chamador marca o campo como visitado). */
  readonly closed = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly next = inject(UiNext).on;
  /** Visual novo no computador: o painel sobe para a camada do topo, e nenhum cartão o corta. */
  protected readonly floats = computed(() => this.next() && this.wide() && hasTopLayer());
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  protected readonly id = `cf-${++nextId}`;
  protected readonly open = signal(false);
  private readonly wide = signal(false);

  protected readonly shown = computed(() => (this.wide() ? this.months() : 1));
  protected readonly inSheet = computed(() => this.next() && !this.wide());
  protected readonly describedBy = computed(() =>
    this.error() ? `${this.id}-err` : this.hint() ? `${this.id}-hint` : null,
  );
  protected readonly display = computed(() => brDay(this.value()));

  constructor() {
    const view = inject(DOCUMENT).defaultView;
    afterRenderEffect((onCleanup) => {
      const panel = this.panel()?.nativeElement;
      if (!panel || !this.floats() || !view) return;
      const place = (): void => {
        const field = this.host.nativeElement.querySelector<HTMLElement>('.cf-anchor');
        if (field) placePanel(panel, field, view);
      };
      raise(panel);
      place();
      view.addEventListener('scroll', place, { capture: true, passive: true });
      view.addEventListener('resize', place);
      onCleanup(() => {
        view.removeEventListener('scroll', place, { capture: true });
        view.removeEventListener('resize', place);
      });
    });
    const mq = view?.matchMedia?.(WIDE_QUERY);
    if (mq) {
      this.wide.set(mq.matches);
      const onChange = (e: MediaQueryListEvent): void => this.wide.set(e.matches);
      mq.addEventListener?.('change', onChange);
      inject(DestroyRef).onDestroy(() => mq.removeEventListener?.('change', onChange));
    }
  }

  // ------------------------------------------------------------------ abrir e fechar
  protected toggle(): void {
    if (this.open()) this.close(false);
    else this.open.set(true);
  }

  /** Fecha o painel; `returnFocus` devolve o foco ao campo (Pronto, Esc). */
  close(returnFocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    this.closed.emit();
    if (returnFocus) {
      afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.cf-f')?.focus(), {
        injector: this.injector,
      });
    }
  }

  protected onOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node | null)) {
      this.close(false);
    }
  }

  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (this.open() && next && !this.host.nativeElement.contains(next)) this.close(false);
  }
}
