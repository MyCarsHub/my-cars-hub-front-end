import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, type TemplateRef, computed, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type { FormControl, FormGroup } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';

import { SwitchRow } from '../../../components/access-row/switch-row';
import { FormBoard, type FormNote } from '../../../components/core/form-board/form-board';
import { StepMark } from '../../../components/core/form-board/step-mark';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { PageCard } from '../../../components/core/page-card/page-card';
import { MAX_DOCUMENT_LABEL } from '../../../components/documents/document-file-rules';
import { PendingDocumentsBlock } from '../../../components/documents/pending-documents-block';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import { type FieldsLock, LockedFields } from '../../../components/form-field/locked-fields';
import { type OptionCard, OptionGroup } from '../../../components/option-group/option-group';
import { SearchSelect, type SearchSelectOption } from '../../../components/search-select/search-select';
import { LockedVehicle } from '../../../components/vehicles/locked-vehicle/locked-vehicle';
import type { IncidentType } from '../../../types/vehicle-incident.types';
import type { Vehicle, VehicleListItem } from '../../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { incidentMoment } from '../detail/incident-detail-board';
import { IncidentMoneyField } from '../incident-money-field';
import type { IncidentAttachments } from './incident-attachments';
import { IncidentWhenField } from './incident-when-field';

type Part = TemplateRef<unknown>;

/** Os campos que os dois visuais dividem, prontos; o painel só arruma o lugar deles. */
export interface IncidentFormParts {
  readonly driver: Part;
  readonly location: Part;
  readonly description: Part;
  readonly paidBy: Part;
  readonly thirdName: Part;
  readonly thirdDocument: Part;
  readonly thirdPhone: Part;
  readonly thirdPlate: Part;
  readonly notes: Part;
}

const TYPES: readonly { value: IncidentType; label: string }[] = [
  { value: 'COLLISION', label: 'Colisão' },
  { value: 'THEFT', label: 'Roubo ou furto' },
  { value: 'DAMAGE', label: 'Dano ao veículo' },
  { value: 'MECHANICAL_FAILURE', label: 'Falha mecânica' },
  { value: 'OTHER', label: 'Outro' },
];

const FAULT: readonly OptionCard[] = [
  { value: 'UNKNOWN', label: 'Não apurado', hint: 'Ainda não se sabe' },
  { value: 'DRIVER', label: 'Motorista', hint: 'Quem dirigia' },
  { value: 'THIRD_PARTY', label: 'Terceiro', hint: 'A outra parte' },
];

/** O que trava o salvar, com o nome que a tela dá a cada campo e na ordem dela. */
const BLOCKERS: readonly (readonly [path: string, label: string])[] = [
  ['vehicleId', 'veículo'],
  ['occurredAt', 'dia e hora'],
  ['description', 'descrição'],
  ['estimatedCostReais', 'custo estimado'],
  ['deductibleReais', 'franquia'],
];

