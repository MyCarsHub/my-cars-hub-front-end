import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Observable, of, switchMap, tap } from 'rxjs';

import { ApiErrorService } from '../../services/api-error.service';
import { OwnerReimbursementsService } from '../../services/owner-reimbursements.service';
import { UiNext } from '../../services/ui-next.service';
import { Reimbursement, ReimbursementKind } from '../../types/owner-period.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { applyPtBrMoneyMask } from '../../utils/ptbr-money-mask';
import { mediaQuerySignal } from '../../utils/viewport';
import {
  REIMBURSEMENT_KINDS,
  REIMBURSEMENT_LIMITS,
  ReimbursementDraft,
  ReimbursementErrors,
  ReimbursementField,
  draftFrom,
  emptyDraft,
  toReimbursementRequest,
  validateReimbursement,
} from '../../utils/reimbursements';
import { AlertBanner } from '../alert-banner/alert-banner';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { Button } from '../core/button/button';
import { DayChoice } from '../day-choice/day-choice';
import { FilterChipGroup } from '../filter-chip-group/filter-chip-group';
import { FieldBox } from '../form-field/field-box';
import { FieldControl, FormField } from '../form-field/form-field';
import { AmountBox } from './amount-box';
import { AttachmentPicker } from './attachment-picker';

/** O que a folha precisa de um reembolso para editá-lo (o extrato não traz `rentalId`). */
export type EditableReimbursement = Pick<
  Reimbursement,
  'id' | 'vehicleId' | 'kind' | 'occurredAt' | 'description' | 'plaza' | 'provider' | 'amountCents' | 'hasAttachment'
>;

export interface ReimbursementVehicleOption {
  id: string;
  label: string;
}

/**
 * Novo reembolso ou edição (pedágio, combustível…), na folha inferior. Usada no veículo e no
 * extrato do proprietário. Período já repassado é recusado pelo back; a mensagem dele aparece
 * aqui mesmo, no topo do formulário.
 */
