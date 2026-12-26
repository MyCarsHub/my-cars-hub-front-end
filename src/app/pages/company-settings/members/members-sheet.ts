import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

import { PopupMotion } from '../../../components/core/popup-motion/popup-motion';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

let nextSheetId = 0;

/**
 * Bottom sheet below `sm`, centred card above it — the shell of the actions sheet and of
 * the invite flow on the Members page.
 *
 * Same focus contract as `DetailDialog` (the app's reference dialog): Tab/Shift+Tab stay
 * inside the panel, Escape closes, focus returns to whatever opened it, and the body does
 * not scroll behind it. It is local to this page because `DetailDialog` carries a fixed
 * "Fechar" footer and no back button, which the invite steps need.
 */
@Component({
  selector: 'app-members-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PopupMotion],
  /*
   * iOS-like entrance: the panel rises from the bottom on phones and pops in on wider
   * screens; the scrim fades. `backwards`, never `both`: a transform left on the panel would
   * become the containing block of any `position: fixed` inside it (menus would open
   * displaced). Reduced motion keeps only a short fade.
   */
  styles: `
    .ms-scrim { animation: ms-fade 200ms ease-out backwards; }
    .ms-panel { animation: ms-rise 340ms cubic-bezier(0.32, 0.72, 0, 1) backwards; }
    @media (min-width: 640px) {
      .ms-panel { animation: ms-pop 220ms cubic-bezier(0.2, 0.9, 0.3, 1) backwards; }
    }
    @media (prefers-reduced-motion: reduce) {
      .ms-panel { animation: ms-fade 160ms ease-out backwards; }
    }
    @keyframes ms-fade { from { opacity: 0; } }
    @keyframes ms-rise { from { transform: translate3d(0, 100%, 0); } }
    @keyframes ms-pop { from { opacity: 0; transform: scale(0.96); } }
  `,
  template: `
    @if (open()) {
      <div
        appPopupMotion="veil"
        class="ms-scrim fixed inset-0 z-40 backdrop-blur-sm"
        [class]="scrimClass()"
        (click)="closed.emit()"
        aria-hidden="true"
      ></div>
      <div
        appPopupMotion="popup"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        (keydown)="onKeydown($event)"
        class="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 pointer-events-none"
      >
        <div
          #panel
          data-popup-panel
          tabindex="-1"
          class="ms-panel bg-surface rounded-t-2xl sm:rounded-2xl shadow-2xl border border-edge-soft w-full
                 max-h-[calc(100dvh-1.5rem)] flex flex-col pointer-events-auto
                 overflow-hidden focus:outline-none"
          [class]="widthClass()"
        >
          <div class="flex items-start gap-2 p-4 pb-3">
            @if (showBack()) {
              <button
                type="button"
                aria-label="Voltar"
                [disabled]="backDisabled()"
                (click)="back.emit()"
                class="w-11 h-11 -ml-2 shrink-0 inline-flex items-center justify-center rounded-lg
                       text-fg-subtle hover:bg-surface-sunken disabled:opacity-50 focus:outline-none
                       focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                  stroke-linejoin="round" aria-hidden="true">
                  <line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" />
                </svg>
              </button>
            }
            <div class="flex-1 min-w-0" [class.pt-2]="showBack()">
              <h2 [id]="titleId" class="text-lg font-bold text-fg leading-snug">
                {{ title() }}
              </h2>
              @if (subtitle()) {
                <p class="mt-0.5 text-sm text-fg-muted">{{ subtitle() }}</p>
              }
            </div>
            <button
              type="button"
              aria-label="Fechar"
              (click)="closed.emit()"
              class="shrink-0 min-h-[44px] min-w-[44px] -mr-2 -mt-1 inline-flex items-center
                     justify-center rounded-xl text-fg-subtle hover:bg-surface-muted
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400
                     focus-visible:ring-offset-2"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18" /><path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
          <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <ng-content />
          </div>
          <ng-content select="[sheetFooter]" />
        </div>
      </div>
    }
  `,
})
export class MembersSheet {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly open = input.required<boolean>();
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly showBack = input(false);
  /** A send is on its way: going back would leave its answer without a screen. */
  readonly backDisabled = input(false);
  /**
   * Largura da folha a partir de `sm`: `md` (448px, a das folhas de membros), `lg` (520px,
   * o dialogo de agendamento de vistorias) e `xl` (560px, o visualizador de fotos). Abaixo
   * de `sm` a folha e sempre a largura toda. `form` (480px) e o popup de lancamento do
   * motorista (Ganhos, Custos e o Lancar do Dashboard), medida do prototipo do dono.
   */
  readonly size = input<'md' | 'lg' | 'xl' | 'form'>('md');
  /** `strong` escurece mais o fundo — o visualizador de foto, que quer a imagem em foco. */
  readonly scrim = input<'default' | 'strong'>('default');

  /* Whole class strings: Tailwind finds a utility by scanning the source for it. */
  protected readonly widthClass = computed(() => {
    switch (this.size()) {
      case 'xl':
        return 'sm:max-w-[560px]';
      case 'lg':
        return 'sm:max-w-[520px]';
      case 'form':
        return 'sm:max-w-[480px]';
      default:
        return 'sm:max-w-md';
    }
  });
  protected readonly scrimClass = computed(() =>
    this.scrim() === 'strong' ? 'bg-black/70' : 'bg-black/40',
  );

  /** Backdrop, close button and Escape. */
  readonly closed = output<void>();
  readonly back = output<void>();

  protected readonly titleId = `members-sheet-title-${++nextSheetId}`;
  private readonly panelRef = viewChild<ElementRef<HTMLElement>>('panel');

  private previouslyFocused: HTMLElement | null = null;
  private previousBodyOverflow: string | null = null;

  constructor() {
    effect(() => {
      const isOpen = this.open();
      const panel = this.panelRef();
      if (!isOpen) {
        this.teardown();
        return;
      }
      if (panel) this.setup(panel.nativeElement);
    });
    inject(DestroyRef).onDestroy(() => this.teardown());
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closed.emit();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = this.focusables();
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const index = items.indexOf(this.document.activeElement as HTMLElement);
    if (event.shiftKey) {
      if (index <= 0) {
        event.preventDefault();
        items[items.length - 1].focus({ preventScroll: true });
      }
      return;
    }
    if (index === items.length - 1) {
      event.preventDefault();
      items[0].focus({ preventScroll: true });
    }
  }

  private setup(panel: HTMLElement): void {
    if (this.previouslyFocused === null) {
      const active = this.document.activeElement;
      this.previouslyFocused = active instanceof HTMLElement ? active : null;
    }
    if (this.isBrowser && this.previousBodyOverflow === null) {
      this.previousBodyOverflow = this.document.body.style.overflow;
      this.document.body.style.overflow = 'hidden';
    }
    // The panel, not the first button: the screen reader announces the title first.
    panel.focus({ preventScroll: true });
  }

  private teardown(): void {
    if (this.previousBodyOverflow !== null) {
      this.document.body.style.overflow = this.previousBodyOverflow;
      this.previousBodyOverflow = null;
    }
    const target = this.previouslyFocused;
    this.previouslyFocused = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
  }

  private focusables(): HTMLElement[] {
    const panel = this.panelRef()?.nativeElement;
    if (!panel) return [];
    return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  }
}
