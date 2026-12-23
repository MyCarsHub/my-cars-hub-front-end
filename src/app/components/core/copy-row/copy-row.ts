import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { Icon } from '../icon/icon';

const COPIED_MS = 1600;

/** Copia ou diz que não deu: quem chama nunca finge que copiou. */
export async function copyText(doc: Document, text: string): Promise<boolean> {
  try {
    const clipboard = doc.defaultView?.navigator?.clipboard;
    if (!clipboard?.writeText) return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Um dado para copiar em outro site: o nome, o valor e o botão que copia. `boxed` é a caixa com
 * "Copiar" escrito (nota fiscal da assinatura, no admin); `plain`, a linha solta com o botão redondo
 * (notas do aluguel).
 *
 * Quando a cópia falha emite `failed` e quem usa avisa: só a tela sabe se o valor pode aparecer
 * num aviso (CPF e endereço não podem).
 */
@Component({
  selector: 'app-copy-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: {
    class: 'flex items-center gap-3',
    '[class]': 'box()',
    '[attr.data-testid]': "testId() + '-field-' + key()",
  },
  template: `
    <span class="min-w-0 flex-1">
      <span class="block" [class]="labelClass()">{{ label() }}</span>
      <b
        class="block font-semibold [overflow-wrap:anywhere]"
        [class]="valueClass()"
        [class.tabular-nums]="numeric()"
        >{{ value() }}</b
      >
    </span>
    @if (copy()) {
      <button
        type="button"
        [class]="buttonClass()"
        [attr.aria-label]="'Copiar ' + label()"
        [attr.data-testid]="testId() + '-copy-' + key()"
        (click)="run()"
      >
        @if (look() === 'plain') {
          <app-icon [name]="shown() ? 'check' : 'copy'" [size]="20" />
        } @else if (shown()) {
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
          Copiado
        } @else {
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" />
          </svg>
          Copiar
        }
      </button>
    }
    <span class="sr-only" aria-live="polite">{{ copied() ? 'Copiado.' : '' }}</span>
  `,
})
export class CopyRow {
  /** Nome curto do dado, para os testes. */
  readonly key = input.required<string>();
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  /** O texto que vai para a área de transferência. Nulo = só leitura (o dado falta). */
  readonly copy = input<string | null>(null);
  readonly numeric = input(false);
  readonly missing = input(false);
  readonly look = input<'boxed' | 'plain'>('plain');
  readonly testId = input('copy');
  /** A tela copiou tudo de uma vez: a linha mostra o certo. */
  readonly done = input(false);
  readonly failed = output<void>();

  protected readonly copied = signal(false);
  protected readonly shown = computed(() => this.copied() || this.done());
  private readonly doc = inject(DOCUMENT);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private gone = false;

  protected readonly box = computed(() => {
    if (this.look() === 'plain') return 'min-h-14 py-1';
    return `min-h-[60px] rounded-2xl py-2.5 pl-4 pr-2.5 ${this.missing() ? 'bg-amber-100 dark:bg-amber-500/10' : 'bg-canvas'}`;
  });
  protected readonly labelClass = computed(() =>
    this.look() === 'plain'
      ? 'text-sm text-fg-muted'
      : 'text-[12.5px] font-semibold text-fg-subtle', // gate-ok: fe-loose-font-size moved from the admin's template, its look must not move a pixel
  );
  protected readonly valueClass = computed(() => {
    const ink = this.missing() ? 'text-amber-800 dark:text-amber-200' : 'text-fg';
    return this.look() === 'plain'
      ? `text-base/5.5 ${ink}`
      : `text-[15px] leading-snug ${ink}`; // gate-ok: fe-loose-font-size moved from the admin's template, its look must not move a pixel
  });
  protected readonly buttonClass = computed(() => {
    const ring = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';
    if (this.look() === 'plain') {
      const ink = this.shown() ? 'bg-emerald-700 text-white' : 'bg-surface-strong text-fg';
      return `press grid size-11 shrink-0 place-items-center rounded-full ${ink} ${ring}`;
    }
    return (
      'press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-surface px-3 text-[13.5px] ' + // gate-ok: fe-loose-font-size moved from the admin's template, its look must not move a pixel
      `font-semibold text-fg ${ring}`
    );
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      if (this.timer) clearTimeout(this.timer);
    });
  }

  protected async run(): Promise<void> {
    const text = this.copy();
    if (!text) return;
    const ok = await copyText(this.doc, text);
    if (this.gone) return;
    if (!ok) {
      this.failed.emit();
      return;
    }
    this.copied.set(true);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.copied.set(false), COPIED_MS);
  }
}
