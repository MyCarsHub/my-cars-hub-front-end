import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  TemplateRef,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { TrackStep } from '../../../components/core/track-step/track-step';
import { KpiBlocks } from '../../../components/kpi-card/kpi-drawing';
import {
  VehicleThumb,
  VehicleThumbSource,
} from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { recordRights } from '../../../services/record-rights';
import type { RentalStatus } from '../../../types/rental.types';
import {
  PhotoCount,
  ProgressFacts,
  Step,
  StepKey,
  currentStep,
  progressHero,
  stepLine,
  trackStateOf,
} from './rental-progress';

export type InspectionView = 'photos' | 'items';

/** What the page draws inside an open step: today's contract, inspection and inventory pieces. */
export interface StepPanelContext {
  readonly $implicit: Step;
  readonly view: InspectionView | null;
}

/**
 * The height the block has once it is read: a reserved rental opens the step that is missing, a
 * closed one opens none. Without it the whole page below jumps.
 */
const RESERVED_SPACE: Record<RentalStatus, string> = {
  RESERVED: 'h-302 md:h-254 xl:h-196',
  ACTIVE: 'h-220 md:h-190 lg:h-154 xl:h-134',
  COMPLETED: 'h-172 md:h-153 lg:h-134 xl:h-120',
  CANCELED: 'h-158 md:h-144 lg:h-119 xl:h-108',
};

/**
 * The progress of the rental in the new look: the blue panel says what is missing now, the track
 * beside it lists every step. It only draws; the steps and their panels belong to
 * `RentalProgressChecklist`.
 */
