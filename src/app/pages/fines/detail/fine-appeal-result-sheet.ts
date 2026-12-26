import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BannerInView } from '../../../components/alert-banner/banner-in-view';
import { Button } from '../../../components/core/button/button';
import { DateField } from '../../../components/core/date-field/date-field';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { OptionGroup } from '../../../components/option-group/option-group';
import { FineAppealsService } from '../../../services/fine-appeals.service';
import { NotificationService } from '../../../services/notification.service';
import { UiNext } from '../../../services/ui-next.service';
import type { Fine } from '../../../types/fine.types';
import type { DecideFineAppealRequest, FineAppeal } from '../../../types/fine-appeal.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { recordRights } from '../../../services/record-rights';
import { RecordWrites } from '../../../services/record-write';
import { fineName } from '../fine-write';
import { APPEAL_FIELD_CLASS, appealTitle } from './fine-appeal-model';

type Answer = DecideFineAppealRequest['result'];

const OPTIONS: readonly { value: Answer; label: string; detail: string }[] = [
  { value: 'ACCEPTED', label: 'Deferido', detail: 'O órgão aceitou: a multa fica Cancelada.' },
  { value: 'REJECTED', label: 'Indeferido', detail: 'O órgão negou: a multa volta para Em aberto.' },
];

/**
 * "Registrar resposta" do órgão (canvas MultRedRecorrer, prancha b, passo "Resposta do órgão").
 * Mesmas opções de rádio da folha "Quem paga"; a data fica entre a do recurso e hoje.
 */
@Component({
  selector: 'app-fine-appeal-result-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner, BannerInView, Button, DateField, OptionGroup],
  template: `
    <app-bottom-sheet
      title="Registrar resposta"
      [subtitle]="title()"
      [busy]="saving()"
      (closed)="closed.emit()"
    >
      <div class="flex flex-col gap-4">
        @if (next()) {
          <app-option-group ariaLabel="Resposta do órgão" testId="result" data-result-options [options]="choices()"
            [value]="answer() ? [answer()!] : []" (valueChange)="choose($event)" />
          <app-date-field label="Data da resposta" controlId="appeal-result-date" [min]="appeal().filedDate" [max]="today"
            [disabled]="saving()" [value]="resultDate()" (valueChange)="resultDate.set($event)" />
        } @else {
        <div class="flex flex-col gap-2" role="radiogroup" aria-label="Resposta do órgão" data-result-options>
          @for (opt of options(); track opt.value) {
            <button
              type="button"
              role="radio"
              [attr.data-result]="opt.value"
              [attr.aria-checked]="answer() === opt.value"
              [disabled]="opt.blocked || saving()"
              (click)="answer.set(opt.value)"
              class="press press-soft flex w-full min-h-12 items-center gap-3 rounded-xl border px-4 py-3 text-left text-base
                     bg-surface-muted text-fg-body transition-colors
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              [class]="answer() === opt.value ? 'border-primary-500 ring-1 ring-primary-500' : 'border-edge-field'"
            >
              <span
                class="flex size-5 shrink-0 items-center justify-center rounded-full border-2"
                [class]="answer() === opt.value ? 'border-primary-500' : 'border-edge-field'"
                aria-hidden="true"
              >
                @if (answer() === opt.value) {
                  <span class="size-2.5 rounded-full bg-primary-500"></span>
                }
              </span>
              <span class="min-w-0">
                <b class="block font-semibold text-fg">{{ opt.label }}</b>
                <small class="mt-0.5 block text-sm text-fg-subtle">{{ opt.detail }}</small>
              </span>
            </button>
          }
        </div>

        <div>
          <label class="block text-sm font-medium text-fg-soft mb-1.5" for="appeal-result-date">Data da resposta</label>
          <input id="appeal-result-date" type="date" [class]="field" [value]="resultDate()"
            [attr.min]="appeal().filedDate" [attr.max]="today"
            (input)="resultDate.set($any($event.target).value)" />
        </div>
        }
      </div>

      @if (error(); as message) {
        <app-alert-banner appInView class="mt-4 block" variant="error" [message]="message" />
      }

      <div sheetFooter class="flex flex-col-reverse lg:flex-row lg:justify-end gap-2">
        @if (next()) {
          <button type="button" full data-action="confirm-result" [appButton]="answer() ? 'primary' : 'neutral'" [disabled]="!answer()"
            [phase]="saving() ? 'busy' : 'idle'" (click)="confirm()">Salvar resposta</button>
        } @else {
        <button type="button" data-action="cancel" [disabled]="saving()" (click)="close()"
          class="press press-soft w-full lg:w-auto min-h-12 px-5 rounded-xl text-base font-semibold text-fg-soft bg-surface
                 border border-edge hover:bg-surface-muted disabled:opacity-50
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
          Cancelar
        </button>
        <button type="button" data-action="confirm-result" [disabled]="saving() || !answer()" (click)="confirm()"
          class="press press-soft w-full lg:w-auto min-h-12 px-5 rounded-xl text-base font-semibold bg-primary-500 text-white
                 hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
          {{ saving() ? 'Salvando…' : 'Salvar resposta' }}
        </button>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class FineAppealResultSheet {
  private readonly appeals = inject(FineAppealsService);
  private readonly writes = new RecordWrites();
  private readonly notifications = inject(NotificationService);
  protected readonly next = inject(UiNext).on;

  readonly fine = input.required<Fine>();
  readonly appeal = input.required<FineAppeal>();

  readonly decided = output<Fine>();
  readonly closed = output<void>();

  private readonly sheet = viewChild(BottomSheet);
  /** Deferido tira a despesa da multa: o servidor pede quem pode mexer em gastos. */
  private readonly expenses = recordRights('EXPENSES');
  protected readonly options = computed(() =>
    OPTIONS.map((o) =>
      o.value === 'ACCEPTED' && !this.expenses.change()
        ? { ...o, blocked: true, detail: 'Quem pode mexer em gastos registra essa resposta.' }
        : { ...o, blocked: false },
    ),
  );
  protected readonly field = APPEAL_FIELD_CLASS;
  protected readonly today = todayInBusinessTz();
  protected readonly title = computed(() => appealTitle(this.appeal()));
  protected readonly answer = signal<Answer | null>(null);
  protected readonly resultDate = signal(this.today);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  /** As mesmas opções, no formato da peça compartilhada. */
  protected readonly choices = computed(() =>
    this.options().map((o) => ({
      value: o.value,
      label: o.label,
      hint: o.detail,
      disabled: o.blocked || this.saving(),
    })),
  );

  protected choose(value: readonly string[]): void {
    this.answer.set(OPTIONS.find((o) => o.value === value[0])?.value ?? null);
  }

  protected close(): void {
    if (this.saving()) return;
    this.sheet()?.requestClose();
  }

  protected confirm(): void {
    const result = this.answer();
    if (!result || this.saving()) return;
    const resultDate = this.resultDate();
    if (!resultDate) {
      this.error.set('Informe a data da resposta.');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const words = { maybe: 'A resposta pode ter sido salva.', refused: 'Não foi possível salvar a resposta.' };
    const sent$ = this.appeals.decide(this.fine().id, this.appeal().id, { result, resultDate });
    sent$.pipe(this.writes.answer(fineName(this.fine()), words)).subscribe({
      next: (updated) => {
        // `saving` fica até a folha sair: um segundo toque mandaria outra resposta.
        this.notifications.success(result === 'ACCEPTED' ? 'Recurso deferido.' : 'Recurso indeferido.');
        this.decided.emit(updated);
        this.sheet()?.requestClose(true);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(this.writes.failure(err, words));
      },
    });
  }
}