@Component({
  selector: 'app-reimbursement-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    AmountBox,
    AttachmentPicker,
    BottomSheet,
    Button,
    DayChoice,
    FieldBox,
    FieldControl,
    FilterChipGroup,
    FormField,
    NgTemplateOutlet,
  ],
  template: `
    @if (next()) {
    <app-bottom-sheet
      [title]="editing() ? 'Editar reembolso' : 'Novo reembolso'"
      subtitle="Soma ao repasse do proprietário, sem taxa."
      [busy]="busy()"
      [quietScroll]="true"
      [size]="wide() ? 'wide' : 'md'"
      (closed)="closed.emit()"
    >
      <form
        id="reimbursement-form"
        class="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:gap-x-8"
        novalidate
        (submit)="save($event)"
      >
        <div class="flex flex-col gap-5">
          <app-amount-box
            label="Valor"
            [amount]="draft().amount"
            (amountChange)="set('amount', $event)"
            [error]="shown().amount ?? null"
          />
          <div>
            <p class="mb-1.5 text-sm font-medium text-fg-soft" id="rb-kind">Tipo</p>
            <app-filter-chip-group
              ariaLabelledby="rb-kind"
              [options]="kinds"
              [value]="draft().kind"
              (selectionChange)="pickKind($event)"
            />
          </div>
          @if (vehicles().length > 1 && !editing()) {
            <app-form-field label="Carro" [required]="true" describedByExtra="rb-vehicle-error">
              <app-field-box select>
                <select
                  appFieldControl
                  data-rb-vehicle
                  [class]="field"
                  [value]="draft().vehicleId"
                  (change)="onField('vehicleId', $event)"
                >
                  <option value="" disabled [selected]="!draft().vehicleId">Escolha o carro</option>
                  @for (v of vehicles(); track v.id) {
                    <option [value]="v.id" [selected]="v.id === draft().vehicleId">{{ v.label }}</option>
                  }
                </select>
              </app-field-box>
              <p id="rb-vehicle-error" class="mt-1 text-sm text-danger-note empty:hidden" aria-live="polite">{{ shown().vehicleId }}</p>
            </app-form-field>
          }
          <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-3">
            <app-form-field [label]="draft().kind === 'TOLL' ? 'Praça' : 'Local'">
              <input
                appFieldControl
                data-rb-plaza
                autocomplete="off"
                [class]="field"
                [attr.maxlength]="limits.plaza"
                [value]="draft().plaza"
                (input)="onField('plaza', $event)"
                [placeholder]="draft().kind === 'TOLL' ? 'Ex.: Itapevi' : 'Opcional'"
              />
            </app-form-field>
            <app-form-field [label]="draft().kind === 'TOLL' ? 'Concessionária' : 'Fornecedor'">
              <input
                appFieldControl
                data-rb-provider
                autocomplete="off"
                [class]="field"
                [attr.maxlength]="limits.provider"
                [value]="draft().provider"
                (input)="onField('provider', $event)"
                [placeholder]="draft().kind === 'TOLL' ? 'Ex.: CCR ViaOeste' : 'Opcional'"
              />
            </app-form-field>
          </div>
          <app-form-field label="Descrição (opcional)">
            <input
              appFieldControl
              data-rb-description
              autocomplete="off"
              [class]="field"
              [attr.maxlength]="limits.description"
              [value]="draft().description"
              (input)="onField('description', $event)"
              placeholder="Ex.: tag do carro, motorista Carlos"
            />
          </app-form-field>
        </div>
        <div class="flex flex-col gap-5">
          <app-day-choice
            label="Data"
            [required]="true"
            [value]="draft().date"
            (valueChange)="set('date', $event)"
            [max]="today"
            [error]="shown().date ?? null"
          />
          <app-form-field label="Hora (opcional)" describedByExtra="rb-time-error">
            <input
              appFieldControl
              type="time"
              data-rb-time
              [class]="field"
              [value]="draft().time"
              (input)="onField('time', $event)"
            />
            <p id="rb-time-error" class="mt-1 text-sm text-danger-note empty:hidden" aria-live="polite">{{ shown().time }}</p>
          </app-form-field>
          <app-attachment-picker
            label="Comprovante"
            hint="Opcional. PDF ou foto, até 20 MB"
            [current]="!!reimbursement()?.hasAttachment"
            (picked)="file.set($event)"
          />
          @if (wide()) { <div class="mt-auto"><ng-container [ngTemplateOutlet]="actions" /></div> }
        </div>
      </form>
      @if (!wide()) {
        <div sheetFooter class="pt-3"><ng-container [ngTemplateOutlet]="actions" /></div>
      }
    </app-bottom-sheet>

    <ng-template #actions>
      <div class="flex flex-col gap-3">
        @if (serverError(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        <button type="submit" appButton full form="reimbursement-form" data-rb-save [phase]="busy() ? 'busy' : 'idle'">
          {{ editing() ? 'Salvar' : 'Adicionar reembolso' }}
        </button>
      </div>
    </ng-template>
    } @else {
    <app-bottom-sheet
      [title]="editing() ? 'Editar reembolso' : 'Novo reembolso'"
      subtitle="Soma ao repasse do proprietário, sem taxa."
      [busy]="busy()"
      (closed)="closed.emit()"
    >
      <form id="reimbursement-form" class="flex flex-col gap-5" novalidate (submit)="save($event)">
        @if (serverError(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }

        @if (vehicles().length > 1 && !editing()) {
          <div class="flex flex-col gap-1.5">
            <label for="rb-vehicle" class="text-sm font-medium text-fg-soft">Carro</label>
            <select
              id="rb-vehicle"
              data-rb-vehicle
              [value]="draft().vehicleId"
              (change)="onField('vehicleId', $event)"
              [attr.aria-invalid]="!!shown().vehicleId"
              class="w-full min-h-12 px-3 text-base border border-edge-field rounded-xl bg-surface text-fg
                     focus:outline-none focus:ring-2 focus:ring-primary-400"
            >
              <option value="" disabled>Escolha o carro</option>
              @for (v of vehicles(); track v.id) {
                <option [value]="v.id" [selected]="v.id === draft().vehicleId">{{ v.label }}</option>
              }
            </select>
            @if (shown().vehicleId; as e) { <p class="text-xs text-red-700 dark:text-red-300">{{ e }}</p> }
          </div>
        }

        <fieldset class="flex flex-col gap-2">
          <legend class="text-sm font-medium text-fg-soft mb-2">Tipo</legend>
          <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo">
            @for (k of kinds; track k.value) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="draft().kind === k.value"
                [attr.data-rb-kind]="k.value"
                (click)="pickKind(k.value)"
                class="press min-h-11 px-4 rounded-full text-sm font-semibold transition-colors duration-150
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                [class]="draft().kind === k.value ? 'bg-fg text-surface' : 'bg-surface-sunken dark:bg-canvas text-fg-soft hover:text-fg'"
              >{{ k.label }}</button>
            }
          </div>
        </fieldset>

        <div class="grid grid-cols-[1fr_7.5rem] gap-3">
          <div class="flex flex-col gap-1.5 min-w-0">
            <label for="rb-date" class="text-sm font-medium text-fg-soft">Data</label>
            <input
              id="rb-date"
              type="date"
              data-rb-date
              [value]="draft().date"
              [max]="today"
              (input)="onField('date', $event)"
              [attr.aria-invalid]="!!shown().date"
              class="w-full min-h-12 px-3 text-base border border-edge-field rounded-xl bg-surface text-fg
                     focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
            @if (shown().date; as e) { <p class="text-xs text-red-700 dark:text-red-300" data-rb-error="date">{{ e }}</p> }
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="rb-time" class="text-sm font-medium text-fg-soft">Hora</label>
            <input
              id="rb-time"
              type="time"
              data-rb-time
              [value]="draft().time"
              (input)="onField('time', $event)"
              [attr.aria-invalid]="!!shown().time"
              class="w-full min-h-12 px-3 text-base border border-edge-field rounded-xl bg-surface text-fg
                     focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
            @if (shown().time; as e) { <p class="text-xs text-red-700 dark:text-red-300">{{ e }}</p> }
          </div>
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="rb-amount" class="text-sm font-medium text-fg-soft">Valor</label>
          <div class="relative">
            <span class="absolute inset-y-0 left-3 flex items-center text-base text-fg-subtle" aria-hidden="true">R$</span>
            <input
              id="rb-amount"
              data-rb-amount
              inputmode="decimal"
              autocomplete="off"
              placeholder="0,00"
              [value]="draft().amount"
              (input)="onAmount($event)"
              [attr.aria-invalid]="!!shown().amount"
              [attr.aria-describedby]="shown().amount ? 'rb-amount-error' : null"
              class="w-full min-h-12 pl-10 pr-3 text-base tabular-nums border border-edge-field rounded-xl bg-surface text-fg
                     focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
          </div>
          @if (shown().amount; as e) {
            <p id="rb-amount-error" class="text-xs text-red-700 dark:text-red-300" data-rb-error="amount">{{ e }}</p>
          }
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="flex flex-col gap-1.5">
            <label for="rb-plaza" class="text-sm font-medium text-fg-soft">{{ draft().kind === 'TOLL' ? 'Praça' : 'Local' }}</label>
            <input
              id="rb-plaza"
              data-rb-plaza
              autocomplete="off"
              [attr.maxlength]="limits.plaza"
              [value]="draft().plaza"
              (input)="onField('plaza', $event)"
              [placeholder]="draft().kind === 'TOLL' ? 'Ex.: Itapevi' : 'Opcional'"
              class="w-full min-h-12 px-3 text-base border border-edge-field rounded-xl bg-surface text-fg
                     focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="rb-provider" class="text-sm font-medium text-fg-soft">{{ draft().kind === 'TOLL' ? 'Concessionária' : 'Fornecedor' }}</label>
            <input
              id="rb-provider"
              data-rb-provider
              autocomplete="off"
              [attr.maxlength]="limits.provider"
              [value]="draft().provider"
              (input)="onField('provider', $event)"
              [placeholder]="draft().kind === 'TOLL' ? 'Ex.: CCR ViaOeste' : 'Opcional'"
              class="w-full min-h-12 px-3 text-base border border-edge-field rounded-xl bg-surface text-fg
                     focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
          </div>
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="rb-description" class="text-sm font-medium text-fg-soft">Descrição <span class="font-normal text-fg-subtle">(opcional)</span></label>
          <input
            id="rb-description"
            data-rb-description
            autocomplete="off"
            [attr.maxlength]="limits.description"
            [value]="draft().description"
            (input)="onField('description', $event)"
            placeholder="Ex.: tag do carro, motorista Carlos"
            class="w-full min-h-12 px-3 text-base border border-edge-field rounded-xl bg-surface text-fg
                   focus:outline-none focus:ring-2 focus:ring-primary-400"
          />
        </div>

        <app-attachment-picker
          label="Comprovante (opcional)"
          [current]="!!reimbursement()?.hasAttachment"
          (picked)="file.set($event)"
        />
      </form>

      <div sheetFooter class="flex flex-col-reverse lg:flex-row lg:justify-end gap-2 lg:gap-3">
        <button
          type="button"
          (click)="sheet().requestClose()"
          [disabled]="busy()"
          class="press w-full lg:w-auto min-h-12 px-5 rounded-xl text-sm font-semibold text-fg-soft bg-surface-sunken dark:bg-canvas
                 hover:text-fg disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >Cancelar</button>
        <button
          type="submit"
          form="reimbursement-form"
          data-rb-save
          [disabled]="busy()"
          class="press w-full lg:w-auto min-h-12 px-6 rounded-xl text-sm font-semibold text-white bg-primary-500 hover:bg-primary-600
                 shadow-sm disabled:opacity-60 transition-colors duration-150
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
        >{{ busy() ? 'Salvando…' : editing() ? 'Salvar' : 'Adicionar reembolso' }}</button>
      </div>
    </app-bottom-sheet>
    }
  `,
})
export class ReimbursementSheet implements OnInit {
  protected readonly next = inject(UiNext).on;
  protected readonly wide = mediaQuerySignal('(min-width: 64rem)');
  protected readonly field =
    'w-full border bg-surface px-4 text-fg focus:outline-none focus:ring-2 focus:ring-primary-400';
  private readonly service = inject(OwnerReimbursementsService);
  private readonly apiErrors = inject(ApiErrorService);

