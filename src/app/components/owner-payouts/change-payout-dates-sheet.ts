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

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { UiNext } from '../../services/ui-next.service';
import { formatBRL } from '../../types/dashboard.types';
import { PayoutDatesPreview, PayoutDays } from '../../types/owner-payout-edit.types';
import { PayoutPeriodRef, PeriodStatement } from '../../types/owner-period.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { feeLess, suggestionLabel } from '../../utils/payout-edit-view';
import { addDays, dayMonth, periodContaining, periodRange } from '../../utils/payout-periods';
import { SaveOutcome, saveOutcome } from '../../utils/payout-save-outcome';
import { mediaQuerySignal } from '../../utils/viewport';
import { AlertBanner } from '../alert-banner/alert-banner';
import { CalendarInline } from '../calendar-field/calendar-inline';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { Button } from '../core/button/button';
import { IconRow } from '../core/icon-row/icon-row';
import { Icon } from '../core/icon/icon';
import { PayoutPreview } from './payout-preview';
import { SheetActions } from './sheet-actions';

/** Quanto do calendário vem de uma vez, em dias (o back aceita até 400). */
const DAYS_BEFORE = 150;
const DAYS_SPAN = 390;
const PREVIEW_DELAY_MS = 250;

/**
 * "Mudar datas" de um repasse em aberto: o calendário com os dias já repassados travados e os
 * dias em que entrou aluguel marcados, a prévia do total vinda do back e a volta para as datas
 * sugeridas. Se não salvar, a folha continua aberta com o motivo e as datas que seguem valendo.
 */
