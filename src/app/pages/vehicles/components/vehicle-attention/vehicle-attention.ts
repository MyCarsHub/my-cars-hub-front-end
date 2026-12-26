import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ListChevron, ListGroup, ListRow } from '../../../../components/core/list-group/list-group';
import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { Icon } from '../../../../components/core/icon/icon';
import type { IconName } from '../../../../components/core/icon/icon-set';
import { LEGACY_ICONS } from '../../../../components/core/icon/legacy-icons';
import { StatusChip, StatusChipTone } from '../../../../components/core/status-chip/status-chip';
import { recordRights } from '../../../../services/record-rights';
import { UiNext } from '../../../../services/ui-next.service';
import type { Vehicle } from '../../../../types/vehicle.types';
import { VehiclePendencia } from '../../../../types/vehicle-pendencia.types';
import {
  brl,
  dayMonth,
  pendenciaChip,
  pendenciaIcon,
  pendenciaKm,
  pendenciaRoute,
  pendenciaTitle,
} from '../../vehicle-page.model';
import { nextTone, withCommas } from '../vehicle-sections/vehicle-sections-next';

/** "Precisa de atenção" mostra no máximo isto; o resto fica em "Ver tudo". */
export const ATTENTION_MAX_ROWS = 3;

interface AttentionRow {
  readonly id: string;
  readonly title: string;
  readonly chip: ReturnType<typeof pendenciaChip>;
  readonly value: string | null;
  readonly route: string[];
  /** Visual novo: o ícone, a cor do chip, o motivo por extenso e só o dinheiro à direita. */
  readonly glyph: IconName;
  readonly tone: StatusChipTone;
  readonly reason: string;
  readonly amount: string | null;
}

/** IPVA é dinheiro no desenho novo; o resto segue o ícone de hoje. */
const glyphOf = (p: VehiclePendencia): IconName =>
  p.type === 'IPVA' ? 'money' : LEGACY_ICONS.vehicle[pendenciaIcon(p)];

/** "Troca de óleo e filtro, em 28/12 ou 52.000 km": o motivo, e até quando o que ainda não venceu. */
function reasonOf(p: VehiclePendencia): string {
  const by = [
    p.urgency === 'DUE_SOON' && p.dueDate ? `em ${dayMonth(p.dueDate)}` : null,
    p.dueHodometer !== null ? pendenciaKm(p.dueHodometer) : null,
  ].filter(Boolean);
  return withCommas([p.description, by.join(' ou ')].filter(Boolean).join(', '));
}

