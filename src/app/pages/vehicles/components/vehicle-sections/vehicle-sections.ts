import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { RouterLink } from '@angular/router';
import { KvList } from '../../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../../components/core/list-group/list-group';
import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import type { GerenciaSummary } from '../../../../types/gerencia-summary.types';
import type { Vehicle } from '../../../../types/vehicle.types';
import type { VehiclePendencia } from '../../../../types/vehicle-pendencia.types';
import type { VehicleHero } from '../../vehicle-page.model';
import { ApiErrorService } from '../../../../services/api-error.service';
import { VehiclesService } from '../../../../services/vehicles.service';
import { VehicleIcon } from '../vehicle-icon/vehicle-icon';
import { isNewVehicle, vehicleFicha, vehicleSections } from './vehicle-sections.model';

/** VdDesk: à esquerda o começo, a operação e o dinheiro; o resto à direita. */
const LEFT_COLUMN = ['Comece por aqui', 'Operação', 'Dinheiro'];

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
      <div class="min-w-0 next:pt-5" data-section="Anotações"><ng-content /></div>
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
  readonly vehicle = input.required<Vehicle>();
  readonly summary = input<GerenciaSummary | null>(null);
  readonly pendencias = input<readonly VehiclePendencia[]>([]);
  readonly hero = input<VehicleHero | null>(null);
  readonly sold = input(false);

  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  /** Só o carro novo pergunta pelos anexos: é ele que pode mostrar "Envie o CRLV". */
  private readonly hasCrlv = signal<boolean | null>(null);
  private crlvRead: Subscription | null = null;

  constructor() {
    effect(() => {
      const fresh = isNewVehicle({
        vehicle: this.vehicle(),
        summary: this.summary(),
        pendencias: [],
        hero: null,
        sold: this.sold(),
      });
      const id = this.vehicle().id;
      untracked(() => (fresh ? this.readCrlv(id) : this.hasCrlv.set(null)));
    });
  }

  private readCrlv(vehicleId: string): void {
    this.crlvRead?.unsubscribe();
    this.crlvRead = this.vehicles
      .listDocuments(vehicleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (docs) => this.hasCrlv.set(docs.some((d) => d.kind === 'CRLV')),
        // Sem a lista, não se sabe: a linha não aparece (nunca pede um CRLV que já existe).
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }

  private readonly sections = computed(() =>
    vehicleSections({
      vehicle: this.vehicle(),
      summary: this.summary(),
      pendencias: this.pendencias(),
      hero: this.hero(),
      sold: this.sold(),
      hasCrlv: this.hasCrlv(),
    }),
  );

  /** VdDesk: Operação e Dinheiro à esquerda; Documentos, Manutenção e Proprietário à direita. */
  protected readonly columns = computed(() => {
    const left = this.sections().filter((s) => LEFT_COLUMN.includes(s.name));
    const right = this.sections().filter((s) => !LEFT_COLUMN.includes(s.name));
    return [left, right];
  });
  protected readonly ficha = computed(() =>
    vehicleFicha(this.vehicle(), this.summary(), this.sold()),
  );
}