@Component({
  selector: 'app-change-payout-dates-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BottomSheet,
    Button,
    CalendarInline,
    Icon,
    IconRow,
    NgTemplateOutlet,
    PayoutPreview,
    SheetActions,
  ],
  template: `
    @if (next()) {
    <app-bottom-sheet
      title="Mudar datas"
      [subtitle]="ownerName()"
      [busy]="busy()"
      [quietScroll]="true"
      [size]="wide() ? 'wide' : 'md'"
      (closed)="closed.emit()"
    >
      <div class="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr_auto] lg:gap-x-8 lg:gap-y-3">
        <div class="min-h-16 lg:col-start-2 lg:row-start-1">
          @if (suggestion(); as s) {
            <app-icon-row boxed icon="calendar" [title]="s.range" [detail]="s.label">
              @if (s.active) {
                <span class="mr-1 grid size-7 flex-none place-items-center rounded-full bg-emerald-700 text-white" role="img" aria-label="Datas em uso">
                  <app-icon name="check" [size]="16" />
                </span>
              } @else {
                <button type="button" appButton="neutral" small class="flex-none" data-dates-suggested (click)="use(s.period)">Usar</button>
              }
            </app-icon-row>
          }
        </div>

        <app-calendar-inline
          ariaLabel="Datas do repasse"
          [split]="true"
          [start]="start()"
          [end]="end()"
          (startChange)="pickStart($event)"
          (endChange)="pickEnd($event)"
          [max]="max()"
          [blocked]="days()?.paid ?? []"
          blockedLabel="Já repassado"
          [marked]="rentDays()"
          markedLabel="Dia em que entrou aluguel"
        />

        <div class="flex flex-col gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-3 lg:justify-end">
          @if (daysError()) {
            <p class="text-sm text-fg-muted lg:mb-auto" data-days-error>
              Não deu para marcar no calendário os dias já repassados.
              <button type="button" (click)="loadDays()" class="min-h-11 font-semibold underline">Tentar de novo</button>
            </p>
          }
          @if (!previewError() && outcome() !== 'stale') {
            <app-payout-preview
              [totalCents]="preview()?.totalCents ?? null"
              [previousCents]="preview()?.previousTotalCents ?? null"
              [loading]="previewing()"
            >
              @for (line of previewLines(); track line) { <p data-preview-line>{{ line }}</p> }
              @if (preview(); as p) { <p data-dates-next>O próximo começa em {{ short(p.nextStart) }}</p> }
            </app-payout-preview>
          }
          @if (wide()) { <ng-container [ngTemplateOutlet]="actions" /> }
        </div>
      </div>
      @if (!wide()) {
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
          <app-alert-banner variant="error" data-dates-error>
            <b class="block font-semibold">As datas não foram salvas</b>
            {{ reason }}
            @if (outcome() !== 'stale') { Continua valendo {{ currentRange() }}. }
          </app-alert-banner>
        }
        @if (previewError(); as reason) {
          <app-alert-banner variant="error" data-dates-refused>
            <span class="flex items-center justify-between gap-3">
              <span class="min-w-0">{{ reason }}</span>
              @if (overlapFix(); as day) {
                <button type="button" appButton="black" small class="flex-none" data-dates-fix (click)="startAt(day)">
                  Usar {{ short(day) }}
                </button>
              }
            </span>
          </app-alert-banner>
        }
      </app-sheet-actions>
    </ng-template>
    } @else {
    <app-bottom-sheet title="Mudar datas" [subtitle]="ownerName()" [busy]="busy()" [quietScroll]="true" size="wide" (closed)="closed.emit()">
      <div class="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr] lg:gap-x-8">
        @if (suggestion(); as s) {
          <div class="flex items-center justify-between gap-3 min-h-12 lg:col-start-2">
            <p class="min-w-0">
              <span class="block text-base font-medium text-fg tabular-nums">{{ s.range }}</span>
              <span class="block text-sm text-fg-subtle">{{ s.label }}</span>
            </p>
            @if (!s.active) {
              <button
                type="button"
                data-dates-suggested
                (click)="use(s.period)"
                class="press min-h-11 px-4 rounded-xl text-sm font-semibold text-fg-soft bg-surface-sunken dark:bg-canvas hover:text-fg
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              >Usar</button>
            }
          </div>
        }

        <app-calendar-inline
          class="lg:col-start-1 lg:row-start-1 lg:row-span-3"
          ariaLabel="Datas do repasse"
          [start]="start()"
          [end]="end()"
          (startChange)="pickStart($event)"
          (endChange)="pickEnd($event)"
          [max]="max()"
          [blocked]="days()?.paid ?? []"
          blockedLabel="Já repassado"
          [marked]="rentDays()"
          markedLabel="Dia em que entrou aluguel"
        />
        @if (daysError()) {
          <p class="text-sm text-fg-muted lg:col-start-2" data-days-error>
            Não deu para marcar no calendário os dias já repassados.
            <button type="button" (click)="loadDays()" class="min-h-11 font-semibold underline">Tentar de novo</button>
          </p>
        }

        @if (!previewError() && preview(); as p) {
          <div class="flex flex-col gap-1 text-sm text-fg-muted text-pretty tabular-nums lg:col-start-2">
            @for (line of previewLines(); track line) { <p data-preview-line>{{ line }}</p> }
            <p data-dates-next>
              O próximo começa em {{ short(p.nextStart) }}. Dá para marcar como repassado {{ p.markFrom > today ? 'a partir de ' + short(p.markFrom) : 'desde já' }}.
            </p>
          </div>
        }
      </div>

      <app-sheet-actions
        sheetFooter
        [label]="saveLabel()"
        [busy]="busy()"
        [disabled]="outcome() !== 'stale' && (!changed() || refused())"
        (cancelled)="sheet().requestClose()"
        (confirmed)="outcome() === 'stale' ? refresh() : save()"
      >
        @if (!previewError() && outcome() !== 'stale') {
          <app-payout-preview
            [totalCents]="preview()?.totalCents ?? null"
            [previousCents]="preview()?.previousTotalCents ?? null"
            [loading]="previewing()"
          />
        }
        @if (saveError(); as reason) {
          <app-alert-banner variant="error" data-dates-error>
            <b class="block font-semibold">As datas não foram salvas</b>
            {{ reason }}
            @if (outcome() !== 'stale') { Continua valendo {{ currentRange() }}. }
          </app-alert-banner>
        }
        @if (previewError(); as reason) {
          <app-alert-banner variant="warning" data-dates-refused>
            {{ reason }}
            @if (overlapFix(); as day) {
              <button type="button" data-dates-fix (click)="startAt(day)" class="block min-h-11 font-semibold underline">
                Usar {{ short(day) }}
              </button>
            }
          </app-alert-banner>
        }
      </app-sheet-actions>
    </app-bottom-sheet>
    }
  `,
})
export class ChangePayoutDatesSheet implements OnInit {
  protected readonly next = inject(UiNext).on;
  protected readonly wide = mediaQuerySignal('(min-width: 64rem)');
  private readonly service = inject(OwnerPayoutEditService);
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ownerId = input.required<string>();
  readonly ownerName = input.required<string>();
  readonly period = input.required<PayoutPeriodRef>();
  readonly done = output<PeriodStatement>();
  /** O repasse mudou enquanto a folha estava aberta: quem usa busca tudo de novo. */
  readonly stale = output<void>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly today = todayInBusinessTz();
  protected readonly start = signal('');
  protected readonly end = signal('');
  protected readonly busy = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly outcome = signal<SaveOutcome | null>(null);
  protected readonly saveLabel = computed(() => {
    if (this.outcome() === 'stale') return 'Atualizar a tela';
    return this.outcome() === 'retry' ? 'Tentar de novo' : 'Salvar datas';
  });
  protected readonly preview = signal<PayoutDatesPreview | null>(null);
  protected readonly previewing = signal(true);
  protected readonly previewError = signal<string | null>(null);
  /** O back recusou estas datas (não foi só falha de rede): salvar daria a mesma resposta. */
  protected readonly refused = signal(false);
  protected readonly days = signal<PayoutDays | null>(null);
  protected readonly daysError = signal(false);
  private readonly asked = new Subject<void>();