/** O registro e a edição do sinistro no visual novo, dentro do `app-form-board`. Quem salva é a página. */
@Component({
  selector: 'app-incident-form-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FilterChipGroup, FormBoard, IncidentMoneyField, IncidentWhenField, KvList, LockedFields, LockedVehicle, NgTemplateOutlet, OptionGroup, PageCard,
    PendingDocumentsBlock, SearchSelect, StepMark, SwitchRow,
  ],
  host: { class: 'block' },
  template: `
    @let p = parts();
    <app-form-board [steps]="creating() ? [ok(), ok()] : []" [missing]="missing()" [missingLabel]="creating() && !saved() ? 'Falta para registrar' : 'Falta para salvar'"
      [notes]="later()" [ready]="{ label: type(), text: plate() }" [saveLabel]="creating() && !saved() ? 'Registrar sinistro' : 'Salvar alterações'"
      [barLabel]="creating() && !saved() ? 'Registrar' : 'Salvar'" [saving]="saving()" (save)="save.emit()" (cancelled)="cancelled.emit()">
      <app-page-card title="O que aconteceu" data-card="event">
        <app-step-mark cardIcon [step]="1" [done]="ok()" />
        <p cardActions class="text-sm text-fg-subtle">
          <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span> obrigatório
        </p>
        @if (reportLock(); as lock) {
        <div class="space-y-5 p-4 sm:p-6">
          <app-locked-vehicle [vehicle]="vehicle()" />
          <app-locked-fields [rows]="lock.rows" [why]="lock.why" />
        </div>
        } @else {
        <div class="@container space-y-5 p-4 sm:p-6">
          <div data-field="incidentType">
            <p class="mb-1.5 text-sm font-medium text-fg-soft" id="incident-type-label">Tipo do sinistro
              <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span></p>
            <app-filter-chip-group ariaLabelledby="incident-type-label" [options]="types" [value]="kind()" (selectionChange)="set('incidentType', $event)" />
          </div>
          <div class="grid grid-cols-1 items-start gap-5 @lg:grid-cols-2">
            @if (creating() && !saved()) {
              <app-search-select label="Veículo" [required]="true" placeholder="Selecione o veículo" searchPlaceholder="Buscar pela placa ou modelo"
                [foundWords]="['veículo encontrado', 'veículos encontrados']" emptyText="Nenhum veículo encontrado." testId="incident-vehicle"
                data-control="vehicleId" [options]="cars()" [value]="text('vehicleId')" [error]="noVehicle()"
                (valueChange)="set('vehicleId', $event)" (closed)="control('vehicleId').markAsTouched()" />
            } @else {
              <app-locked-vehicle class="@lg:col-span-2" [vehicle]="vehicle()" />
            }
            <ng-container [ngTemplateOutlet]="p.driver" />
            @if (!creating() || saved()) { <ng-container [ngTemplateOutlet]="p.location" /> }
          </div>
          <div class="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-x-3 gap-y-5 @lg:gap-x-5"
            [class]="creating() && !saved() ? '@lg:grid-cols-3' : '@lg:grid-cols-2'">
            <app-incident-when-field [control]="control('occurredAt')" [max]="latest()" />
            @if (creating() && !saved()) {
              <div class="col-span-2 min-w-0 @lg:col-span-1"><ng-container [ngTemplateOutlet]="p.location" /></div>
            }
          </div>
          <ng-container [ngTemplateOutlet]="p.description" />
        </div>
        }
      </app-page-card>

      @if (creating()) {
        <app-page-card title="Fotos e documentos" data-card="documents">
          <span cardActions class="text-sm whitespace-nowrap text-fg-muted tabular-nums">{{ files().waiting().length }} de 4</span>
          <app-pending-documents-block class="next:[&>div]:pt-0" [slots]="files().slots()" [disabled]="saving()"
            [description]="'PDF, JPG, PNG, WebP ou HEIC, até ' + maxLabel + ' cada. Sobem depois que o sinistro for salvo.'"
            (filePicked)="files().pick($event.kind, $event.file)" (fileRejected)="fileRefused.emit($event)" (fileRemoved)="files().remove($event)" />
        </app-page-card>
      }

      @if (!reportLock()) {
      <app-page-card title="Quem responde" data-card="fault">
        <app-step-mark cardIcon [step]="2" [done]="ok()" />
        <div class="p-4 pt-0! sm:p-6">
          <app-option-group ariaLabel="Quem responde" testId="fault" [options]="faults" [columns]="3" [value]="[text('atFaultParty')]"
            (valueChange)="$event[0] && set('atFaultParty', $event[0])" />
        </div>
      </app-page-card>

      }

      <app-page-card title="Custos" data-card="costs">
        @if (valuesLock(); as lock) {
        <app-locked-fields class="p-4 sm:p-6" [rows]="lock.rows" [why]="lock.why" />
        } @else {
        <div class="@container space-y-5 p-4 sm:p-6">
          <div class="grid items-start gap-5 @lg:grid-cols-2">
            <app-incident-money-field label="Custo estimado" controlId="incident-estimated" hint="Orçamento inicial. O custo real é pedido no fim."
              [value]="money('estimatedCostReais')" (valueChange)="set('estimatedCostReais', $event)" (refused)="refuse('estimatedCostReais', $event)" />
            <app-incident-money-field label="Franquia" controlId="incident-franchise" hint="Em branco, usamos a da apólice ativa do carro."
              [value]="money('deductibleReais')" (valueChange)="set('deductibleReais', $event)" (refused)="refuse('deductibleReais', $event)" />
          </div>
          <ng-container [ngTemplateOutlet]="p.paidBy" />
        </div>
        }
      </app-page-card>

      @if (!reportLock()) {
      <!-- Dado pessoal de terceiro: coletado aqui, visível só no detalhe. -->
      <app-page-card title="Terceiro envolvido" data-card="third">
        <div class="@container p-4 sm:p-6">
          <p class="-mt-3 mb-5 text-sm text-pretty text-fg-muted">Só se houve outra pessoa. Use apenas para o seguro e a apuração.</p>
          <div class="grid items-start gap-5 @lg:grid-cols-2">
            <ng-container [ngTemplateOutlet]="p.thirdName" />
            <ng-container [ngTemplateOutlet]="p.thirdDocument" />
            <ng-container [ngTemplateOutlet]="p.thirdPhone" />
            <ng-container [ngTemplateOutlet]="p.thirdPlate" />
          </div>
        </div>
      </app-page-card>

      @if (creating() && !saved()) {
        <app-page-card title="Tirar o carro de circulação" data-card="out-of-service">
          <div class="p-4 pt-0! sm:p-6">
            <app-switch-row label="Mover para manutenção agora" [hint]="outHint()" [checked]="outOfService()"
              (checkedChange)="set('takeVehicleOutOfService', $event)" />
          </div>
        </app-page-card>
      }

      <app-page-card title="Observações" data-card="notes">
        <div class="p-4 sm:p-6"><ng-container [ngTemplateOutlet]="p.notes" /></div>
      </app-page-card>
      }

      <dl summary appKvList flush dense>
        <div><dt>Tipo</dt><dd>{{ type() }}</dd></div>
        <div><dt>Carro</dt><dd class="whitespace-nowrap">{{ plate() || 'Falta' }}</dd></div>
        <div><dt>Quando</dt><dd>{{ when() || 'Falta' }}</dd></div>
        <div><dt>Motorista</dt><dd>{{ driver() || 'Não informado' }}</dd></div>
      </dl>
    </app-form-board>
  `,
})
export class IncidentFormBoard {
  readonly parts = input.required<IncidentFormParts>();
  readonly form = input.required<FormGroup>();
  readonly files = input.required<IncidentAttachments>();
  /** What the access of the person does not change, read as text in the place of the fields. */
  readonly valuesLock = input<FieldsLock | null>(null);
  readonly reportLock = input<FieldsLock | null>(null);
  readonly vehicles = input<readonly (Vehicle | VehicleListItem)[]>([]);
  /** O último dia que um sinistro pode ter: hoje. */
  readonly latest = input<string | null>(null);
  /** O nome do motorista escolhido, já escrito como nome. */
  readonly driver = input('');
  /** A tela abriu como registro; `saved` = ele já existe e só faltaram anexos. */
  readonly creating = input(true);
  readonly saved = input(false);
  readonly saving = input(false);

