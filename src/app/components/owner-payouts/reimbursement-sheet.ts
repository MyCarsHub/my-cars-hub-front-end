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
import { Reimbursement, ReimbursementKind } from '../../types/owner-period.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { mediaQuerySignal } from '../../utils/viewport';
import {
  ATTACHMENT_HINT,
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
            <app-form-field label="Carro" [required]="true" [error]="shown().vehicleId ?? null">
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
          <app-form-field label="Hora (opcional)" [error]="shown().time ?? null">
            <input
              appFieldControl
              type="time"
              data-rb-time
              [class]="field"
              [value]="draft().time"
              (input)="onField('time', $event)"
            />
          </app-form-field>
          <app-attachment-picker
            label="Comprovante"
            [hint]="'Opcional. ' + attachmentHint"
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
  `,
})
export class ReimbursementSheet implements OnInit {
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
  protected readonly attachmentHint = ATTACHMENT_HINT;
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