  protected readonly currentRange = computed(() => periodRange(this.period()));
  protected readonly changed = computed(
    () => this.start() !== this.period().start || this.end() !== this.period().end,
  );
  protected readonly rentDays = computed(() => (this.days()?.rentDays ?? []).map((d) => d.day));
  /** O fim do período de hoje como o back o conta: com datas escolhidas, passa da semana normal. */
  private readonly currentEnd = signal('');
  /**
   * O repasse termina no máximo no fim do período de hoje. O calendário não trava dia que o back
   * pode aceitar; quando ele recusa, a prévia diz o limite certo.
   */
  protected readonly max = computed(() =>
    [
      this.currentEnd(),
      periodContaining(this.period().frequency, this.today).end,
      this.period().end,
      this.preview()?.suggested?.end ?? '',
    ].reduce((latest, day) => (day > latest ? day : latest)),
  );
  protected readonly suggestion = computed(() => {
    const s = this.preview()?.suggested;
    if (!s) return null;
    return {
      period: s,
      range: periodRange(s),
      label: suggestionLabel(s.frequency),
      active: s.start === this.start() && s.end === this.end(),
    };
  });
  protected readonly previewLines = computed(() => {
    const p = this.preview();
    if (!p) return [];
    const fee = feeLess(p.feeType, p.feeValue, p.feeCents);
    const lines = [`${formatBRL(p.rentCents)} recebidos${fee ? `, ${fee}` : ''}`];
    if (p.leftOut.totalCents > 0) {
      lines.push(`${formatBRL(p.leftOut.totalCents)} de aluguel ficam fora: veja "Ficou de fora" no repasse.`);
    }
    return lines;
  });
  /** O primeiro dia livre depois do repasse já feito que as datas escolhidas atravessam. */
  protected readonly overlapFix = computed(() => {
    const hit = (this.days()?.paid ?? [])
      .filter((p) => p.start <= this.end() && p.end >= this.start())
      .sort((a, b) => b.end.localeCompare(a.end))[0];
    const day = hit ? addDays(hit.end, 1) : null;
    return day && day <= this.end() ? day : null;
  });

  ngOnInit(): void {
    this.start.set(this.period().start);
    this.end.set(this.period().end);
    this.asked
      .pipe(
        tap(() => this.previewing.set(true)),
        // A espera fica DENTRO do switchMap: a escolha nova cancela na hora a resposta da antiga.
        switchMap(() =>
          timer(PREVIEW_DELAY_MS).pipe(
            switchMap(() => this.service.previewDates(this.ownerId(), this.period().key, this.dates())),
            catchError((err: unknown) => {
              this.previewError.set(this.apiErrors.messageFor(err, 'Não foi possível calcular o novo total.'));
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
    this.ask();
    this.loadDays();
    // O primeiro da lista é o período de hoje. Sem resposta, vale a semana normal.
    this.periods.periods(this.ownerId(), 1).subscribe({
      next: (rows) => this.currentEnd.set(rows[0]?.period.end ?? ''),
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  protected loadDays(): void {
    const from = addDays(this.period().start, -DAYS_BEFORE);
    this.daysError.set(false);
    this.service.days(this.ownerId(), from, addDays(from, DAYS_SPAN)).subscribe({
      next: (d) => this.days.set(d),
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.daysError.set(true);
      },
    });
  }

  private dates() {
    return { start: this.start(), end: this.end() };
  }

  private ask(): void {
    this.previewError.set(null);
    this.saveError.set(null);
    this.outcome.set(null);
    this.refused.set(false);
    this.asked.next();
  }

  protected pickStart(day: string): void {
    this.start.set(day);
    this.ask();
  }

  protected pickEnd(day: string): void {
    this.end.set(day);
    this.ask();
  }

  protected use(p: { start: string; end: string }): void {
    this.start.set(p.start);
    this.end.set(p.end);
    this.ask();
  }

  protected startAt(day: string): void {
    this.pickStart(day);
  }

  protected save(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.saveError.set(null);
    this.outcome.set(null);
    this.service.saveDates(this.ownerId(), this.period().key, this.dates()).subscribe({
      // `busy` segue ligado até a folha sair: um toque atrasado não salva de novo.
      next: (statement) => {
        this.notifications.success(`Datas salvas. O repasse agora é de ${periodRange(statement.period)}.`);
        this.done.emit(statement);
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

  protected short(day: string): string {
    return dayMonth(day);
  }
}
