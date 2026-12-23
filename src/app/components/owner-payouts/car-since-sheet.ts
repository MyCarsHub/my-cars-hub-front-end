import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, of, switchMap, tap, timer } from 'rxjs';

import { PlatePipe } from '../../pipes/plate.pipe';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { UiNext } from '../../services/ui-next.service';
import { VehiclePictures } from '../../services/vehicle-pictures';
import { formatBRL } from '../../types/dashboard.types';
import { CarSince, CarSincePreview } from '../../types/owner-payout-edit.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { fullDate } from '../../utils/owners-view';
import { firstName, sinceLabel } from '../../utils/payout-edit-view';
import { periodRange } from '../../utils/payout-periods';
import { SaveOutcome, saveOutcome } from '../../utils/payout-save-outcome';
import { mediaQuerySignal } from '../../utils/viewport';
import { AlertBanner } from '../alert-banner/alert-banner';
import { CalendarInline } from '../calendar-field/calendar-inline';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { OptionGroup } from '../option-group/option-group';
import { ReasonOption, ReasonPicker } from '../core/reason-picker/reason-picker';
import { VehicleThumb } from '../vehicles/vehicle-thumb/vehicle-thumb';
import { PayoutPreview } from './payout-preview';
import { SheetActions } from './sheet-actions';

type Choice = 'BEGINNING' | 'DAY';
const PREVIEW_DELAY_MS = 250;

/**
 * "Desde quando conta?": o dia a partir do qual o aluguel de um carro entra no repasse deste
 * proprietário. Mostra, antes de salvar, o que entra ou sai e o novo total, tudo calculado pelo
 * back. `include`: aberta pelo aviso "Ficou de fora", já sugere a data que traz o aluguel de volta.
 */
