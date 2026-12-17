import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

interface Counter {
  readonly key: 'open' | 'done' | 'complaints';
  readonly label: string;
  /** Só no computador, ao lado do número. */
  readonly caption: string;
  readonly value: string;
  /** Fundo e cor do ícone (o ícone é o único pedaço pintado do cartão). */
  readonly icon: string;
  readonly path: string;
}

const ICON = {
  list: 'M3.5 5.5l1.5 1.5 2.5-2.5M3.5 11.5l1.5 1.5 2.5-2.5M3.5 17.5l1.5 1.5 2.5-2.5M11 6h9M11 12h9M11 18h9',
  check: 'M5 12l5 5 10-10',
  chat: 'M8 9h8M8 13h6M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12z',
};

/**
 * Os três números do mural (canvas AnotCel/AnotDesk): cartões da superfície neutra, cada um com
 * o ícone pintado. Pendentes e feitas são do mês do calendário; reclamações abertas, de todas
 * as datas. Um número que ainda não chegou mostra traço, nunca 0.
 */
@Component({
  selector: 'app-notes-counters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid grid-cols-3 gap-2 lg:gap-3.5' },
  template: `
    @for (c of counters(); track c.key) {
      <div class="min-w-0 rounded-2xl bg-surface p-3 flex flex-col gap-2 lg:rounded-[1.125rem] lg:p-[1.125rem] lg:gap-3" [attr.data-tile]="c.key">
        <div class="flex items-center gap-2.5">
          <span class="size-7 shrink-0 rounded-lg grid place-items-center lg:size-9 lg:rounded-xl" [class]="c.icon" aria-hidden="true">
            <svg class="size-4 lg:size-[1.125rem]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
                 stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="c.path" /></svg>
          </span>
          <span class="hidden lg:block text-sm font-medium text-fg-soft">{{ c.label }}</span>
        </div>
        <div class="flex items-end justify-between gap-2">
          <b class="font-display text-[1.625rem] lg:text-4xl font-bold leading-none tracking-[-0.03em] tabular-nums text-fg">{{ c.value }}</b>
          <span class="hidden lg:block text-xs text-fg-subtle">{{ c.caption }}</span>
        </div>
        <span class="lg:hidden text-xs leading-tight text-fg-muted [text-wrap:balance]">{{ c.label }}</span>
      </div>
    }
  `,
})
export class NotesCounters {
  readonly open = input<number | null>(null);
  readonly done = input<number | null>(null);
  readonly complaints = input<number | null>(null);

  protected readonly counters = computed<Counter[]>(() => [
    { key: 'open', label: 'Pendentes', caption: 'no mês', value: show(this.open()), icon: 'bg-note-task text-note-ink', path: ICON.list },
    { key: 'done', label: 'Feitas', caption: 'no mês', value: show(this.done()), icon: 'bg-note-ink text-note-task', path: ICON.check },
    { key: 'complaints', label: 'Reclamações abertas', caption: 'todas as datas', value: show(this.complaints()), icon: 'bg-note-complaint text-note-ink', path: ICON.chat },
  ]);
}

function show(n: number | null): string {
  return n === null ? '—' : String(n);
}