  /** Carros do proprietário (no extrato) ou só o do veículo. */
  readonly vehicles = input.required<readonly ReimbursementVehicleOption[]>();
  readonly reimbursement = input<EditableReimbursement | null>(null);
  /** Dia sugerido para o novo (ex.: o fim do período aberto no extrato). */
  readonly suggestedDate = input<string | null>(null);
  readonly saved = output<Reimbursement>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly kinds = REIMBURSEMENT_KINDS;
  protected readonly limits = REIMBURSEMENT_LIMITS;
  protected readonly today = todayInBusinessTz();

  protected readonly draft = signal<ReimbursementDraft>(emptyDraft('', this.today));
  protected readonly file = signal<File | null>(null);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly serverError = signal<string | null>(null);
  /** Gravado, mas o anexo falhou: tentar de novo atualiza, não cria outro. */
  private readonly persisted = signal<Reimbursement | null>(null);

  protected readonly editing = computed(() => this.reimbursement() !== null);
  protected readonly errors = computed<ReimbursementErrors>(() =>
    validateReimbursement(this.draft(), this.today),
  );
  /** Erros aparecem depois da primeira tentativa de salvar, não enquanto se digita. */
  protected readonly shown = computed<ReimbursementErrors>(() =>
    this.submitted() ? this.errors() : {},
  );

