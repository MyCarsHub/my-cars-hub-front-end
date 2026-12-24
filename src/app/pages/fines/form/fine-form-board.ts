import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, type TemplateRef, computed, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type { FormGroup } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';

import { FormBoard, type FormNote } from '../../../components/core/form-board/form-board';
import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { PageCard } from '../../../components/core/page-card/page-card';
import type { Fine, FineSeverity } from '../../../types/fine.types';
import {
  dateTimeLabel,
  fineAgencyText,
  fineProviderBase,
  fineSourceLabel,
  fullDate,
  isAutoFine,
} from '../../../utils/fine-display';
import { defaultPointsForSeverity } from '../../../utils/status-maps';
import { responsibilityLabel } from '../responsibility/fine-responsibility';

/** Os campos do formulário, na ordem em que o painel os distribui. */
export interface FineFormParts {
  readonly vehicle: TemplateRef<unknown>;
  readonly rental: TemplateRef<unknown>;
  readonly driver: TemplateRef<unknown>;
  readonly description: TemplateRef<unknown>;
  readonly code: TemplateRef<unknown>;
  readonly date: TemplateRef<unknown>;
  readonly location: TemplateRef<unknown>;
  readonly amount: TemplateRef<unknown>;
  readonly severity: TemplateRef<unknown>;
  readonly due: TemplateRef<unknown>;
  readonly notes: TemplateRef<unknown>;
  readonly status: TemplateRef<unknown>;
  readonly paid: TemplateRef<unknown>;
}

/** Os obrigatórios, uma etapa cada, com o nome que a tela dá a cada um. */
const REQUIRED: readonly (readonly [path: string, label: string])[] = [
  ['vehicleId', 'veículo'],
  ['infractionDate', 'data e hora'],
  ['description', 'infração'],
  ['severity', 'gravidade'],
  ['amountReais', 'valor'],
];

/**
 * O cadastro e a edição da multa no visual novo, dentro do `app-form-board`. Os campos são os MESMOS
 * do visual de hoje, prontos em `parts`; aqui só se arruma o lugar deles e se lê o formulário para
 * dizer o que falta.
 */
@Component({
  selector: 'app-fine-form-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormBoard, Icon, KvList, ListGroup, ListRow, NgTemplateOutlet, PageCard],
  host: { class: 'block' },
  template: `
    @let p = parts();
    <app-form-board class="[&_[data-form-cancel]]:mt-2! [&_[data-form-cancel]]:bg-surface-strong!" [steps]="stored() ? [] : steps()" [missing]="missing()" [notes]="notes()" [ready]="ready()"
      [saveLabel]="stored() ? 'Salvar alterações' : 'Salvar multa'" [saving]="saving()"
      (save)="save.emit()" (cancelled)="cancelled.emit()">
      @if (stored()) {
        <app-page-card title="Situação">
          <div class="@container p-4 sm:p-6">
            <div class="grid gap-5 @lg:grid-cols-2">
              <div class="@lg:col-span-2"><ng-container [ngTemplateOutlet]="p.status" /></div>
              <ng-container [ngTemplateOutlet]="p.paid" />
            </div>
          </div>
        </app-page-card>
      }

      <app-page-card title="Carro e motorista">
        <p cardActions class="text-sm text-fg-subtle">
          <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span> obrigatório
        </p>
        <div class="@container p-4 sm:p-6">
          <div class="grid items-start gap-5 @lg:grid-cols-2">
            <ng-container [ngTemplateOutlet]="p.vehicle" />
            <ng-container [ngTemplateOutlet]="p.date" />
            <ng-container [ngTemplateOutlet]="p.rental" />
            <ng-container [ngTemplateOutlet]="p.driver" />
          </div>
          <p class="mt-5 text-sm text-pretty text-fg-muted" data-who-pays>{{ whoPays() }}</p>
        </div>
      </app-page-card>

      <app-page-card title="Infração">
        <div class="@container p-4 sm:p-6">
          <div class="grid items-start gap-5 @lg:grid-cols-2">
            <div class="@lg:col-span-2"><ng-container [ngTemplateOutlet]="p.description" /></div>
            <ng-container [ngTemplateOutlet]="p.severity" />
            <ng-container [ngTemplateOutlet]="p.code" />
            <ng-container [ngTemplateOutlet]="p.amount" />
            <ng-container [ngTemplateOutlet]="p.due" />
            <div class="@lg:col-span-2"><ng-container [ngTemplateOutlet]="p.location" /></div>
          </div>
        </div>
      </app-page-card>

      <app-page-card title="Observações">
        <div class="p-4 sm:p-6"><ng-container [ngTemplateOutlet]="p.notes" /></div>
      </app-page-card>

      @if (stored(); as f) {
        <app-list-group heading="Origem">
          <div appListRow data-fine-origin>
            <span class="tile"><app-icon [name]="auto() ? 'search' : 'edit'" [size]="20" /></span>
            <span class="t"><b>{{ source() }}</b><small>{{ origin() }}</small></span>
          </div>
          @for (fact of originFacts(); track fact.label) {
            <div appListRow inset><span class="t"><b>{{ fact.text }}</b><small>{{ fact.label }}</small></span></div>
          }
          @if (auto()) {
            <p class="px-card py-2 text-sm text-pretty text-fg-muted">Os campos vindos do órgão não são editáveis.</p>
          }
        </app-list-group>
      }

      <dl summary appKvList flush dense>
        <div><dt>Veículo</dt><dd class="whitespace-nowrap">{{ plate() || 'Falta' }}</dd></div>
        <div><dt>Motorista</dt><dd>{{ driver() || 'Não informado' }}</dd></div>
        @if (stored()) {
          <div><dt>Valor</dt><dd class="whitespace-nowrap">{{ amount() || 'Falta' }}</dd></div>
          <div><dt>Vencimento</dt><dd>{{ day('dueDate') || 'Não informado' }}</dd></div>
        } @else {
          <div><dt>Infração</dt><dd>{{ day('infractionDate') || 'Falta' }}</dd></div>
          <div><dt>Pontos</dt><dd>{{ points() }}</dd></div>
        }
      </dl>
    </app-form-board>
  `,
})
export class FineFormBoard {
  readonly parts = input.required<FineFormParts>();
  readonly form = input.required<FormGroup>();
  /** A multa como veio do servidor; `null` no cadastro. */
  readonly stored = input<Fine | null>(null);
  readonly plate = input('');
  readonly driver = input('');
  readonly saving = input(false);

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

