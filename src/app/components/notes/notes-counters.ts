import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { DONE_PAINT, INK, NOTE_PAINT, PENDING_PAINT } from './note-paint';

interface Counter {
  readonly key: 'open' | 'done' | 'complaints';
  readonly label: string;
  readonly value: string;
  readonly paint: string;
}

/**
 * Os três números do mural, em cartões pintados: pendentes e feitas do mês do calendário e as
 * reclamações abertas (de todas as datas). Um número que ainda não chegou mostra traço, nunca 0.
 */
@Component({
  selector: 'app-notes-counters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid grid-cols-3 gap-2 sm:gap-3' },
  template: `
    @for (c of counters(); track c.key) {
      <div class="min-w-0 rounded-[1.125rem] px-3 pt-2.5 pb-3 flex flex-col justify-between gap-3 min-h-[5.5rem]" [class]="c.paint" [attr.data-tile]="c.key">
        <p class="text-[11px] sm:text-xs font-semibold leading-tight opacity-75 [text-wrap:balance]">{{ c.label }}</p>
        <p class="text-[1.75rem] leading-none font-bold tracking-[-0.03em] tabular-nums">{{ c.value }}</p>
      </div>
    }
  `,
})
export class NotesCounters {
  readonly open = input<number | null>(null);
  readonly done = input<number | null>(null);
  readonly complaints = input<number | null>(null);

  protected readonly counters = computed<Counter[]>(() => [
    { key: 'open', label: 'Pendentes no mês', value: show(this.open()), paint: `${PENDING_PAINT} ${INK}` },
    { key: 'done', label: 'Feitas no mês', value: show(this.done()), paint: `${DONE_PAINT} ${INK}` },
    { key: 'complaints', label: 'Reclamações abertas', value: show(this.complaints()), paint: `${NOTE_PAINT.COMPLAINT} ${INK}` },
  ]);
}

function show(n: number | null): string {
  return n === null ? '—' : String(n);
}
