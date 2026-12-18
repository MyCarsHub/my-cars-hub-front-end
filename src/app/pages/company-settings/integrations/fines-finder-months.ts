import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import type { CardState } from './fines-finder-stats.state';
import type { MonthRow } from './fines-finder-stats.view';

const RETRY =
  'press inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-canvas text-fg text-sm ' +
  'font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

/**
 * FEAT-0676 — "Por mês" do Buscador (canvas `MultRedIntegracaoMultas`): consultas, gasto e
 * multas de cada mês do período, do mais antigo ao atual. O gasto vem somado do servidor; a
 * barra só compara a quantidade de consultas.
 */
@Component({
  selector: 'app-fines-finder-months',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner],
  host: { class: 'block min-w-0' },
  template: `
    <section
      class="rounded-[22px] bg-surface p-4 sm:p-5 flex flex-col gap-3"
      aria-labelledby="finder-months-h"
      data-testid="finder-months"
      [attr.aria-busy]="state().kind === 'loading'"
    >
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="finder-months-h" class="text-base font-semibold text-fg">Por mês</h2>
        <small class="text-xs text-fg-subtle">{{ note() }}</small>
      </div>

      @switch (state().kind) {
        @case ('loading') {
          <div class="flex flex-col gap-3" data-testid="finder-months-loading">
            @for (i of skeleton; track i) {
              <span class="h-6 rounded-lg bg-fg/5 animate-pulse motion-reduce:animate-none"></span>
            }
          </div>
        }
        @case ('error') {
          <div class="flex flex-col items-start gap-3" data-testid="finder-months-error">
            <app-alert-banner
              variant="error"
              message="Não foi possível carregar os números do período."
            />
            <button
              type="button"
              [class]="retryClass"
              data-testid="finder-months-retry"
              (click)="retry.emit()"
            >
              Tentar de novo
            </button>
          </div>
        }
        @case ('empty') {
          <p class="m-0 text-sm text-fg-muted" data-testid="finder-months-empty">
            Nenhuma consulta neste período.
          </p>
        }
        @case ('content') {
          <div class="overflow-x-auto -mx-1 px-1">
            <table class="w-full min-w-[19rem] text-sm">
              <caption class="sr-only">
                Consultas, gasto e multas por mês
              </caption>
              <thead>
                <tr class="text-xs text-fg-subtle">
                  <th scope="col" class="pb-1 pr-3 text-left font-normal">Mês</th>
                  <td class="w-full" aria-hidden="true"></td>
                  <th scope="col" class="pb-1 pl-3 text-right font-normal whitespace-nowrap">
                    Consultas
                  </th>
                  <th scope="col" class="pb-1 pl-3 text-right font-normal whitespace-nowrap">
                    Gasto
                  </th>
                  <th scope="col" class="pb-1 pl-3 text-right font-normal whitespace-nowrap">
                    Multas
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (m of rows(); track m.key) {
                  <tr data-testid="finder-month">
                    <th scope="row" class="py-1.5 pr-3 text-left font-semibold text-fg">
                      {{ m.label }}
                    </th>
                    <td class="py-1.5" aria-hidden="true">
                      <span class="block h-1.5 rounded-full bg-fg/10 overflow-hidden">
                        <span
                          class="block h-full rounded-full bg-primary-500"
                          [style.width.%]="m.bar"
                        ></span>
                      </span>
                    </td>
                    <td class="py-1.5 pl-3 text-right tabular-nums text-fg whitespace-nowrap">
                      {{ m.lookups }}
                    </td>
                    <td
                      class="py-1.5 pl-3 text-right tabular-nums text-fg whitespace-nowrap"
                      data-testid="finder-month-spent"
                    >
                      {{ m.spent }}
                    </td>
                    <td class="py-1.5 pl-3 text-right tabular-nums text-fg whitespace-nowrap">
                      {{ m.fines }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }
    </section>
  `,
})
export class FinesFinderMonths {
  readonly state = input.required<CardState<MonthRow[]>>();
  readonly note = input('');
  readonly retry = output<void>();

  protected readonly skeleton = [0, 1, 2];
  protected readonly retryClass = RETRY;

  protected readonly rows = computed<readonly MonthRow[]>(() => {
    const s = this.state();
    return s.kind === 'content' ? s.value : [];
  });
}
