import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import type { FineLookupFrequency } from '../../../types/fine-lookup-settings.types';
import {
  DAYS_OF_MONTH,
  WEEKDAY_OPTIONS,
  biweeklyLabel,
  scheduleHint,
  weeklyLabel,
} from './fine-lookup-schedule';

/**
 * O "quando" embaixo da opção marcada na folha de frequência (canvas "Frequência e Buscar
 * agora (14/12)", pranchas 30, 31 e 36): mensal escolhe o dia (1 a 28) num `<select>`
 * nativo; quinzenal e semanal escolhem o dia da semana nos chips de filtro. A dica embaixo
 * mostra a próxima busca do servidor, ou quando a mudança passa a valer.
 */
@Component({
  selector: 'app-fine-lookup-schedule-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FilterChipGroup],
  host: { class: 'block' },
  template: `
    <div class="flex flex-col gap-2 pt-1 pb-2 pl-8" [attr.data-schedule-picker]="frequency()">
      @if (frequency() === 'MONTHLY') {
        <label for="fine-lookup-day" class="flex items-center gap-3 text-base text-fg-body">
          Todo dia
          <select
            id="fine-lookup-day"
            data-schedule-day
            class="min-h-[44px] w-24 px-3 text-base border border-edge-field rounded-xl bg-surface
                   text-fg focus:outline-none focus:ring-2 focus:ring-primary-400 disabled:opacity-60"
            [disabled]="disabled()"
            [attr.aria-describedby]="hint() ? hintId : null"
            (change)="onDay($event)"
          >
            @for (d of days; track d) {
              <option [value]="d" [selected]="d === day()">{{ d }}</option>
            }
          </select>
        </label>
      } @else {
        <p
          id="fine-lookup-weekday-label"
          class="text-sm font-medium text-fg-soft"
          data-schedule-label
        >
          {{ weekdayLabel() }}
        </p>
        <fieldset
          class="m-0 p-0 border-0 min-w-0 [&_button:disabled]:opacity-60"
          data-schedule-weekday-set
          [disabled]="disabled()"
        >
          <app-filter-chip-group
            data-schedule-weekday
            ariaLabelledby="fine-lookup-weekday-label"
            [options]="weekdays"
            [value]="weekday()"
            (selectionChange)="onWeekday($event)"
          />
        </fieldset>
      }
      @if (hint(); as text) {
        <p [id]="hintId" class="text-sm text-fg-subtle" data-schedule-hint>{{ text }}</p>
      }
      @if (error(); as err) {
        <p class="text-sm text-red-700 dark:text-red-300" role="alert" data-schedule-error>
          {{ err }}
        </p>
      }
    </div>
  `,
})
export class FineLookupSchedulePicker {
  readonly frequency = input.required<FineLookupFrequency>();
  readonly day = input.required<number>();
  readonly weekday = input.required<number>();
  /** A próxima busca do servidor, com a escolha gravada. */
  readonly nextRunDate = input<string | null>(null);
  /** A escolha na tela difere da gravada: a dica diz quando passa a valer. */
  readonly changed = input(false);
  readonly disabled = input(false);
  readonly error = input<string | null>(null);

  readonly dayChange = output<number>();
  readonly weekdayChange = output<number>();

  protected readonly days = DAYS_OF_MONTH;
  protected readonly weekdays = WEEKDAY_OPTIONS;
  protected readonly hintId = 'fine-lookup-schedule-hint';

  protected readonly weekdayLabel = computed(() =>
    this.frequency() === 'BIWEEKLY' ? biweeklyLabel(this.weekday()) : weeklyLabel(this.weekday()),
  );

  protected readonly hint = computed(() =>
    scheduleHint(this.frequency(), this.nextRunDate(), this.changed()),
  );

  protected onDay(event: Event): void {
    const value = Number((event.target as HTMLSelectElement).value);
    if (Number.isInteger(value)) this.dayChange.emit(value);
  }

  protected onWeekday(value: number): void {
    if (!this.disabled()) this.weekdayChange.emit(value);
  }
}
