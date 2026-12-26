import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { UiNext } from '../../../services/ui-next.service';
import { focusableIn, trapTab } from '../overlay/focus-trap';
import { LiveSheet } from './live-sheet';
import { TOP_RANK, stayAbove } from './top-layer';
import { SHEET_EDGE, SHEET_NEXT, SHEET_TODAY, SheetShape, SheetSize } from './sheet-look';
import { SheetStack } from './sheet-stack.service';
import {
  BOTTOM_SHEET_LEAVE_MS,
  BOTTOM_SHEET_REDUCED_FADE_MS,
  SHEET_TODAY_MOTION,
} from './sheet-today-motion';

export { BOTTOM_SHEET_LEAVE_MS, BOTTOM_SHEET_REDUCED_FADE_MS };

let nextId = 0;

/**
 * Folha inferior no celular, diálogo centralizado no desktop (≥1024px).
 *
 * Reutilizável: o conteúdo entra por projeção; o rodapé de ações, pelo slot
 * `[sheetFooter]`; uma foto ao lado do título, pelo `[sheetLead]`; os 3 pontos ao lado do X, pelo
 * `[sheetTools]`. Quem usa controla a existência com `@if` e recebe `closed`
 * DEPOIS da animação de saída — então basta trocar o sinal no handler.
 *
 * Movimento (só transform/opacity, GPU):
 * - celular: sobe de baixo com curva de mola estilo iOS (320ms), puxador visível;
 * - desktop: escala 0,96→1 com fade (200ms), centralizado, largura limitada;
 * - fundo: fade + blur; saída em {@link BOTTOM_SHEET_LEAVE_MS};
 * - `prefers-reduced-motion`: sem deslocamento nem escala, só aparece.
 *
 * Teclado: Esc fecha; Tab fica preso dentro da folha; o foco vai para o primeiro
 * campo/botão ao abrir e volta para quem abriu ao fechar.
 *
 * No visual novo é o motor de TODOS os popups (confirmar, detalhe, marcar como paga, resultado):
 * `LiveSheet` liga a mola e o dedo (`SheetMotion`), a pilha (`SheetStack`) e o teclado.
 */
