import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import type { CardState } from './fines-finder-stats.state';
import type { HistoryRow } from './fines-finder-stats.view';

const RETRY =
  'press inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-canvas text-fg text-sm ' +
  'font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

/**
 * FEAT-0676 — "Últimas buscas" do Buscador (canvas `MultRedIntegracaoMultas`): no celular cada
 * busca é uma linha de duas alturas; a partir de 592 px do cartão, colunas Data, Veículo, Tipo,
 * Resultado e Custo. Sem linha entre as buscas: só espaço.
 */
@Component({
  selector: 'app-fines-finder-runs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, StatusChip],
  host: { class: 'block min-w-0' },
  template: `
    <section
      class="@container rounded-[22px] bg-surface p-4 sm:p-5 flex flex-col gap-3"
      aria-labelledby="finder-runs-h"
      data-testid="finder-runs"
      [attr.aria-busy]="state().kind === 'loading'"
    >
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="finder-runs-h" class="text-base font-semibold text-fg">Últimas buscas</h2>
        <small class="hidden @min-[592px]:inline text-xs text-fg-subtle">
          uma linha por consulta; a busca automática vem agrupada
        </small>
      </div>

      @switch (state().kind) {
        @case ('loading') {
          <div class="flex flex-col gap-3" data-testid="finder-runs-loading">
            <span class="sr-only" role="status">Carregando as últimas buscas…</span>
            @for (i of skeleton; track i) {
              <span class="h-12 rounded-xl bg-fg/5 animate-pulse motion-reduce:animate-none"></span>
            }
          </div>
        }
        @case ('error') {
          <div class="flex flex-col items-start gap-3" data-testid="finder-runs-error">
            <app-alert-banner
              variant="error"
              message="Não foi possível carregar as últimas buscas."
            />
            <button
              type="button"
              [class]="retryClass"
              data-testid="finder-runs-retry"
              (click)="retry.emit()"
            >
              Tentar de novo
            </button>
          </div>
        }
        @case ('empty') {
          <p class="m-0 text-sm text-fg-muted" data-testid="finder-runs-empty">
            Nenhuma busca ainda.
          </p>
        }
        @case ('content') {
          <ul class="m-0 p-0 list-none flex flex-col gap-4 @min-[592px]:gap-3" role="list">
            <li
              aria-hidden="true"
              class="hidden @min-[592px]:grid grid-cols-[4rem_minmax(0,2fr)_6rem_minmax(0,1.5fr)_7rem] gap-3 text-xs text-fg-subtle"
            >
              <span>Data</span><span>Veículo</span><span>Tipo</span><span>Resultado</span>
              <span class="text-right">Custo</span>
            </li>
            @for (r of rows(); track r.key) {
              <li
                data-testid="finder-run"
                class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 items-center
                       @min-[592px]:grid-cols-[4rem_minmax(0,2fr)_6rem_minmax(0,1.5fr)_7rem]"
              >
                <span
                  class="hidden @min-[592px]:block text-sm font-semibold text-fg tabular-nums"
                  >{{ r.date }}</span
                >
                <span class="min-w-0 flex flex-col">
                  <b class="text-sm font-semibold text-fg truncate">{{ r.title }}</b>
                  @if (r.subtitle) {
                    <small class="text-xs text-fg-muted truncate">{{ r.subtitle }}</small>
                  }
                </span>
                <span class="hidden @min-[592px]:block text-sm text-fg-muted">{{ r.type }}</span>
                <span class="justify-self-end @min-[592px]:justify-self-start">
                  <app-status-chip
                    size="sm"
                    [tone]="r.result.tone"
                    data-testid="finder-run-result"
                    >{{ r.result.label }}</app-status-chip
                  >
                </span>
                <span class="@min-[592px]:hidden text-xs text-fg-muted tabular-nums"
                  >{{ r.date }} · {{ r.type }}</span
                >
                <span
                  class="justify-self-end text-sm font-semibold tabular-nums"
                  [class]="r.billed ? 'text-fg' : 'text-fg-subtle'"
                  data-testid="finder-run-cost"
                  >{{ r.cost }}</span
                >
              </li>
            }
          </ul>
          @if (moreFailed()) {
            <app-alert-banner variant="error" message="Não foi possível carregar mais buscas." />
          }
          @if (hasMore()) {
            <button
              type="button"
              class="self-center"
              [class]="retryClass"
              data-testid="finder-runs-more"
              [disabled]="loadingMore()"
              [attr.aria-busy]="loadingMore()"
              (click)="more.emit()"
            >
              {{ loadingMore() ? 'Carregando…' : 'Ver mais' }}
            </button>
          }
        }
      }
    </section>
  `,
})
export class FinesFinderRuns {
  readonly state = input.required<CardState<HistoryRow[]>>();
  readonly retry = output<void>();
  /** Há buscas além das mostradas: "Ver mais" pede a próxima página. */
  readonly hasMore = input(false);
  readonly loadingMore = input(false);
  readonly moreFailed = input(false);
  readonly more = output<void>();

  protected readonly skeleton = [0, 1, 2];
  protected readonly retryClass = RETRY;

  protected readonly rows = computed<readonly HistoryRow[]>(() => {
    const s = this.state();
    return s.kind === 'content' ? s.value : [];
  });
}
