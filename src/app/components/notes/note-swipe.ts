import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

/** Quanto o dedo anda antes de o gesto escolher um eixo (e deixar o outro para a rolagem). */
export const AXIS_LOCK_PX = 10;
/** Deslocamento que revela a ação atrás do cartão. */
export const REVEAL_PX = 80;
/** Fração da largura que, solta à esquerda, arquiva direto (o "deslizar até o fim" do iOS). */
export const FULL_SWIPE = 0.6;
/** Segurar parado este tempo, no toque, levanta o cartão para arrastar. */
export const LONG_PRESS_MS = 380;
/** Mouse: arrastar começa depois deste deslocamento (um clique continua sendo clique). */
const MOUSE_DRAG_PX = 4;
/** Largura do botão "Arquivar" que fica aberto depois de um deslize curto. */
const OPEN_PX = 96;
const SNAP = 'transform 240ms cubic-bezier(0.32, 0.72, 0, 1)';

export type SwipeAxis = 'x' | 'y' | null;
export type SwipeOutcome = 'archive' | 'reveal' | 'resolve' | 'none';
export interface DragPoint {
  readonly x: number;
  readonly y: number;
}

/** Antes de 10px nenhum eixo; depois, o que andou mais. Vertical devolve o gesto à rolagem. */
export function lockAxis(dx: number, dy: number, threshold = AXIS_LOCK_PX): SwipeAxis {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return null;
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
}

/** O que acontece ao soltar: à esquerda revela ou arquiva; à direita pede a conclusão. */
export function swipeOutcome(dx: number, width: number, canResolve: boolean): SwipeOutcome {
  if (dx <= -width * FULL_SWIPE) return 'archive';
  if (dx <= -REVEAL_PX) return 'reveal';
  if (dx >= REVEAL_PX && canResolve) return 'resolve';
  return 'none';
}

type Phase = 'idle' | 'pending' | 'swipe' | 'open' | 'drag';

/**
 * O cartão no mural com os gestos de celular e computador (canvas AnotConcluir):
 * - toque, deslizar à esquerda: revela "Arquivar"; até o fim, arquiva;
 * - toque, deslizar à direita: revela "Concluir" e, ao soltar, abre a folha;
 * - toque, segurar e arrastar: reordena (quem decide o lugar é o mural);
 * - mouse: arrastar direto, com sombra levantada; o lugar de origem fica como vaga.
 *
 * O eixo trava depois de ~10px: vertical é rolagem e o gesto sai. `touch-action: pan-y` deixa a
 * rolagem com o navegador; o `touchmove` só é barrado quando o gesto já é nosso. Um toque que
 * virou gesto não vira clique. Vibração curta onde o aparelho tem. Movimento reduzido: o cartão
 * acompanha o dedo, mas nada desliza sozinho.
 */
@Component({
  selector: 'app-note-swipe',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative block [touch-action:pan-y]',
    '[class.select-none]': 'phase() !== "idle"',
    '[attr.data-note-slot]': 'noteId()',
    '[attr.data-dragging]': 'phase() === "drag" ? "" : null',
    '(pointerdown)': 'onDown($event)',
    '(pointermove)': 'onMove($event)',
    '(pointerup)': 'onUp($event)',
    '(pointercancel)': 'reset()',
    '(lostpointercapture)': 'onLost()',
    '(keydown.escape)': 'reset()',
  },
  styles: `
    .lifted { box-shadow: 0 24px 48px -16px rgb(0 0 0 / 0.55), 0 8px 16px -8px rgb(0 0 0 / 0.35); border-radius: 1rem; }
  `,
  template: `
    <!-- Ações atrás do cartão: só aparecem enquanto ele anda. -->
    @if (offset() !== 0) {
      <div class="absolute inset-x-0 bottom-0 top-6 flex overflow-hidden rounded-2xl rounded-tl-none" aria-hidden="true">
        @if (offset() > 0) {
          <span class="flex flex-1 items-center gap-2 bg-primary-500 pl-5 text-sm font-semibold text-white" data-swipe-resolve>
            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"
                 stroke-linejoin="round"><path d="M5 12l5 5 10-10" /></svg>
            Concluir
          </span>
        } @else {
          <span class="flex-1"></span>
          <button type="button" tabindex="-1" data-swipe-archive
                  class="flex items-center justify-end gap-2 bg-surface pr-5 text-sm font-semibold text-fg"
                  [style.width.px]="archiveWidth()" (click)="archiveNow()">
            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                 stroke-linejoin="round"><path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2 2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" /></svg>
            Arquivar
          </button>
        }
      </div>
    }
    @if (phase() === 'drag') {
      <!-- A vaga de onde o cartão saiu. -->
      <div class="absolute inset-x-0 bottom-0 top-6 rounded-2xl rounded-tl-none bg-surface opacity-60" aria-hidden="true"></div>
    }
    <div class="relative" [class.lifted]="phase() === 'drag'" [class.z-40]="phase() === 'drag'"
         [style.transform]="transform()" [style.transition]="transition()">
      <ng-content />
    </div>
  `,
})
export class NoteSwipe {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly doc = inject(DOCUMENT);