@Component({
  selector: 'app-bottom-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape($event)',
  },
  styles: SHEET_TODAY_MOTION,
  template: `
    <div
      #layer
      [class]="look().layer"
      [class.leaving]="leaving() && !next"
      [class.is-bare]="bare()"
      [attr.popover]="next ? 'manual' : null"
      data-testid="bottom-sheet"
    >
      <div #veil [class]="look().veil" (click)="requestClose()" aria-hidden="true"></div>
      <div [class]="look().stage">
        <section
          #panel
          [attr.role]="dialogRole()"
          aria-modal="true"
          [attr.tabindex]="next ? -1 : null"
          [attr.aria-labelledby]="bare() ? (labelledBy() ?? titleId) : titleId"
          [attr.aria-describedby]="next && subtitle() && !bare() ? titleId + '-text' : null"
          [class]="panelClass()"
          (keydown.tab)="onTab($event)"
        >
          @if (bare()) {
            <!-- O conteúdo desenha tudo (topo, título, X, ações); o h2 só existe se ninguém rotulou. -->
            @if (!labelledBy()) {
              <h2 [id]="titleId" class="sr-only">{{ title() }}</h2>
            }
            <div #body [class]="look().bareBody" (scroll)="measure()"><ng-content select="[sheetBare]" /></div>
          } @else {
          <header [class]="look().header" [attr.data-sheet-handle]="next ? '' : null">
            <div [class]="look().grabber" aria-hidden="true"></div>
            <div class="flex items-start justify-between gap-3">
              <ng-content select="[sheetLead]" />
              <div class="min-w-0" [class.grow]="next">
                <h2 [id]="titleId" [class]="look().title" [class.sr-only]="hideTitle()">{{ title() }}</h2>
                @if (subtitle()) {
                  <p [id]="next ? titleId + '-text' : null" [class]="look().subtitle">{{ subtitle() }}</p>
                }
              </div>
              <ng-content select="[sheetTools]" />
              @if (closable()) {
                <button
                  type="button"
                  [class]="look().close"
                  aria-label="Fechar"
                  data-testid="bottom-sheet-close"
                  (click)="requestClose()"
                >
                  <svg viewBox="0 0 20 20" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path d="M5 5l10 10M15 5L5 15" stroke-linecap="round" />
                  </svg>
                </button>
              }
            </div>
          </header>
          <div
            #body
            [class]="look().body"
            [class.quiet]="quietScroll()"
            [style.mask-image]="fade() ? 'linear-gradient(to bottom, #000 calc(100% - 32px), transparent)' : null"
            [style.-webkit-mask-image]="fade() ? 'linear-gradient(to bottom, #000 calc(100% - 32px), transparent)' : null"
            (scroll)="measure()"
          >
            <ng-content />
          </div>
          <footer [class]="look().footer">
            <ng-content select="[sheetFooter]" />
          </footer>
          }
        </section>
      </div>
    </div>
  `,
})
export class BottomSheet implements OnInit, OnDestroy {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null>(null);
  /** O conteúdo desenha o próprio título (ex.: confirmação centralizada); o h2 fica só para leitores de tela. */
  readonly hideTitle = input(false);
  /**
   * `xl`: a grade de planos com cinco colunas (Assinatura → Mudar de plano).
   * `wide`: 820px no desktop — o Pix da assinatura (QR à esquerda, passos à direita).
   * `panel`: 1010px no computador, as permissões de um acesso (dois grupos e o resumo).
   * `sm`: o confirmar, estreito (só no visual novo; no de hoje é `md`).
   */
  readonly size = input<SheetSize>('md');
  /** Bloqueia Esc/fundo enquanto uma ação está em voo. */
  readonly busy = input(false);
  /**
   * Esconde a barra de rolagem do corpo (continua rolável) e desvanece a borda de baixo
   * enquanto houver mais conteúdo abaixo. Opt-in: as demais folhas não mudam.
   */
  readonly quietScroll = input(false);
  /** `false` esconde o X (aviso bloqueante): quem usa deve oferecer a saída por um botão. */
  readonly closable = input(true);
  /**
   * `bare`: sem cabeçalho, rodapé nem margens — o conteúdo (slot `[sheetBare]`) desenha tudo.
   * Cantos de 28 px, janela de 480 px a partir de 1024 px, entrada em mola (novidade v2).
   */
  readonly variant = input<'default' | 'bare'>('default');
  /** Só `bare`, no visual novo: 756px no tablet e 940px no computador (`app-painted-sheet`). */
  readonly bareWide = input(false, { transform: booleanAttribute });
  /** Id do título que o conteúdo desenha (só `bare`). */
  readonly labelledBy = input<string | null>(null);
  /** `alertdialog`: interrompe e espera uma resposta (o confirmar). */
  readonly dialogRole = input<'dialog' | 'alertdialog'>('dialog');
  /** Só no visual novo: no de hoje toda forma é a folha. */
  readonly shape = input<SheetShape>('sheet');
  /**
   * Quem usa pode recusar o fechamento. Se a folha ainda existir depois de `closed`, ela volta, em
   * vez de ficar invisível e por cima da página. Só no visual novo.
   */
  readonly comesBack = input(false, { transform: booleanAttribute });
  /** O bloqueio de acesso: nada que abra depois fica por cima dele, só o aviso. Só no visual novo. */
  readonly pinned = input(false, { transform: booleanAttribute });
  /** No celular abre onde fica, sem subir: o conteúdo tem a entrada dele. Só no visual novo. */
  readonly inPlace = input(false, { transform: booleanAttribute });
  /** Encostada nas bordas de baixo, larga e quase da altura da tela (o Menu). Só no visual novo. */
  readonly edge = input(false, { transform: booleanAttribute });
  protected readonly bare = computed(() => this.variant() === 'bare');
  protected readonly panelClass = computed(() => {
    const { panel, bare, bareWide, framed, width } = this.look();
    if (this.bareWide() && bareWide) return `${panel} ${bareWide}`;
    return this.bare() ? `${panel} ${bare}` : `${panel} ${framed} ${width[this.size()]}`;
  });
  readonly closed = output<void>();

  protected readonly titleId = `bottom-sheet-title-${++nextId}`;
  protected readonly leaving = signal(false);
  private readonly layer = viewChild.required<ElementRef<HTMLElement>>('layer');
  private readonly veil = viewChild.required<ElementRef<HTMLElement>>('veil');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  /** Há mais conteúdo abaixo da dobra (só mede com `quietScroll`). */
  protected readonly fade = signal(false);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly stack = inject(SheetStack);
  /** Vale para a vida toda desta folha: a chave não troca o visual de um popup aberto. */
  protected readonly next = untracked(inject(UiNext).on);
  protected readonly look = computed(() => {
    if (!this.next) return SHEET_TODAY;
    return this.edge() ? SHEET_EDGE : SHEET_NEXT[this.shape()];
  });
  private opener: HTMLElement | null = null;
  private leaveTimer: ReturnType<typeof setTimeout> | null = null;
  private observer: ResizeObserver | null = null;
  /** Só no visual novo. */
  private live: LiveSheet | null = null;
  private unpin: (() => void) | null = null;