  readonly save = output<void>();
  readonly cancelled = output<void>();
  readonly fileRefused = output<string>();

  protected readonly maxLabel = MAX_DOCUMENT_LABEL;
  protected readonly types = TYPES;
  protected readonly faults = FAULT;

  /** Lê de novo a cada tecla: controles não são signals. */
  private readonly version = toSignal(
    toObservable(this.form).pipe(
      switchMap((form) => form.events.pipe(startWith(null))),
      map(() => ({})),
    ),
    { initialValue: {} },
  );

  protected control(path: string): FormControl {
    return this.form().get(path) as FormControl;
  }

  protected text(path: string): string {
    this.version();
    return String(this.control(path).value ?? '');
  }

  protected money(path: string): number | null {
    this.version();
    return (this.control(path).value as number | null) ?? null;
  }

  protected set(path: string, value: unknown): void {
    this.control(path).setValue(value);
    this.control(path).markAsDirty();
  }

  /** Um texto que não é dinheiro trava o salvar; o campo explica como escrever. */
  protected refuse(path: string, yes: boolean): void {
    if (yes) this.control(path).setErrors({ money: true });
    else this.control(path).updateValueAndValidity();
  }

  protected readonly kind = computed(() => this.text('incidentType') as IncidentType);
  protected readonly type = computed(() => TYPES.find((one) => one.value === this.kind())?.label ?? '');
  protected readonly outOfService = computed(() => this.text('takeVehicleOutOfService') === 'true');

  protected readonly cars = computed<SearchSelectOption[]>(() =>
    this.vehicles().map((v) => ({ id: v.id, title: formatPlate(v.plate), subtitle: formatVehicleLabel(v.brand, v.model) })),
  );
  protected readonly vehicle = computed(() => this.vehicles().find((v) => v.id === this.text('vehicleId')) ?? null);
  protected readonly plate = computed(() => formatPlate(this.vehicle()?.plate, { empty: '' }));
  protected readonly noVehicle = computed(() => {
    this.version();
    const c = this.control('vehicleId');
    return (c.touched || c.dirty) && c.invalid ? 'Selecione o veículo do sinistro.' : null;
  });

  protected readonly when = computed(() => {
    const at = this.text('occurredAt');
    return at ? incidentMoment(at).replace(/\/\d{4}/, '') : '';
  });

  protected readonly missing = computed(() => {
    this.version();
    return BLOCKERS.filter(([path]) => this.control(path).invalid).map(([, label]) => label);
  });
  protected readonly ok = computed(() => {
    this.version();
    return ['vehicleId', 'incidentType', 'occurredAt', 'description'].every((path) => !this.control(path).invalid);
  });
  protected readonly later = computed<FormNote[]>(() => {
    if (!this.creating()) return [];
    const has = (kind: string) => this.files().waiting().some((one) => one.kind === kind);
    const left = [has('POLICE_REPORT') ? '' : 'B.O.', has('REPAIR_QUOTE') ? '' : 'orçamento'].filter(Boolean);
    return left.length ? [{ label: 'Pode vir depois', text: left.join(' e ').replace(/^o/, 'O') }] : [];
  });

  protected readonly outHint = computed(() => {
    const base = 'Só funciona com o carro disponível.';
    const car = this.vehicle();
    if (!car || car.status === 'AVAILABLE') return base;
    return `${base} O ${this.plate()} ${car.status === 'RENTED' ? 'está alugado' : 'não está disponível'} e não muda sozinho.`;
  });
}
