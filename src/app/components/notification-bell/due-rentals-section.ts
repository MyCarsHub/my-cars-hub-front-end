import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { type Params, RouterLink } from '@angular/router';

import { BrlPipe } from '../../pipes/brl.pipe';
import { ChargesDueService } from '../../services/charges-due.service';
import type { ChargesDue, ChargesDueGroupKey } from '../../types/charges-due.types';
import { dueCountText, lateOnly } from '../../utils/charges-due';
import { AlertBanner } from '../alert-banner/alert-banner';
import { Icon } from '../core/icon/icon';
import { NotificationBellStore } from './notification-bell.store';

/** Each line opens the tab of Aluguéis with the same rentals. */
const LINES: readonly { key: ChargesDueGroupKey; label: string; query: Params }[] = [
  { key: 'overdue', label: 'Com atraso', query: { emAtraso: 'true' } },
  { key: 'dueToday', label: 'Vencem hoje', query: { vencem: 'hoje' } },
  { key: 'upcoming', label: 'Próximos 7 dias', query: { vencem: '7dias' } },
];

/**
 * **Aluguel** in the Vencimentos of the bell (canvas "Avisos de vencimento", board SinoC): three
 * lines with how many rentals and how much, whatever the size of the fleet. Only for who sees
 * charges. The red number of the bell never counts these.
 */
@Component({
  selector: 'app-due-rentals-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, BrlPipe, Icon, RouterLink],
  template: `
    <section aria-labelledby="due-rentals-title" [attr.aria-busy]="due() === null && !failed()">
      <h3 #title id="due-rentals-title" tabindex="-1" class="px-4 pb-1 pt-3 text-lg font-bold text-fg focus:outline-none">Aluguel</h3>
      @if (failed()) {
        <div class="flex flex-col gap-2 px-4 pt-3" data-due-rentals-error>
          <app-alert-banner variant="error" message="Não foi possível carregar os aluguéis." />
          <button
            type="button"
            class="flex min-h-11 items-center justify-center self-start rounded-xl bg-primary-500 px-4 text-base font-semibold text-white transition-transform hover:bg-primary-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 active:scale-[0.98] motion-reduce:transition-none"
            (click)="title.focus(); load()"
          >
            Tentar de novo
          </button>
        </div>
      } @else if (due() === null) {
        <div class="flex flex-col gap-2 px-4 pt-2" aria-hidden="true" data-due-rentals-loading>
          @for (n of [1, 2, 3]; track n) {
            <div class="h-14 rounded-2xl bg-placeholder-fill motion-safe:animate-pulse"></div>
          }
        </div>
      } @else if (lines().length === 0) {
        <p class="px-4 py-2 text-base text-fg-muted">
          Nenhum aluguel com atraso nem vencendo nos próximos 7 dias.
        </p>
      } @else {
        <ul class="list-none px-2">
          @for (line of lines(); track line.key) {
            <li>
              <a
                routerLink="/alugueis"
                [queryParams]="line.query"
                (click)="bell.close()"
                [attr.data-due-line]="line.key"
                class="flex min-h-14 items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 motion-reduce:transition-none"
              >
                <span class="min-w-0 flex-1">
                  <span class="block text-base font-semibold text-fg" data-due-words>{{ line.label }}</span>
                  <span class="block text-sm text-fg-muted" data-due-words>{{ line.count }}</span>
                </span>
                <span class="shrink-0 text-base font-semibold text-fg tabular-nums" data-due-words>{{
                  line.cents | brl
                }}</span>
                <app-icon name="chevron-right" [size]="16" class="mx-0.5 text-fg-muted" />
              </a>
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class DueRentalsSection {
  private readonly charges = inject(ChargesDueService);
  private readonly life = inject(DestroyRef);
  protected readonly bell = inject(NotificationBellStore);

  protected readonly due = signal<ChargesDue | null>(null);
  protected readonly failed = signal(false);

  /** The three, even when one is zero; none when all are. */
  protected readonly lines = computed(() => {
    const due = this.due();
    if (!due || LINES.every(({ key }) => due[key].count === 0)) return [];
    const late = lateOnly(due);
    return LINES.map(({ key, label, query }) => {
      const group = key === 'overdue' ? late.group : due[key];
      const count = dueCountText(group, key === 'overdue' ? late.notGenerated : 0);
      return { key, label, query, count, cents: group.amountCents };
    });
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.failed.set(false);
    this.charges
      .read()
      .pipe(takeUntilDestroyed(this.life))
      .subscribe({ next: (due) => this.due.set(due), error: () => this.failed.set(true) });
  }
}