@Component({
  selector: 'app-car-since-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BottomSheet,
    CalendarInline,
    NgTemplateOutlet,
    PayoutPreview,
    PlatePipe,
    OptionGroup,
    ReasonPicker,
    SheetActions,
    VehicleThumb,
  ],
  template: `
    @if (next()) {
    <app-bottom-sheet
      title="Desde quando conta?"
      [subtitle]="car() ? null : ownerName()"
      [busy]="busy()"
      [quietScroll]="true"
      [size]="wide() ? 'wide' : 'md'"
      (closed)="closed.emit()"
    >
      @if (loadError(); as message) {
        <app-alert-banner variant="error" data-since-load-error>
          {{ message }}
          <button type="button" (click)="load()" class="block min-h-11 font-semibold underline">Tentar de novo</button>
        </app-alert-banner>
      } @else if (car(); as c) {
        <div class="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:gap-x-8">
          <div class="flex flex-col gap-4">
            <div class="flex items-center gap-3">
              <app-vehicle-thumb class="flex-none lg:h-14.5! lg:w-19!" [vehicle]="look()" />
              <p class="min-w-0">
                <span class="block text-base text-fg">{{ c.plate | plate }}</span>
                <span class="block text-sm text-fg-muted text-pretty">{{ whose() }}</span>
              </p>
            </div>
            <app-option-group
              label="O aluguel deste carro entra no repasse"
              [columns]="1"
              [options]="options()"
              [value]="chosen()"
              (valueChange)="pickChoice($event[0])"
            />
            @if (limit(); as text) {
              <p class="text-sm text-fg-muted text-pretty" data-since-limit>{{ text }}</p>
            }
            @if (choice() === 'DAY') {
              <app-calendar-inline
                mode="day"
                [start]="day()"
                (startChange)="pickDay($event)"
                [min]="c.earliestSince"
                [max]="today"
                [marked]="c.rentDays"
                markedLabel="Dia em que entrou aluguel"
              />
            }
          </div>
          <div class="flex flex-col justify-end gap-4">
            @if (!previewError() && outcome() !== 'stale') {
              @if (preview() && changed() && weeks().length === 0) {
                <p class="px-1 text-sm text-fg-muted" data-since-same>Nenhum aluguel muda de lugar com essa data.</p>
              }
              <app-payout-preview
                [totalCents]="preview()?.totalCents ?? null"
                [previousCents]="preview()?.previousTotalCents ?? null"
                [loading]="previewing()"
              >
                @if (weeks().length > 0) {
                  <div previewTop class="mb-2">
                    <h3 class="text-sm font-normal text-black/70">{{ allEnter() ? 'Entra neste repasse' : 'O que muda' }}</h3>
                    <ul>
                      @for (w of weeks(); track w.range) {
                        <li class="flex items-baseline justify-between gap-3 py-1 text-base tabular-nums" data-since-week>
                          <span class="min-w-0">
                            {{ w.range }}
                            @if (!allEnter()) { <span class="block text-sm text-black/70">{{ w.note }}</span> }
                          </span>
                          <span class="whitespace-nowrap">{{ w.amount }}</span>
                        </li>
                      }
                    </ul>
                  </div>
                }
                @for (line of previewLines(); track line) { <p data-preview-line>{{ line }}</p> }
              </app-payout-preview>
            }
            @if (wide()) { <ng-container [ngTemplateOutlet]="actions" /> }
          </div>
        </div>
      } @else {
        <div class="h-64 rounded-inner bg-placeholder-fill animate-pulse" aria-hidden="true"></div>
        <span class="sr-only" role="status">Carregando o carro</span>
      }
      @if (car() && !wide()) {
        <div sheetFooter><ng-container [ngTemplateOutlet]="actions" /></div>
      }
    </app-bottom-sheet>

    <ng-template #actions>
      <app-sheet-actions
        class="lg:pt-0"
        [label]="saveLabel()"
        [busy]="busy()"
        [disabled]="outcome() !== 'stale' && (!changed() || refused())"
        (confirmed)="outcome() === 'stale' ? refresh() : save()"
      >
        @if (saveError(); as reason) {
          <app-alert-banner variant="error" data-since-error>
            <b class="block font-semibold">A data não foi salva</b>
            {{ reason }}
            @if (outcome() !== 'stale') { {{ currentLabel() }}, como antes. }
          </app-alert-banner>
        }
        @if (previewError(); as reason) {
          <app-alert-banner variant="error" [message]="reason" data-since-refused />
        }
      </app-sheet-actions>
    </ng-template>
    } @else {
    <app-bottom-sheet title="Desde quando conta?" [subtitle]="subtitle()" [busy]="busy()" [quietScroll]="true" (closed)="closed.emit()">
      @if (loadError(); as message) {
        <app-alert-banner variant="error" data-since-load-error>
          {{ message }}
          <button type="button" (click)="load()" class="block min-h-11 font-semibold underline">Tentar de novo</button>
        </app-alert-banner>
      } @else if (!car()) {
        <div class="h-64 rounded-2xl bg-surface-sunken dark:bg-placeholder-fill animate-pulse" aria-hidden="true"></div>
        <span class="sr-only" role="status">Carregando o carro</span>
      } @else {
        <div class="flex flex-col gap-4">
          <app-reason-picker
            legend="O aluguel deste carro entra no repasse"
            [showNote]="false"
            [columns]="1"
            [options]="options()"
            [reason]="choice()"
            (reasonChange)="pickChoice($event)"
          />
          @if (limit(); as text) {
            <p class="text-sm text-fg-muted text-pretty" data-since-limit>{{ text }}</p>
          }

          @if (choice() === 'DAY') {
            <app-calendar-inline
              mode="day"
              [start]="day()"
              (startChange)="pickDay($event)"
              [min]="car()?.earliestSince ?? null"
              [max]="today"
              [marked]="car()?.rentDays ?? []"
              markedLabel="Dia em que entrou aluguel"
            />
          }

          @if (!previewError()) {
            @if (weeks().length > 0) {
              <div>
                <h3 class="text-sm font-medium text-fg-muted">O que muda</h3>
                <ul class="mt-1">
                  @for (w of weeks(); track w.range) {
                    <li class="flex items-baseline justify-between gap-3 py-2 text-base text-fg" data-since-week>
                      <span class="min-w-0">
                        <span class="tabular-nums">{{ w.range }}</span>
                        <span class="block text-sm text-fg-subtle">{{ w.note }}</span>
                      </span>
                      <span class="tabular-nums whitespace-nowrap">{{ w.amount }}</span>
                    </li>
                  }
                </ul>
              </div>
            } @else if (preview() && changed()) {
              <p class="text-sm text-fg-muted" data-since-same>Nenhum aluguel muda de lugar com essa data.</p>
            }
            <div class="flex flex-col gap-1 text-sm text-fg-muted text-pretty tabular-nums">
              @for (line of previewLines(); track line) { <p data-preview-line>{{ line }}</p> }
            </div>
          }
        </div>
      }

      <app-sheet-actions
        sheetFooter
        [label]="saveLabel()"
        [busy]="busy()"
        [disabled]="outcome() !== 'stale' && (!car() || !changed() || refused())"
        (cancelled)="sheet().requestClose()"
        (confirmed)="outcome() === 'stale' ? refresh() : save()"
      >
        @if (car() && !previewError() && outcome() !== 'stale') {
          <app-payout-preview
            [totalCents]="preview()?.totalCents ?? null"
            [previousCents]="preview()?.previousTotalCents ?? null"
            [loading]="previewing()"
          />
        }
        @if (saveError(); as reason) {
          <app-alert-banner variant="error" data-since-error>
            <b class="block font-semibold">A data não foi salva</b>
            {{ reason }}
            @if (outcome() !== 'stale') { {{ currentLabel() }}, como antes. }
          </app-alert-banner>
        }
        @if (previewError(); as reason) {
          <app-alert-banner variant="warning" [message]="reason" data-since-refused />
        }
      </app-sheet-actions>
    </app-bottom-sheet>
    }
  `,
})
export class CarSinceSheet implements OnInit {
  protected readonly next = inject(UiNext).on;
  protected readonly wide = mediaQuerySignal('(min-width: 64rem)');
  /** As fotos que a página já leu; a folha não pede de novo. */
  private readonly pictures = inject(VehiclePictures, { optional: true });
  private readonly service = inject(OwnerPayoutEditService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ownerId = input.required<string>();
  readonly ownerName = input.required<string>();
  readonly vehicleId = input.required<string>();
  /** O período da prévia; nulo = o de hoje. */
  readonly periodKey = input<string | null>(null);
  readonly include = input(false);
  readonly done = output<CarSince>();
  /** O carro mudou enquanto a folha estava aberta: quem usa busca tudo de novo. */
  readonly stale = output<void>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly today = todayInBusinessTz();
  protected readonly car = signal<CarSince | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly choice = signal<Choice>('DAY');
  protected readonly day = signal('');
  protected readonly preview = signal<CarSincePreview | null>(null);
  protected readonly previewing = signal(true);
  protected readonly previewError = signal<string | null>(null);
  protected readonly refused = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly outcome = signal<SaveOutcome | null>(null);
  protected readonly saveLabel = computed(() => {
    if (this.outcome() === 'stale') return 'Atualizar a tela';
    if (this.outcome() === 'retry') return 'Tentar de novo';
    return this.include() ? 'Incluir no repasse' : 'Salvar data';
  });
  protected readonly busy = signal(false);
  private readonly asked = new Subject<void>();

  protected readonly subtitle = computed(() => {
    const c = this.car();
    if (!c) return this.ownerName();
    return [[c.brand, c.model].filter(Boolean).join(' '), c.plate, this.ownerName()].filter(Boolean).join(', ');
  });
  protected readonly look = computed(() => {
    const model = this.car()?.model ?? null;
    return this.pictures?.of(this.vehicleId(), model) ?? { model };
  });
  /** "De Sérgio, primeiro aluguel em 30/11/2026": o back não diz com qual motorista. */
  protected readonly whose = computed(() => {
    const first = this.car()?.firstRentalStart;
    const owner = `De ${firstName(this.ownerName())}`;
    return first ? `${owner}, primeiro aluguel em ${fullDate(first)}` : owner;
  });
  protected readonly currentLabel = computed(() => sinceLabel(this.car()?.since ?? null));
  protected readonly since = computed(() => (this.choice() === 'BEGINNING' ? null : this.day()));
  protected readonly changed = computed(() => !!this.car() && this.since() !== this.car()?.since);
  protected readonly options = computed<ReasonOption[]>(() => {
    const c = this.car();
    if (!c) return [];
    const day = { value: 'DAY', label: 'A partir de um dia', hint: sinceLabel(this.day()) };
    // Outro proprietário já recebeu por este carro: "desde o início" seria recusado pelo back.
    if (c.earliestSince) return [day];
    const from = c.firstRentalStart ? `, desde ${fullDate(c.firstRentalStart)}` : '';
    return [{ value: 'BEGINNING', label: 'Desde o início', hint: `Todo o aluguel${from}` }, day];
  });
  protected readonly chosen = computed(() => [this.choice()]);
  protected readonly limit = computed(() => {
    const first = this.car()?.earliestSince;
    return first
      ? `Outro proprietário já recebeu por este carro. O primeiro dia possível é ${fullDate(first)}.`
      : null;
  });
  protected readonly weeks = computed(() =>
    (this.preview()?.weeks ?? []).map((w) => {
      const enters = w.cents >= 0;
      const here = enters ? 'Entra neste repasse' : 'Sai deste repasse';
      const there = enters ? 'Entra em outro repasse' : 'Sai de outro repasse';
      return {
        range: periodRange(w),
        note: w.inThisPayout ? here : there,
        amount: `${enters ? '+' : '−'} ${formatBRL(Math.abs(w.cents))}`,
      };
    }),
  );
  /** Tudo entra neste repasse: o título do cartão diz por todas. */
  protected readonly allEnter = computed(() =>
    (this.preview()?.weeks ?? []).every((w) => w.inThisPayout && w.cents >= 0),
  );
  protected readonly previewLines = computed(() => {
    const p = this.preview();
    if (!p) return [];
    const lines = [`Repasse de ${periodRange(p.period)}, já sem a taxa`];
    if (p.leftOut.totalCents > 0) lines.push(`${formatBRL(p.leftOut.totalCents)} ainda ficam fora`);
    return lines;
  });

  ngOnInit(): void {
    this.asked
      .pipe(
        tap(() => this.previewing.set(true)),
        // A espera fica DENTRO do switchMap: a escolha nova cancela na hora a resposta da antiga.
        switchMap(() =>
          timer(PREVIEW_DELAY_MS).pipe(
            switchMap(() =>
              this.service.previewCarSince(this.ownerId(), this.vehicleId(), this.since(), this.periodKey()),
            ),
            catchError((err: unknown) => {
              this.previewError.set(this.apiErrors.messageFor(err, 'Não foi possível calcular o que muda.'));
              const outcome = saveOutcome(err);
              this.refused.set(outcome === 'refused');
              if (outcome === 'stale') this.outcome.set(outcome);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((p) => {
        this.previewing.set(false);
        if (!p) return;
        this.previewError.set(null);
        this.refused.set(false);
        this.preview.set(p);
      });
    this.load();
  }

  protected load(): void {
    this.loadError.set(null);
    this.service.carsSince(this.ownerId()).subscribe({
      next: (cars) => {
        const car = cars.find((c) => c.vehicleId === this.vehicleId());
        if (!car) {
          this.loadError.set('Esse carro não é deste proprietário.');
          return;
        }
        this.day.set(this.include() && car.earliestSince ? car.earliestSince : (car.since ?? this.today));
        const beginning = !car.earliestSince && (this.include() || car.since === null);
        this.choice.set(beginning ? 'BEGINNING' : 'DAY');
        this.car.set(car);
        this.ask();
      },
      error: (err: unknown) =>
        this.loadError.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o carro.')),
    });
  }

  private ask(): void {
    this.previewError.set(null);
    this.saveError.set(null);
    this.outcome.set(null);
    this.refused.set(false);
    this.asked.next();
  }

  protected pickChoice(choice: string | null | undefined): void {
    this.choice.set(choice === 'BEGINNING' ? 'BEGINNING' : 'DAY');
    this.ask();
  }

  protected pickDay(day: string): void {
    this.day.set(day);
    this.ask();
  }

  protected save(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.saveError.set(null);
    this.outcome.set(null);
    this.service.saveCarSince(this.ownerId(), this.vehicleId(), this.since()).subscribe({
      // `busy` segue ligado até a folha sair: um toque atrasado não salva de novo.
      next: (car) => {
        this.notifications.success(`Data salva. ${car.plate}: ${sinceLabel(car.since).toLowerCase()}.`);
        this.done.emit(car);
        this.sheet().requestClose(true);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.saveError.set(this.apiErrors.messageFor(err, 'O MyCarsHub não respondeu.'));
        this.outcome.set(saveOutcome(err));
        this.refused.set(this.outcome() === 'refused');
      },
    });
  }

  protected refresh(): void {
    this.stale.emit();
    this.sheet().requestClose(true);
  }
}
