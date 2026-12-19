import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { KvList } from '../../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../../components/core/list-group/list-group';
import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import type { GerenciaSummary } from '../../../../types/gerencia-summary.types';
import type { Vehicle } from '../../../../types/vehicle.types';
import type { VehiclePendencia } from '../../../../types/vehicle-pendencia.types';
import type { VehicleHero } from '../../vehicle-page.model';
import { VehicleIcon } from '../vehicle-icon/vehicle-icon';
import { vehicleFicha, vehicleSections } from './vehicle-sections.model';

/**
 * As seções abaixo do herói (VdCel e VdDesk, 19/12): Operação, Dinheiro, Documentos e
 * obrigações, Manutenção, Proprietário, depois Ficha do veículo e Anotações. Cada linha leva
 * a onde a coisa se resolve. Com largura (a coluna da direita no computador), duas colunas.
 *
 * As Anotações chegam por projeção: o painel é da página, que abre a folha pelo menu.
 */
@Component({
  selector: 'app-vehicle-sections',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    KvList,
    ListGroup,
    ListRow,
    ListChevron,
    StatusChip,
    VehicleIcon,
  ],
  host: { class: 'block min-w-0 @container' },
  template: `
    <div class="grid grid-cols-1 @2xl:grid-cols-2 @2xl:gap-x-5 items-start">
      @for (column of columns(); track $index) {
        <div class="flex min-w-0 flex-col">
          @for (section of column; track section.name) {
            <app-list-group [heading]="section.name" [attr.data-section]="section.name">
              @for (r of section.rows; track r.key) {
                @if (r.link) {
                  <a
                    appListRow
                    [routerLink]="r.link"
                    [queryParams]="r.query"
                    [attr.data-row]="r.key"
                  >
                    <ng-container
                      [ngTemplateOutlet]="body"
                      [ngTemplateOutletContext]="{ $implicit: r }"
                    />
                    <app-list-chevron />
                  </a>
                } @else if (r.anchor) {
                  <button type="button" appListRow [attr.data-row]="r.key" (click)="jump(r.anchor)">
                    <ng-container
                      [ngTemplateOutlet]="body"
                      [ngTemplateOutletContext]="{ $implicit: r }"
                    />
                    <app-list-chevron />
                  </button>
                } @else {
                  <div appListRow [attr.data-row]="r.key">
                    <ng-container
                      [ngTemplateOutlet]="body"
                      [ngTemplateOutletContext]="{ $implicit: r }"
                    />
                  </div>
                }
              }
            </app-list-group>
          }
        </div>
      }
      <app-list-group heading="Ficha do veículo" data-section="Ficha do veículo">
        <dl appKvList>
          @for (k of ficha(); track k.name) {
            <div [attr.data-ficha]="k.name">
              <dt>{{ k.name }}</dt>
              <dd class="tabular-nums [overflow-wrap:anywhere]">
                @if (k.link) {
                  <a
                    [routerLink]="k.link"
                    class="inline-flex items-center min-h-11 -my-2 font-semibold text-primary-700 dark:text-primary-300
                           rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                    >{{ k.value }}</a
                  >
                } @else {
                  {{ k.value }}
                }
              </dd>
            </div>
          }
        </dl>
      </app-list-group>
      <div class="min-w-0" data-section="Anotações"><ng-content /></div>
    </div>

    <ng-template #body let-r>
      <span class="tile" aria-hidden="true"><app-vehicle-icon [name]="r.icon" /></span>
      <span class="t">
        <b>{{ r.title }}</b>
        <small>{{ r.sub }}</small>
      </span>
      @if (r.chip; as chip) {
        <app-status-chip size="sm" [tone]="chip.tone">{{ chip.label }}</app-status-chip>
      }
      @if (r.value) {
        <span class="v tabular-nums" [class.add]="r.cta">{{ r.value }}</span>
      }
    </ng-template>
  `,
})
export class VehicleSections {
  private readonly document = inject(DOCUMENT);

  readonly vehicle = input.required<Vehicle>();
  readonly summary = input<GerenciaSummary | null>(null);
  readonly pendencias = input<readonly VehiclePendencia[]>([]);
  readonly hero = input<VehicleHero | null>(null);
  readonly sold = input(false);

  private readonly sections = computed(() =>
    vehicleSections({
      vehicle: this.vehicle(),
      summary: this.summary(),
      pendencias: this.pendencias(),
      hero: this.hero(),
      sold: this.sold(),
    }),
  );

  /** VdDesk: Operação e Dinheiro à esquerda; Documentos, Manutenção e Proprietário à direita. */
  protected readonly columns = computed(() => [
    this.sections().slice(0, 2),
    this.sections().slice(2),
  ]);
  protected readonly ficha = computed(() =>
    vehicleFicha(this.vehicle(), this.summary(), this.sold()),
  );

  /** Inventário e documentos ainda moram nesta página: a linha rola até o bloco. */
  protected jump(anchor: string): void {
    const reduce = this.document.defaultView?.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    this.document
      .getElementById(anchor)
      ?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
}
