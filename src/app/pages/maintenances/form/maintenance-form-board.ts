import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, type TemplateRef, computed, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type { FormGroup } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';

import { FormBoard, type FormNote } from '../../../components/core/form-board/form-board';
import { StepMark } from '../../../components/core/form-board/step-mark';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { PageCard } from '../../../components/core/page-card/page-card';
import { UPLOAD_NOTE } from '../../../components/documents/upload-hold';
import { type FieldsLock, LockedFields } from '../../../components/form-field/locked-fields';
import { BrlPipe, formatBrl } from '../../../pipes/brl.pipe';
import type { MaintenanceStatus } from '../../../types/maintenance.types';
import { fullDate } from '../../../utils/owners-view';
import { MAINTENANCE_STATUS_META } from '../../../utils/status-maps';
import type { MaintenanceCostBreakdown } from '../maintenance-cost';
import { MaintenanceDocumentsCard } from '../maintenance-documents-card';

type Part = TemplateRef<unknown>;

/** Os campos do formulário, na ordem em que o painel os distribui. */
export interface MaintenanceFormParts {
  readonly vehicle: Part;
  readonly status: Part;
  readonly date: Part;
  readonly hodometer: Part;
  readonly type: Part;
  readonly description: Part;
  readonly items: Part;
  readonly labour: Part;
  readonly discount: Part;
  readonly surcharge: Part;
  readonly surchargeNote: Part;
  readonly total: Part;
  readonly paidBy: Part;
  readonly provider: Part;
  readonly invoice: Part;
  readonly documents: Part;
  readonly nextDate: Part;
  readonly nextHodometer: Part;
  readonly notes: Part;
}

/** O que trava o salvar, com o nome que a tela dá a cada campo e na ordem dela. */
const BLOCKERS: readonly (readonly [path: string, label: string])[] = [
  ['vehicleId', 'veículo'],
  ['serviceDate', 'data do serviço'],
  ['hodometerReading', 'hodômetro'],
  ['description', 'descrição'],
  ['items', 'peças'],
  ['labourReais', 'mão de obra'],
  ['discountReais', 'desconto'],
  ['surchargeReais', 'acréscimos'],
  ['nextServiceHodometer', 'hodômetro previsto'],
];

/**
 * O cadastro e a edição da manutenção no visual novo, dentro do `app-form-board`. Os campos são os
 * MESMOS do visual de hoje, prontos em `parts`; aqui só se arruma o lugar deles e se lê o formulário
 * para dizer o que falta.
 */
