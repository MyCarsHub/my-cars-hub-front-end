import { DOCUMENT, NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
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

import { UiNext } from '../../../services/ui-next.service';
import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import { Button } from '../button/button';
import { DIALOG_ANIMATIONS } from '../overlay/dialog-animations';
import { focusableIn, trapTab } from '../overlay/focus-trap';
import { ScrollLock } from '../overlay/scroll-lock.service';

/**
 * Diálogo de **leitura**: mostra conteúdo longo que o card de origem corta.
 * Diferente do `ConfirmDialog` (decisão) e dos diálogos de formulário (edição),
 * aqui não há ação destrutiva — só um botão de fechar.
 *
 * Mantém Tab/Shift+Tab presos ao painel, devolve o foco ao elemento que abriu, fecha
 * no `Escape` e trava a rolagem do `body` enquanto está aberto (`core/overlay`).
 *
 * Mobile-first: folha colada na base (`items-end`) que vira caixa centrada a
 * partir de `sm`; o corpo rola sozinho e o painel nunca passa de 90vh.
 *
 * @example
 * ```html
 * <app-detail-dialog [open]="detail() !== null" [title]="detail()?.title ?? ''"
 *   (closed)="closeDetail()">
 *   <p class="whitespace-pre-wrap">{{ detail()?.description }}</p>
 * </app-detail-dialog>
 * ```
 */
@Component({
  selector: 'app-detail-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './detail-dialog.html',
  imports: [BottomSheet, Button, NgTemplateOutlet],
  animations: DIALOG_ANIMATIONS,
})
export class DetailDialog {
  private static instanceCounter = 0;

  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly scrollLock = inject(ScrollLock);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  /** No visual novo o foco, o Esc, a trava e o movimento são da folha: nada abaixo roda. */
  protected readonly next = inject(UiNext).on;

  /** Controla a visibilidade. */
  readonly open = input.required<boolean>();

  /** Título do diálogo — também é o nome acessível (`aria-labelledby`). */
  readonly title = input<string>('');

  /** Linha de apoio abaixo do título (opcional). */
  readonly subtitle = input<string>('');

  /** Rótulo do botão que fecha. */
  readonly closeLabel = input<string>('Fechar');

  /**
   * `false` tira o botão de fechar do rodapé — para quem projeta as próprias ações em
   * `[dialogActions]`. O X do topo, o backdrop e o `Escape` continuam fechando.
   */
  readonly showCloseAction = input<boolean>(true);

  /** `compact` = caixa de 480px a partir de `sm` (o popup de pagamento). Padrão: 512px. */
  readonly size = input<'default' | 'compact'>('default');

  protected readonly panelWidth = computed(() =>
    this.size() === 'compact' ? 'max-w-[480px]' : 'max-w-lg',
  );

  /** Emitido no backdrop, no botão de fechar e no `Escape`. */
  readonly closed = output<void>();

  private readonly panelRef = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly titleId = `detail-dialog-title-${++DetailDialog.instanceCounter}`;
  protected readonly bodyId = `${this.titleId}-body`;

  /** Elemento que tinha o foco antes de abrir; recebe o foco de volta ao fechar. */
  private previouslyFocused: HTMLElement | null = null;
  private unlockScroll: (() => void) | null = null;

  constructor() {
    effect(() => {
      const isOpen = this.open();
      const panel = this.panelRef();
      if (!isOpen) {
        this.teardown();
        return;
      }
      if (!panel) return;
      this.setup(panel.nativeElement);
    });

    // Fechar a rota/aba com o diálogo aberto não pode deixar o body travado.
    this.destroyRef.onDestroy(() => this.teardown());
  }

  protected onClose(): void {
    this.closed.emit();
  }

  /**
   * Escape fecha; Tab circula dentro do painel. O handler vive no container do
   * diálogo (e não em `document`) porque o foco já está preso ali dentro.
   */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.onClose();
      return;
    }
    const panel = this.panelRef()?.nativeElement;
    if (event.key === 'Tab' && panel) {
      trapTab(event, panel, focusableIn(panel), { preventScroll: true });
    }
  }

  private setup(panel: HTMLElement): void {
    if (this.previouslyFocused === null) {
      const active = this.document.activeElement;
      this.previouslyFocused = active instanceof HTMLElement ? active : null;
    }
    if (this.isBrowser) this.unlockScroll ??= this.scrollLock.hold();
    // Foco no container (não no botão de fechar) para o leitor de tela anunciar
    // título + corpo antes de qualquer controle.
    panel.focus({ preventScroll: true });
  }

  private teardown(): void {
    this.unlockScroll?.();
    this.unlockScroll = null;
    const target = this.previouslyFocused;
    this.previouslyFocused = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
  }
}
