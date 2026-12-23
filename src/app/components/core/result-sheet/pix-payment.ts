import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { SheetAmount } from '../sheet-amount/sheet-amount';
import { clockText } from './countdown';

/** Abaixo disto o prazo aparece em destaque. */
const URGENT_S = 60;

/** O valor, o prazo, o QR e o copia e cola de UM Pix. Quem busca, conta o tempo e confere é quem usa. */
@Component({
  selector: 'app-pix-payment',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SheetAmount],
  host: { class: 'flex flex-col gap-5' },
  template: `
    <div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <app-sheet-amount [cents]="amountCents()" />
      @if (secondsLeft() !== null) {
        <span
          role="timer"
          aria-live="off"
          class="pb-1 text-base tabular-nums"
          [class]="urgent() ? 'text-amber-800 dark:text-amber-200' : 'text-fg-muted'"
          data-pix-clock
          >{{ expired() ? 'Expirado' : 'Expira em ' + clock() }}</span
        >
      }
    </div>
    @if (qrSrc()) {
      <!-- Papel branco nos dois temas: a câmera do banco precisa do contraste. -->
      <div class="theme-paper mx-auto rounded-card bg-surface p-4" [class.opacity-30]="expired()">
        <img [src]="qrSrc()" alt="QR code do Pix" width="200" height="200" class="block size-50" data-pix-qr />
      </div>
    }
    @if (!expired()) {
    <div role="group" [attr.aria-label]="label" class="flex flex-col gap-1.5">
      <span class="text-sm text-fg-muted" aria-hidden="true">{{ label }}</span>
      <p #codeText class="m-0 line-clamp-2 break-all font-mono text-sm leading-relaxed text-fg-body" data-pix-code>{{ code() }}</p>
      <p role="status" class="text-sm text-fg-body empty:hidden">{{ hint() }}</p>
    </div>
    }
  `,
})
export class PixPayment {
  readonly amountCents = input.required<number>();
  readonly code = input.required<string>();
  readonly qrSrc = input('');
  readonly secondsLeft = input<number | null>(null);

  protected readonly label = 'Pix copia e cola';
  protected readonly hint = signal('');
  protected readonly clock = computed(() => clockText(this.secondsLeft() ?? 0));
  readonly expired = computed(() => (this.secondsLeft() ?? 1) <= 0);
  protected readonly urgent = computed(() => (this.secondsLeft() ?? Infinity) <= URGENT_S);

  private readonly codeEl = viewChild<ElementRef<HTMLElement>>('codeText');
  private readonly document = inject(DOCUMENT);

  /** Copia. Sem área de transferência, deixa o código selecionado e diz isso: nunca finge. */
  async copy(): Promise<boolean> {
    this.hint.set('');
    try {
      const clipboard = this.document.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error('sem clipboard');
      await clipboard.writeText(this.code());
      return true;
    } catch {
      const text = this.codeEl()?.nativeElement;
      if (text) this.document.defaultView?.getSelection()?.selectAllChildren(text);
      this.hint.set('Toque e segure o código para copiar.');
      return false;
    }
  }
}