@Component({
  selector: 'app-maintenance-form-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrlPipe, FormBoard, KvList, LockedFields, MaintenanceDocumentsCard, NgTemplateOutlet, PageCard, StepMark],
  host: { class: 'block' },
  template: `
    @let p = parts();
    @let sum = cost();
    <app-form-board [steps]="creating() ? cards() : []" [missing]="missing()" [missingLabel]="creating() && !saved() ? 'Falta para cadastrar' : 'Falta para salvar'"
      [notes]="waiting()" [ready]="uploading() ? waiting()[0] : { label: 'Custo total', text: total() }" [saveLabel]="saveLabel()" [barLabel]="creating() && !saved() ? 'Cadastrar' : 'Salvar'"
      [saving]="saving()" (save)="save.emit()" (cancelled)="cancelled.emit()">
      <app-page-card title="Veículo e data" data-card="vehicle">
        <app-step-mark cardIcon [step]="1" [done]="cards()[0]" />
        <p cardActions class="text-sm text-fg-subtle">
          <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span> obrigatório
        </p>
        <div class="@container p-4 sm:p-6">
          <div class="grid items-start gap-5 @lg:grid-cols-2">
            <div class="min-w-0 @lg:col-span-2"><ng-container [ngTemplateOutlet]="p.vehicle" /></div>
            @if (!serviceLock()) {
              <div class="min-w-0 @lg:col-span-2"><ng-container [ngTemplateOutlet]="p.status" /></div>
              <ng-container [ngTemplateOutlet]="p.date" />
              <ng-container [ngTemplateOutlet]="p.hodometer" />
            }
          </div>
        </div>
      </app-page-card>

      <app-page-card [title]="done() ? 'O que foi feito' : 'O que vai ser feito'" data-card="work">
        <app-step-mark cardIcon [step]="2" [done]="cards()[1]" />
        <div class="@container p-4 sm:p-6">
          @if (serviceLock(); as lock) {
            <app-locked-fields [rows]="lock.rows" [why]="lock.why" />
          } @else {
            <div class="grid items-start gap-5 @lg:grid-cols-2">
              <ng-container [ngTemplateOutlet]="p.type" />
              <ng-container [ngTemplateOutlet]="p.description" />
            </div>
          }
        </div>
      </app-page-card>

      @if (!costLock()) {
      <app-page-card title="Peças" data-card="items">
        <span cardActions class="text-base whitespace-nowrap text-fg tabular-nums">{{ sum.itemsCents | brl }}</span>
        <div class="@container p-4 sm:p-6">
          <p class="-mt-3 mb-5 text-sm text-fg-muted">Só mão de obra? Pode deixar sem peça.</p>
          <ng-container [ngTemplateOutlet]="p.items" />
        </div>
      </app-page-card>
      }

      <app-page-card title="Valores" data-card="values">
        <app-step-mark cardIcon [step]="3" [done]="cards()[2]" />
        <div class="@container p-4 sm:p-6">
          @if (costLock(); as lock) {
            <app-locked-fields [rows]="lock.rows" [why]="lock.why" />
          } @else {
          <div class="grid items-start gap-5 @lg:grid-cols-3">
            <ng-container [ngTemplateOutlet]="p.labour" />
            <ng-container [ngTemplateOutlet]="p.discount" />
            <ng-container [ngTemplateOutlet]="p.surcharge" />
            <div class="@lg:col-span-3"><ng-container [ngTemplateOutlet]="p.surchargeNote" /></div>
          </div>
          <div class="mt-3"><ng-container [ngTemplateOutlet]="p.total" /></div>
          }
        </div>
      </app-page-card>

      @if (!costLock()) {
        <app-page-card [title]="text('status') === 'SCHEDULED' ? 'Quem vai pagar?' : 'Quem pagou?'" data-card="paid-by">
          <div class="p-4 pt-0! sm:p-6"><ng-container [ngTemplateOutlet]="p.paidBy" /></div>
        </app-page-card>
      }

      @if (!serviceLock()) {
      <app-page-card title="Oficina" data-card="provider">
        <div class="@container p-4 sm:p-6">
          <div class="grid items-start gap-5 @lg:grid-cols-2">
            <ng-container [ngTemplateOutlet]="p.provider" />
            <ng-container [ngTemplateOutlet]="p.invoice" />
          </div>
        </div>
      </app-page-card>
      }

      @if (savedId(); as id) {
        <app-maintenance-documents-card title="Comprovantes" [maintenanceId]="id" [inert]="saving()" (uploadingChange)="uploadingChange.emit($event)" />
      } @else {
        <app-page-card title="Comprovantes" data-card="documents">
          <ng-container [ngTemplateOutlet]="p.documents" />
        </app-page-card>
      }

      @if (!serviceLock()) {
      <app-page-card title="Próxima manutenção" data-card="next">
        <div class="@container p-4 sm:p-6">
          <p class="-mt-3 mb-5 text-sm text-fg-muted">Opcional. Avisamos quando chegar perto.</p>
          <div class="grid items-start gap-5 @lg:grid-cols-2">
            <ng-container [ngTemplateOutlet]="p.nextDate" />
            <ng-container [ngTemplateOutlet]="p.nextHodometer" />
          </div>
        </div>
      </app-page-card>

      <app-page-card title="Observações" data-card="notes">
        <div class="p-4 sm:p-6"><ng-container [ngTemplateOutlet]="p.notes" /></div>
      </app-page-card>
      }

      <dl summary appKvList flush dense>
        <div><dt>Carro</dt><dd class="whitespace-nowrap">{{ plate() || 'Falta' }}</dd></div>
        @if (creating()) {
          <div><dt>Quando</dt><dd>{{ day() || 'Falta' }}</dd></div>
          <div><dt>Situação</dt><dd>{{ status() }}</dd></div>
        }
        <div><dt>Peças</dt><dd class="whitespace-nowrap">{{ sum.itemsCents | brl }}</dd></div>
        <div><dt>Mão de obra</dt><dd class="whitespace-nowrap">{{ sum.labourCents | brl }}</dd></div>
        @if (sum.surchargeCents) {
          <div><dt>Acréscimos</dt><dd class="whitespace-nowrap">{{ sum.surchargeCents | brl }}</dd></div>
        }
        @if (sum.discountCents) {
          <div><dt>Desconto</dt><dd class="whitespace-nowrap">- {{ sum.discountCents | brl }}</dd></div>
        }
        <div><dt class="font-medium! text-fg!">Total</dt><dd class="font-medium! whitespace-nowrap">{{ total() }}</dd></div>
      </dl>
    </app-form-board>
  `,
})
export class MaintenanceFormBoard {
  readonly parts = input.required<MaintenanceFormParts>();
  readonly form = input.required<FormGroup>();
  readonly cost = input.required<MaintenanceCostBreakdown>();
  /** What the access of the person does not change, read as text in the place of the fields. */
  readonly costLock = input<FieldsLock | null>(null);
  readonly serviceLock = input<FieldsLock | null>(null);
  /** Os três cartões com campo obrigatório, prontos ou não. */
  readonly cards = input.required<readonly boolean[]>();
  /** A rota é a do cadastro. Continua valendo depois de salvar com um arquivo por enviar. */
  readonly creating = input(true);
  /** O cadastro já existe no servidor e só faltou um arquivo: o botão passa a dizer Salvar. */
  readonly saved = input(false);
  /** Aberta como edição: os comprovantes são os que já estão no servidor. */
  readonly savedId = input<string | null>(null);
  readonly plate = input('');
  readonly saveLabel = input.required<string>();
  readonly saving = input(false);
  /** Um comprovante subindo segura o salvar, porque sair da tela o interrompe. */
  readonly uploading = input(false);
  readonly uploadingChange = output<boolean>();