  readonly noteId = input.required<string>();
  /** Deslizar à direita só para nota aberta. */
  readonly canResolve = input(true);
  /** Arrastar só para nota aberta fora das arquivadas. */
  readonly canDrag = input(true);
  /** Deslizar desligado (lista de arquivadas). */
  readonly enabled = input(true);

  readonly swipeResolve = output<void>();
  readonly swipeArchive = output<void>();
  readonly dragStart = output<DragPoint>();
  readonly dragMove = output<DragPoint>();
  readonly dragEnd = output<DragPoint>();
  readonly dragCancel = output<void>();

  readonly phase = signal<Phase>('idle');
  readonly offset = signal(0);
  private readonly drag = signal<DragPoint>({ x: 0, y: 0 });
  private readonly animate = signal(false);

  protected readonly transform = computed(() => {
    if (this.phase() === 'drag') {
      const d = this.drag();
      return `translate3d(${d.x}px, ${d.y}px, 0) scale(1.03)`;
    }
    const x = this.offset();
    return x ? `translate3d(${x}px, 0, 0)` : null;
  });
  protected readonly transition = computed(() => (this.animate() && !this.reduced() ? SNAP : 'none'));
  protected readonly archiveWidth = computed(() => Math.max(OPEN_PX, -this.offset()));

  private startX = 0;
  private startY = 0;
  private pointerId: number | null = null;
  private pointerType = '';
  private pressTimer: ReturnType<typeof setTimeout> | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private crossed = false;
  private swallowClick = false;

  constructor() {
    const el = this.host.nativeElement;
    // Gesto nosso não rola a página: só aqui o `touchmove` precisa ser não-passivo.
    const blockScroll = (e: TouchEvent): void => {
      const p = this.phase();
      if (p === 'swipe' || p === 'drag') e.preventDefault();
    };
    // Captura: o clique que fecha um gesto não chega ao botão do cartão.
    const eatClick = (e: MouseEvent): void => {
      if (!this.swallowClick) return;
      this.swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    };
    afterNextRender(() => {
      el.addEventListener('touchmove', blockScroll, { passive: false });
      el.addEventListener('click', eatClick, true);
    });
    inject(DestroyRef).onDestroy(() => {
      el.removeEventListener('touchmove', blockScroll);
      el.removeEventListener('click', eatClick, true);
      this.clearPress();
      if (this.settleTimer) clearTimeout(this.settleTimer);
    });
  }

