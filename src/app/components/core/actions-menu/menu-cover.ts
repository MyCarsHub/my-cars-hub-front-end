import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

import { leaveAsGhost } from '../bottom-sheet/sheet-ghost';
import { SheetStack, StackedSheet } from '../bottom-sheet/sheet-stack.service';
import { focusableIn } from '../overlay/focus-trap';
import { CoverMotion } from './cover-motion';
import { holdPicture } from './hold-picture';

/** A página recua 5% atrás da capa (prancha); atrás de uma folha, `PageRecede` recua 7,2%. */
const PAGE_BEHIND = 0.69;

let nextId = 0;

/**
 * O menu de uma linha no celular, como a capa de um álbum: a foto do registro cresce da linha, a cor
 * dela toma a tela e as ações entram embaixo. Peça do `app-actions-menu` (`cover`), que decide quando
 * ela existe; escura nos dois temas, porque o texto fica sobre a cor da foto.
 *
 * A foto entra em `[coverPicture]`; o resto do conteúdo é o menu.
 */
@Component({
  selector: 'app-menu-cover',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #layer
      popover="manual"
      data-testid="menu-cover"
      class="dark fixed inset-0 z-[120] m-0 block h-full max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-white"
    >
      <div #tint class="absolute inset-0 bg-black" aria-hidden="true">
        <div class="absolute inset-0" [style.background-image]="wash"></div>
      </div>
      <section
        #panel
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        [attr.aria-labelledby]="titleId"
        [attr.aria-describedby]="subtitle() ? titleId + '-text' : null"
        class="absolute inset-0 outline-none"
      >
        <div
          #body
          class="flex h-full flex-col items-center overflow-y-auto overscroll-contain px-5.5 pt-[calc(env(safe-area-inset-top)+1.75rem)] pb-[calc(env(safe-area-inset-bottom)+0.5rem)]"
        >
          <div
            #photo
            class="size-[min(13.5rem,26dvh)] shrink-0 rounded-[1.375rem]"
            aria-hidden="true"
          >
            <div
              class="size-full overflow-hidden rounded-[inherit] shadow-2xl [&>*]:!size-full [&>*]:!rounded-none"
            >
              <ng-content select="[coverPicture]" />
            </div>
          </div>
          <h2
            [id]="titleId"
            data-cover-part
            class="mt-5 max-w-full text-center text-2xl/8 font-semibold tracking-tight text-balance text-white wrap-anywhere"
          >
            {{ title() }}
          </h2>
          @if (subtitle(); as text) {
            <p
              [id]="titleId + '-text'"
              data-cover-part
              class="mt-0.5 text-center text-base text-white/80"
            >
              {{ text }}
            </p>
          }
          <ng-content />
          <button
            type="button"
            data-cover-part
            data-testid="menu-cover-close"
            class="press mt-auto min-h-12 shrink-0 rounded-button px-7 text-lg font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            (click)="closed.emit()"
          >
            Fechar
          </button>
        </div>
      </section>
    </div>
  `,
})
export class MenuCover implements StackedSheet, OnDestroy {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null>(null);
  /** A foto na linha, de onde a daqui cresce. */
  readonly thumb = input<() => HTMLElement | null>(() => null);
  readonly closed = output<void>();

  protected readonly titleId = `menu-cover-title-${++nextId}`;
  /** `--tin` e `--tin2`: a cor da foto, posta por quem usa. */
  protected readonly wash =
    'linear-gradient(to bottom, var(--tin) 0, var(--tin2) 34%, transparent 68%)';

  private readonly layerRef = viewChild.required<ElementRef<HTMLElement>>('layer');
  private readonly panelRef = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly bodyRef = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly tintRef = viewChild.required<ElementRef<HTMLElement>>('tint');
  private readonly photoRef = viewChild.required<ElementRef<HTMLElement>>('photo');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly stack = inject(SheetStack);

  private motion: CoverMotion | null = null;
  private leaveStack: (() => boolean) | null = null;
  private home: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private scrollTop = 0;

  constructor() {
    afterNextRender(() => this.rise());
  }

  get layer(): HTMLElement {
    return this.layerRef().nativeElement;
  }

  get panel(): HTMLElement {
    return this.panelRef().nativeElement;
  }

  controls(): HTMLElement[] {
    return focusableIn(this.panel).filter((el) => el.checkVisibility?.() ?? true);
  }

  requestClose(): void {
    this.closed.emit();
  }

  recede(): void {
    // Quem abre por cima da capa a cobre inteira: não há o que recuar.
  }

  ngOnDestroy(): void {
    const { motion, layer, home } = this;
    if (!motion) return;
    const wasOnTop = this.leaveStack?.() ?? false;
    const clear = (): void => {
      motion.destroy();
      this.stack.progress(this, 0);
      layer.remove();
    };
    const element = this.body;
    if (!wasOnTop || !motion.drawn || !home?.isConnected || !element) {
      clear();
      return;
    }
    // Quem usa a tira da tela na hora: o que volta para a linha é o DOM que ela deixou.
    leaveAsGhost(layer, home, { element, scrollTop: this.scrollTop }, (done) =>
      motion.leave(() => {
        clear();
        done();
      }),
    );
  }

  private rise(): void {
    const { panel } = this;
    this.home = this.host.parentElement;
    this.motion = new CoverMotion({
      panel,
      tint: this.tintRef().nativeElement,
      photo: this.photoRef().nativeElement,
      thumb: () => this.thumb()(),
      parts: () =>
        Array.from(
          panel.querySelectorAll<HTMLElement>('[data-cover-part], [data-round], [role="menuitem"]'),
        ),
      progress: (shown) => this.stack.progress(this, shown * PAGE_BEHIND),
      flung: () => this.requestClose(),
    });
    holdPicture(this.thumb()(), this.photoRef().nativeElement);
    this.leaveStack = this.stack.enter(this);
    const body = this.bodyRef().nativeElement;
    this.body = body;
    body.addEventListener('scroll', () => (this.scrollTop = body.scrollTop), { passive: true });
    this.motion.enter();
    const first = panel.querySelector<HTMLElement>('[role="menuitem"]') ?? panel;
    if (this.document.activeElement !== first) first.focus({ preventScroll: true });
  }
}