  constructor() {
    afterNextRender(() => {
      if (this.next) this.live = this.rise();
      if (this.live?.pinned) {
        const layer = this.live.layer;
        this.unpin = stayAbove(this.doc, TOP_RANK.paywall, () => layer);
      }
      this.focusFirst();
      this.measure();
      const view = this.doc.defaultView;
      if (view && 'ResizeObserver' in view) {
        const ro = new view.ResizeObserver(() => this.measure());
        ro.observe(this.body().nativeElement);
        const inner = this.body().nativeElement.firstElementChild;
        if (inner) ro.observe(inner);
        this.observer = ro;
      }
    });
  }

  ngOnInit(): void {
    const active = this.doc.activeElement;
    this.opener = active instanceof HTMLElement ? active : null;
  }

  protected measure(): void {
    if (!this.quietScroll()) {
      this.fade.set(false);
      return;
    }
    const el = this.body().nativeElement;
    this.fade.set(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  }

  ngOnDestroy(): void {
    // A saída animada não termina numa folha que já saiu da tela: emitir `closed` depois
    // disso dispara NG0953 (quem usa navegou ou destruiu a folha no meio da animação).
    if (this.leaveTimer !== null) clearTimeout(this.leaveTimer);
    this.observer?.disconnect();
    this.unpin?.();
    if (this.next) {
      this.live?.destroy();
      return;
    }
    // Devolve o foco a quem abriu, se ele ainda estiver na página.
    if (this.opener && this.doc.contains(this.opener)) this.opener.focus();
  }

  /**
   * Fecha com a animação de saída. `force` ignora o `busy` — para quem fecha a
   * folha no MESMO tique em que a ação terminou (o input ainda não atualizou).
   */
  requestClose(force = false): void {
    this.close(force);
  }

  private close(force: boolean, velocity?: number): void {
    if ((this.busy() && !force) || this.leaving()) return;
    this.leaving.set(true);
    if (this.live) {
      this.live.leave(() => this.left(), velocity);
      return;
    }
    const reduced = this.doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const reducedDelay = this.bare() ? BOTTOM_SHEET_REDUCED_FADE_MS : 0;
    this.leaveTimer = setTimeout(() => {
      this.leaveTimer = null;
      this.closed.emit();
    }, reduced ? reducedDelay : BOTTOM_SHEET_LEAVE_MS);
  }

  private rise(): LiveSheet {
    return new LiveSheet(
      {
        host: this.host,
        layer: this.layer().nativeElement,
        veil: this.veil().nativeElement,
        panel: this.panel().nativeElement,
        body: this.body().nativeElement,
        alert: this.shape() === 'alert',
        inPlace: this.inPlace(),
        pinned: this.pinned(),
        busy: () => this.busy(),
        close: (velocity) => this.close(false, velocity),
      },
      this.stack,
    );
  }

  private left(): void {
    if (this.comesBack()) this.live?.returnFocus();
    this.closed.emit();
    if (!this.comesBack()) return;
    // Só roda se a folha sobreviver a esta renderização: ninguém a fechou de verdade.
    afterNextRender(
      () => {
        this.leaving.set(false);
        this.live?.comeBack();
      },
      { injector: this.injector },
    );
  }

  /** No visual novo o Esc e o Tab são da pilha: só o popup de cima responde. */
  protected onEscape(event: Event): void {
    if (this.next) return;
    event.preventDefault();
    this.requestClose();
  }

  protected onTab(event: Event): void {
    if (this.next) return;
    trapTab(event as KeyboardEvent, this.panel().nativeElement, this.controls());
  }

  private focusFirst(): void {
    const all = this.controls();
    // O botão Fechar é o primeiro no DOM; prefere o primeiro controle do conteúdo.
    // `data-autofocus` marca o controle principal quando o conteúdo prefere outro.
    const target =
      all.find((el) => el.hasAttribute('data-autofocus')) ??
      all.find((el) => el.dataset['testid'] !== 'bottom-sheet-close') ??
      all[0] ??
      this.panel().nativeElement;
    target.focus({ preventScroll: true });
  }

  private controls(): HTMLElement[] {
    return this.live?.controls() ?? focusableIn(this.panel().nativeElement);
  }
}