  protected onDown(e: PointerEvent): void {
    if (!this.enabled() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // Toque novo: o clique do gesto anterior já veio (ou não virá mais).
    this.swallowClick = false;
    if (this.phase() === 'open') {
      // Toque fora do "Arquivar" aberto só fecha.
      if (!(e.target as Element | null)?.closest?.('[data-swipe-archive]')) {
        this.swallowClick = true;
        this.settle(0);
      }
      return;
    }
    // Menu e vínculo têm o próprio toque.
    if ((e.target as Element | null)?.closest?.('[data-note-menu], [data-note-link], [role="menu"]')) return;
    this.phase.set('pending');
    this.pointerId = e.pointerId;
    this.pointerType = e.pointerType;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.crossed = false;
    if (e.pointerType !== 'mouse' && this.canDrag()) {
      this.pressTimer = setTimeout(() => this.beginDrag(), LONG_PRESS_MS);
    }
  }

  protected onMove(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    const phase = this.phase();
    if (phase === 'pending') {
      if (this.pointerType === 'mouse') {
        if (this.canDrag() && Math.hypot(dx, dy) >= MOUSE_DRAG_PX) this.beginDrag();
        return;
      }
      const axis = lockAxis(dx, dy);
      if (axis === null) return;
      this.clearPress();
      if (axis === 'y') {
        this.phase.set('idle');
        return;
      }
      this.phase.set('swipe');
      this.capture();
    }
    if (this.phase() === 'swipe') {
      const max = this.width();
      const x = dx > 0 && !this.canResolve() ? 0 : Math.max(-max, Math.min(max, dx));
      this.animate.set(false);
      this.offset.set(x);
      const past = swipeOutcome(x, max, this.canResolve()) !== 'none';
      if (past !== this.crossed) {
        this.crossed = past;
        if (past) this.haptic();
      }
    } else if (this.phase() === 'drag') {
      this.drag.set({ x: dx, y: dy });
      this.dragMove.emit({ x: e.clientX, y: e.clientY });
    }
  }

  protected onUp(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    this.clearPress();
    const phase = this.phase();
    this.pointerId = null;
    if (phase === 'swipe') {
      this.swallowClick = true;
      const outcome = swipeOutcome(this.offset(), this.width(), this.canResolve());
      if (outcome === 'archive') {
        this.haptic();
        this.settle(-this.width(), 'idle');
        this.swipeArchive.emit();
      } else if (outcome === 'reveal') {
        this.settle(-OPEN_PX, 'open');
      } else {
        this.settle(0);
        if (outcome === 'resolve') this.swipeResolve.emit();
      }
    } else if (phase === 'drag') {
      this.swallowClick = true;
      this.endDrag();
      this.dragEnd.emit({ x: e.clientX, y: e.clientY });
    } else if (phase === 'pending') {
      this.phase.set('idle');
    }
  }

  protected onLost(): void {
    if (this.phase() === 'drag') {
      this.endDrag();
      this.dragCancel.emit();
    }
  }

  /** Cancelamento do navegador (ele ficou com a rolagem) ou Esc: tudo volta ao lugar. */
  reset(): void {
    this.clearPress();
    const wasDrag = this.phase() === 'drag';
    this.pointerId = null;
    if (wasDrag) {
      this.endDrag();
      this.dragCancel.emit();
      return;
    }
    if (this.phase() !== 'idle' || this.offset() !== 0) this.settle(0);
  }

  protected archiveNow(): void {
    this.settle(-this.width(), 'idle');
    this.swipeArchive.emit();
  }

  private beginDrag(): void {
    this.clearPress();
    this.phase.set('drag');
    this.drag.set({ x: 0, y: 0 });
    this.capture();
    this.haptic();
    this.dragStart.emit({ x: this.startX, y: this.startY });
  }

  private endDrag(): void {
    this.phase.set('idle');
    this.drag.set({ x: 0, y: 0 });
  }

  private settle(x: number, next: Phase = 'idle'): void {
    this.animate.set(true);
    this.offset.set(x);
    this.phase.set(next);
    // O cartão que saiu (arquivar) some com a lista; os outros voltam a zero.
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = next === 'idle' && x !== 0 ? setTimeout(() => this.offset.set(0), 260) : null;
  }

  private capture(): void {
    if (this.pointerId === null) return;
    try {
      this.host.nativeElement.setPointerCapture(this.pointerId);
    } catch {
      // Ponteiro já solto (teste, ou o navegador encerrou o toque): segue sem captura.
    }
  }

  private clearPress(): void {
    if (this.pressTimer) clearTimeout(this.pressTimer);
    this.pressTimer = null;
  }

  private width(): number {
    return this.host.nativeElement.getBoundingClientRect().width || 320;
  }

  private reduced(): boolean {
    return this.doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  private haptic(): void {
    const nav = this.doc.defaultView?.navigator;
    if (nav && typeof nav.vibrate === 'function') nav.vibrate(10);
  }
}