  private text(path: string): string {
    this.version();
    return String(this.form().get(path)?.value ?? '').trim();
  }

  protected day(path: string): string {
    const value = this.text(path);
    return value ? fullDate(value) : '';
  }

  protected readonly steps = computed(() => {
    this.version();
    return REQUIRED.map(([path]) => this.filled(path) && (path !== 'severity' || this.severitySeen()));
  });
  protected readonly missing = computed(() => {
    this.version();
    return REQUIRED.filter(([path]) => !this.filled(path)).map(([, label]) => label);
  });

  private filled(path: string): boolean {
    return !this.form().get(path)?.invalid;
  }

  /** A gravidade já vem escolhida: a etapa só conta depois que a pessoa passa por ela. */
  private severitySeen(): boolean {
    const severity = this.form().get('severity');
    return !!severity?.touched || !!severity?.dirty || this.filled('amountReais');
  }

  protected readonly amount = computed(() => {
    const text = this.text('amountReais');
    return text ? `R$ ${text}` : '';
  });
  protected readonly points = computed(
    () => this.text('points') || (defaultPointsForSeverity(this.text('severity') as FineSeverity) ?? '—'),
  );
  protected readonly notes = computed<FormNote[]>(() =>
    this.stored() ? [] : [{ label: 'Quem paga', text: 'Você decide depois, na multa' }],
  );
  protected readonly ready = computed<FormNote>(() => ({
    label: this.stored() ? this.amount() : 'Nova multa',
    text: this.plate(),
  }));

  protected readonly whoPays = computed(() => {
    const f = this.stored();
    if (!f) return 'Quem paga você decide depois, na multa.';
    if (f.responsibilityPending) return 'Quem paga: falta decidir. Para escolher, abra a multa.';
    const who = responsibilityLabel(f).toLowerCase();
    return `Quem paga: ${who === 'locadora' ? 'a' : 'o'} ${who}. Para mudar, abra a multa.`;
  });

  protected readonly auto = computed(() => {
    const f = this.stored();
    return !!f && isAutoFine(f);
  });
  protected readonly source = computed(() => {
    const f = this.stored();
    return f ? fineSourceLabel(f) : '';
  });
  protected readonly origin = computed(() => {
    const f = this.stored();
    if (!f) return '';
    if (!this.auto()) return `Cadastrada em ${fullDate(f.createdDate)}`;
    return [`Achada em ${fullDate(f.createdDate)}`, fineProviderBase(f.source)].filter(Boolean).join(', ');
  });
  protected readonly originFacts = computed(() => {
    const f = this.stored();
    if (!f || !this.auto()) return [];
    return [
      { label: 'Órgão', text: fineAgencyText(f.issuingAgency) || 'Não informado' },
      { label: 'Situação no órgão', text: f.externalStatus || 'Não informado' },
      { label: 'Auto de infração', text: f.autoNumber || 'Não informado' },
      { label: 'Conferida de novo', text: f.lastSyncedAt ? dateTimeLabel(f.lastSyncedAt).replace(' · ', ', ') : 'Ainda não' },
    ];
  });
}