  ngOnInit(): void {
    const r = this.reimbursement();
    if (r) {
      this.draft.set(draftFrom(r));
      return;
    }
    const only = this.vehicles().length === 1 ? this.vehicles()[0].id : '';
    const suggested = this.suggestedDate();
    const day = suggested && suggested < this.today ? suggested : this.today;
    this.draft.set(emptyDraft(only, day));
  }

  protected set(field: ReimbursementField, value: string): void {
    this.draft.update((d) => ({ ...d, [field]: value }));
  }

  protected onField(field: ReimbursementField, event: Event): void {
    this.set(field, (event.target as HTMLInputElement | HTMLSelectElement).value);
  }

  protected pickKind(kind: ReimbursementKind): void {
    this.draft.update((d) => ({ ...d, kind }));
  }

  protected onAmount(event: Event): void {
    const masked = applyPtBrMoneyMask(event, this.draft().amount);
    this.set('amount', masked.value);
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    this.submitted.set(true);
    if (Object.keys(this.errors()).length > 0) return;
    this.busy.set(true);
    this.serverError.set(null);
    const body = toReimbursementRequest(this.draft());
    const existing = this.persisted() ?? this.reimbursement();
    const write$: Observable<Reimbursement> = existing
      ? this.service.update(existing.id, body)
      : this.service.create(body);
    const file = this.file();
    write$
      .pipe(
        tap((r) => this.persisted.set(r)),
        switchMap((r) => (file ? this.service.attach(r.id, file) : of(r))),
      )
      .subscribe({
        next: (r) => {
          this.busy.set(false);
          this.saved.emit(r);
          this.sheet().requestClose(true);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.serverError.set(
            this.apiErrors.messageFor(err, 'Não foi possível salvar o reembolso.'),
          );
        },
      });
  }
}