/** RENAVAM, chassi e UF são pedidos na hora de usar (alugar, buscar multas): faltar não é erro. */
function missingData(v: Vehicle | null): string | null {
  if (!v || v.sale) return null;
  const names = [
    v.renavam ? null : 'RENAVAM',
    v.chassis ? null : 'chassi',
    v.plateUf ? null : 'UF da placa',
  ].filter((n) => n !== null);
  if (names.length === 0) return null;
  const last = names.at(-1);
  return `Falta ${names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${last}` : last}`;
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
  imports: [
    AlertBanner,
    Icon,
    ListChevron,
    ListGroup,
    ListRow,
    NgTemplateOutlet,
    RouterLink,
    StatusChip,
  ],
  host: { class: 'block min-w-0' },
  template: `
    @if (next()) {
      <app-list-group heading="Precisa de atenção" headingId="vehicle-attention" flushTop>
        @if (items().length > 0) {
          <a
            groupNote
            data-attention-all
            class="press -mt-4 -mb-1 inline-flex min-h-11 items-center rounded-button px-1.5 text-sm font-semibold text-primary-700 dark:text-primary-300
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            [routerLink]="['/veiculos', vehicleId(), 'pendencias']"
            >Ver todas{{ more() > 0 ? ' (' + total() + ')' : '' }}</a
          >
        }
        @if (missing(); as fields) {
          <a appListRow data-missing-data [routerLink]="['/veiculos', vehicleId(), 'editar']">
            <app-icon class="w-8 flex-none justify-center text-fg" name="file" />
            <span class="t"
              ><b>Dados pendentes</b><small>{{ fields }}</small></span
            >
            <app-list-chevron />
          </a>
        }
        @if (denied()) {
          <div appListRow data-attention-denied>
            <app-icon class="w-8 flex-none justify-center text-fg" name="lock" />
            <span class="t"
              ><b>Pendências</b><small>{{ noAccess }}</small></span
            >
          </div>
        } @else if (error()) {
          <ng-container [ngTemplateOutlet]="failed" />
        } @else if (!loaded()) {
          <ng-container [ngTemplateOutlet]="reading" />
        } @else {
          @for (row of rows(); track row.id) {
            <a appListRow data-attention-row [routerLink]="row.route">
              <app-icon class="w-8 flex-none justify-center text-fg" [name]="row.glyph" />
              <!-- O texto não fica menor que a etiqueta: faltando espaço, o valor desce, à direita. -->
              <span class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span class="t min-w-min!">
                  <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <b>{{ row.title }}</b>
                    <app-status-chip size="sm" [tone]="row.tone">{{
                      row.chip.label
                    }}</app-status-chip>
                  </span>
                  <small>{{ row.reason }}</small>
                </span>
                @if (row.amount) {
                  <span class="v ml-auto text-fg!">{{ row.amount }}</span>
                }
              </span>
              <app-list-chevron />
            </a>
          } @empty {
            @if (!missing()) {
              <div appListRow data-attention-empty>
                <app-icon class="w-8 flex-none justify-center text-fg" name="check-circle" />
                <span class="t">
                  <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <b>Nada a resolver</b>
                    <app-status-chip size="sm" tone="green">Em dia</app-status-chip>
                  </span>
                </span>
              </div>
            }
          }
        }
      </app-list-group>
    } @else {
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
        @if (denied()) {
          <div appListRow data-attention-denied>
            <span class="t"
              ><b>Pendências</b><small>{{ noAccess }}</small></span
            >
          </div>
        } @else if (error()) {
          <ng-container [ngTemplateOutlet]="failed" />
        } @else if (!loaded()) {
          <ng-container [ngTemplateOutlet]="reading" />
        } @else {
          @for (row of rows(); track row.id) {
            <a appListRow data-attention-row [routerLink]="row.route">
              <span class="t"
                ><b class="truncate">{{ row.title }}</b></span
              >
              <app-status-chip size="sm" [tone]="row.chip.tone">{{
                row.chip.label
              }}</app-status-chip>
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
    }

    <ng-template #failed>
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
    </ng-template>
    <ng-template #reading>
      <div
        class="h-36 bg-placeholder-fill animate-pulse motion-reduce:animate-none"
        role="status"
        aria-label="Carregando o que precisa de atenção"
      ></div>
    </ng-template>
  `,
})
export class VehicleAttention {
  readonly vehicleId = input.required<string>();
  /** Visual novo: o cadastro, para dizer o que falta nele. */
  readonly vehicle = input<Vehicle | null>(null);
  readonly items = input<readonly VehiclePendencia[]>([]);
  readonly loaded = input(false);
  readonly error = input(false);
  /** Quem está aqui não tem acesso às pendências: nem falha, nem "Nada a resolver". */
  readonly denied = input(false);
  readonly retry = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly noAccess = 'Seu acesso não mostra as pendências';
  private readonly can = recordRights('VEHICLES');
  /** The row opens the form: who does not change the car has nothing to do with it. */
  protected readonly missing = computed(() =>
    this.can.change() ? missingData(this.vehicle()) : null,
  );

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
        glyph: glyphOf(p),
        tone: nextTone(pendenciaChip(p).tone),
        reason: reasonOf(p),
        amount: p.amountCents === null ? null : brl(p.amountCents),
      })),
  );
}
