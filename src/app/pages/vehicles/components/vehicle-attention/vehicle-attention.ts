import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ListGroup, ListRow } from '../../../../components/core/list-group/list-group';
import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import { VehiclePendencia } from '../../../../types/vehicle-pendencia.types';
import {
  brl,
  dayMonth,
  pendenciaChip,
  pendenciaKm,
  pendenciaRoute,
  pendenciaTitle,
} from '../../vehicle-page.model';

/** "Precisa de atenção" mostra no máximo isto; o resto fica em "Ver tudo". */
export const ATTENTION_MAX_ROWS = 3;

interface AttentionRow {
  readonly id: string;
  readonly title: string;
  readonly chip: ReturnType<typeof pendenciaChip>;
  readonly value: string | null;
  readonly route: string[];
}

function rowValue(p: VehiclePendencia): string | null {
  if (p.amountCents !== null) return brl(p.amountCents);
  if (p.dueDate !== null) return dayMonth(p.dueDate);
  return p.dueHodometer !== null ? pendenciaKm(p.dueHodometer) : null;
}

/**
 * "Precisa de atenção" (VdCel e VdDesk, 19/12), simples: uma linha curta por item com nome,
 * chip e valor. Lê as pendências que a página já carrega, na ordem do backend, e só as que
 * pedem atenção agora (atrasadas e perto de vencer). A falha aparece AQUI: sem ela, a seção
 * diria "Em dia" sem ter lido nada.
 */
@Component({
  selector: 'app-vehicle-attention',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, ListGroup, ListRow, RouterLink, StatusChip],
  host: { class: 'block min-w-0' },
  template: `
    <app-list-group heading="Precisa de atenção" headingId="vehicle-attention" flushTop>
      @if (more() > 0) {
        <a
          groupNote
          data-attention-all
          class="press inline-flex min-h-11 items-end px-1.5 pb-2 text-sm font-semibold text-primary-700 dark:text-primary-300"
          [routerLink]="['/veiculos', vehicleId(), 'pendencias']"
          >Ver tudo · {{ total() }}</a
        >
      }
      @if (error()) {
        <div class="p-3" data-pendencias-failed>
          <app-alert-banner variant="error">
            Não foi possível ler as pendências deste carro.
            <button
              type="button"
              (click)="retry.emit()"
              class="ml-2 min-h-11 cursor-pointer font-semibold underline"
            >
              Tentar novamente
            </button>
          </app-alert-banner>
        </div>
      } @else if (!loaded()) {
        <div
          class="h-36 bg-surface-sunken dark:bg-placeholder-fill animate-pulse motion-reduce:animate-none"
          role="status"
          aria-label="Carregando o que precisa de atenção"
        ></div>
      } @else {
        @for (row of rows(); track row.id) {
          <a appListRow data-attention-row [routerLink]="row.route">
            <span class="t"
              ><b class="truncate">{{ row.title }}</b></span
            >
            <app-status-chip size="sm" [tone]="row.chip.tone">{{ row.chip.label }}</app-status-chip>
            @if (row.value) {
              <span class="v tabular-nums">{{ row.value }}</span>
            }
          </a>
        } @empty {
          <div appListRow data-attention-empty>
            <span class="t"><b>Nada a resolver</b></span>
            <app-status-chip size="sm" tone="green">Em dia</app-status-chip>
          </div>
        }
      }
    </app-list-group>
  `,
})
export class VehicleAttention {
  readonly vehicleId = input.required<string>();
  readonly items = input<readonly VehiclePendencia[]>([]);
  readonly loaded = input(false);
  readonly error = input(false);
  readonly retry = output<void>();

  private readonly urgent = computed(() =>
    this.items().filter((p) => p.urgency === 'OVERDUE' || p.urgency === 'DUE_SOON'),
  );

  protected readonly total = computed(() => this.urgent().length);
  protected readonly more = computed(() => Math.max(0, this.total() - ATTENTION_MAX_ROWS));

  protected readonly rows = computed<readonly AttentionRow[]>(() =>
    this.urgent()
      .slice(0, ATTENTION_MAX_ROWS)
      .map((p) => ({
        id: p.id,
        title: pendenciaTitle(p),
        chip: pendenciaChip(p),
        value: rowValue(p),
        route: pendenciaRoute(p),
      })),
  );
}