  readonly save = output<void>();
  readonly cancelled = output<void>();

  /** Lê de novo a cada tecla: controles não são signals. */
  private readonly version = toSignal(
    toObservable(this.form).pipe(
      switchMap((form) => form.events.pipe(startWith(null))),
      map(() => ({})),
    ),
    { initialValue: {} },
  );

  protected text(path: string): string {
    this.version();
    return String(this.form().get(path)?.value ?? '').trim();
  }

  protected readonly missing = computed(() => {
    this.version();
    const fields = BLOCKERS.filter(([path]) => this.form().get(path)?.invalid).map(([, label]) => label);
    // O servidor não aceita manutenção sem custo, nem só agendada: falta desde que a tela abre.
    return this.cost().totalCents > 0 ? fields : [...fields, 'custo'];
  });

  protected readonly waiting = computed<FormNote[]>(() =>
    this.uploading() ? [UPLOAD_NOTE] : [],
  );

  protected readonly total = computed(() => formatBrl(this.cost().totalCents));
  protected readonly day = computed(() => {
    const iso = this.text('serviceDate');
    return iso ? fullDate(iso) : '';
  });
  protected readonly status = computed(
    () => MAINTENANCE_STATUS_META[this.text('status') as MaintenanceStatus]?.label ?? '',
  );
  protected readonly done = computed(() => this.text('status') === 'DONE');
}