@Component({
  selector: 'app-rental-progress-next',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    Icon,
    KpiBlocks,
    NgTemplateOutlet,
    PaintedCard,
    StatusChip,
    TrackStep,
    VehicleThumb,
  ],
  host: { class: 'block' },
  template: `
    @if (loading()) {
      <div class="rounded-card bg-placeholder-fill motion-safe:animate-pulse" [class]="reserved()" role="status">
        <span class="sr-only">Buscando o progresso do aluguel</span>
      </div>
    } @else {
      <section
        class="grid overflow-hidden rounded-card bg-surface lg:grid-cols-[1fr_1.15fr]"
        aria-labelledby="rental-progress-title"
      >
        <app-painted-card tone="blue" class="gap-0! lg:p-8!">
          <div class="flex items-start justify-between gap-4">
            <div class="min-w-0">
              <h2 id="rental-progress-title" class="text-sm">Progresso do aluguel</h2>
              <p class="mt-2 text-head lg:text-figure" data-testid="progress-phrase">
                {{ hero().lead }} <b class="font-bold">{{ hero().strong }}</b>
              </p>
            </div>
            <app-vehicle-thumb
              class="size-23! flex-none rounded-inner! lg:hidden!"
              [vehicle]="vehicle()"
              sizes="92px"
            />
          </div>
          @if (hero().text; as text) {
            <p class="mt-2.5 max-w-105 text-base opacity-75">{{ text }}</p>
          }
          <app-vehicle-thumb
            class="mt-6 hidden! min-h-50 w-full! flex-1 rounded-inner! lg:grid!"
            [vehicle]="vehicle()"
            sizes="420px"
          />
          <div class="mt-auto pt-6">
            <div
              class="flex gap-1.5"
              role="img"
              [attr.aria-label]="doneCount() + ' de ' + shown().length + ' etapas prontas'"
            >
              @for (row of rows(); track row.step.key) {
                <i class="block h-3 flex-1 overflow-hidden rounded-full bg-black/16">
                  @if (row.state !== 'todo') {
                    <i
                      class="block h-full rounded-full bg-black"
                      [class]="row.state === 'done' ? 'w-full' : 'w-7/12'"
                    ></i>
                  }
                </i>
              }
            </div>
            <p class="mt-3 text-sm">
              <b class="font-bold">{{ doneCount() }} de {{ shown().length }}</b> etapas prontas
            </p>
          </div>
        </app-painted-card>

        <ol class="min-w-0 p-5 pt-6 lg:p-8">
          @for (row of rows(); track row.step.key; let last = $last) {
            <li appTrackStep [state]="row.state" [number]="row.number" [last]="last">
              @if (row.step.panel !== null) {
                <button
                  type="button"
                  class="press flex min-h-11 w-full items-start gap-2 rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                  [id]="'header-' + row.step.key"
                  [attr.aria-expanded]="row.open"
                  [attr.aria-controls]="row.open ? 'panel-' + row.step.key : null"
                  (click)="toggled.emit(row.step)"
                >
                  <ng-container
                    [ngTemplateOutlet]="head"
                    [ngTemplateOutletContext]="{ $implicit: row }"
                  />
                  <app-icon
                    name="chevron-down"
                    [size]="20"
                    class="mt-1 mr-1 flex-none text-fg-subtle transition-transform duration-change ease-ios motion-reduce:transition-none"
                    [class.rotate-180]="row.open"
                  />
                </button>
                @if (row.open) {
                  <div
                    role="region"
                    class="enter-up pt-3"
                    [id]="'panel-' + row.step.key"
                    [attr.aria-labelledby]="'header-' + row.step.key"
                  >
                    @if (row.photos; as photos) {
                      <div class="flex items-baseline justify-between gap-3 text-sm text-fg-body">
                        <span>Fotos tiradas</span>
                        <span class="tabular-nums">{{ photos.done }} de {{ photos.total }}</span>
                      </div>
                      <app-kpi-blocks
                        class="h-4! text-emerald-600"
                        [parts]="{ done: photos.done, of: photos.total }"
                        empty="bg-surface-strong"
                      />
                      <div class="mt-3 grid grid-cols-2 gap-2 sm:flex">
                        <button
                          appButton="contrast"
                          type="button"
                          class="px-3! sm:px-5!"
                          [attr.aria-pressed]="view(row.step.key) === 'photos'"
                          (click)="show(row.step.key, 'photos')"
                        >
                          {{ photos.done === 0 && rental.change() ? 'Tirar as fotos' : 'Fotos e laudo' }}
                        </button>
                        <button
                          appButton="outline"
                          type="button"
                          class="px-3! sm:px-5!"
                          [attr.aria-pressed]="view(row.step.key) === 'items'"
                          (click)="show(row.step.key, 'items')"
                        >
                          {{ vehicleRights.change() ? 'Conferir itens' : 'Itens do carro' }}
                        </button>
                      </div>
                      @if (view(row.step.key); as current) {
                        <div class="enter-up mt-3">
                          <ng-container
                            [ngTemplateOutlet]="panel()"
                            [ngTemplateOutletContext]="{ $implicit: row.step, view: current }"
                          />
                        </div>
                      }
                    } @else {
                      <ng-container
                        [ngTemplateOutlet]="panel()"
                        [ngTemplateOutletContext]="{ $implicit: row.step, view: null }"
                      />
                    }
                  </div>
                }
              } @else {
                <ng-container
                  [ngTemplateOutlet]="head"
                  [ngTemplateOutletContext]="{ $implicit: row }"
                />
              }
            </li>
          }
        </ol>
      </section>
    }

    <ng-template #head let-row>
      <span class="block min-w-0 flex-1">
        <span class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span class="text-lg/6 font-medium text-fg">{{ row.step.title }}</span>
          @if (row.line.badge; as badge) {
            <app-status-chip size="sm" [tone]="badge.tone">{{ badge.label }}</app-status-chip>
          }
        </span>
        <span class="mt-0.5 block text-sm text-fg-muted">{{ row.line.text }}</span>
      </span>
    </ng-template>
  `,
})
export class RentalProgressNext {
  protected readonly rental = recordRights('RENTALS');
  protected readonly vehicleRights = recordRights('VEHICLES');
  /** Documents and photos not here yet: nothing is said to be missing before they answer. */
  readonly loading = input(false);
  /** Only for the space kept while it loads. */
  readonly status = input.required<RentalStatus>();
  protected readonly reserved = computed(() => RESERVED_SPACE[this.status()]);
  readonly steps = input.required<Step[]>();
  readonly facts = input.required<ProgressFacts>();
  readonly open = input.required<ReadonlySet<StepKey>>();
  readonly vehicle = input.required<VehicleThumbSource>();
  readonly checkin = input.required<PhotoCount>();
  readonly checkout = input.required<PhotoCount>();
  readonly panel = input.required<TemplateRef<StepPanelContext>>();
  /** The step an address (`?step=`) asked for: its photos open right away. */
  readonly asked = input<StepKey | null>(null);

  readonly toggled = output<Step>();

  private readonly views = linkedSignal<Partial<Record<StepKey, InspectionView | null>>>(() => {
    const asked = this.asked();
    return asked ? { [asked]: 'photos' } : {};
  });

  protected readonly shown = computed(() => this.steps().filter((s) => s.visible));
  private readonly current = computed(() => currentStep(this.steps(), this.facts().status));
  protected readonly hero = computed(() => progressHero(this.facts(), this.current()));
  protected readonly rows = computed(() =>
    this.shown().map((step, i) => ({
      step,
      number: i + 1,
      state: trackStateOf(step, this.current()),
      line: stepLine(step, this.facts()),
      open: this.open().has(step.key),
      photos:
        step.panel === 'checkin'
          ? this.checkin()
          : step.panel === 'checkout'
            ? this.checkout()
            : null,
    })),
  );
  protected readonly doneCount = computed(
    () => this.shown().filter((s) => s.state === 'done').length,
  );

  protected view(key: StepKey): InspectionView | null {
    return this.views()[key] ?? null;
  }

  protected show(key: StepKey, view: InspectionView): void {
    this.views.update((all) => ({ ...all, [key]: all[key] === view ? null : view }));
  }
}
