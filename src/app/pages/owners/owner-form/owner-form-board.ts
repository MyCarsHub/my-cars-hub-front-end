import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  type TemplateRef,
  computed,
  input,
  output,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type { FormGroup } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';

import { FormBoard, type FormNote } from '../../../components/core/form-board/form-board';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { PageCard } from '../../../components/core/page-card/page-card';
import { formatBRL } from '../../../types/dashboard.types';
import type { Owner, PayoutFrequency } from '../../../types/owner.types';
import { normalizeDocument } from '../../../utils/document-mask';
import {
  feeLabel,
  feeTypeForSave,
  payoutFrequencyLabel,
  fullDate,
  parsePercent,
} from '../../../utils/owners-view';
import { nationalPhone, phoneToSave } from '../../../utils/phone-mask';
import { isValidCnpj } from '../../../utils/validators/cnpj.validator';
import { isValidCpf } from '../../../utils/validators/cpf.validator';
import { ptBrMoneyCents } from '../../../utils/validators/ptbr-money.validator';

/** Os campos do proprietário, na ordem em que o painel os distribui. */
export interface OwnerFormParts {
  readonly name: TemplateRef<unknown>;
  readonly cpf: TemplateRef<unknown>;
  readonly cnpj: TemplateRef<unknown>;
  readonly phone: TemplateRef<unknown>;
  readonly email: TemplateRef<unknown>;
  readonly address: TemplateRef<unknown>;
  readonly pix: TemplateRef<unknown>;
  readonly frequency: TemplateRef<unknown>;
  readonly feeKind: TemplateRef<unknown>;
  readonly fee: TemplateRef<unknown>;
  readonly administrator: TemplateRef<unknown>;
  readonly consent: TemplateRef<unknown>;
}

const EXAMPLE_CENTS = 100_000;

/**
 * O cadastro e a edição do proprietário no visual novo, dentro do `app-form-board`. Os campos são os
 * MESMOS do visual de hoje, prontos em `parts`. Quem valida ao salvar é o formulário; aqui só se lê
 * o que está escrito para dizer o que falta e dar o exemplo da taxa.
 */
@Component({
  selector: 'app-owner-form-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormBoard, KvList, NgTemplateOutlet, PageCard],
  host: { class: 'block' },
  template: `
    @let p = parts();
    @let o = stored();
    <app-form-board
      [steps]="progress()"
      [summaryTitle]="o?.fullName ?? 'Resumo'"
      [missing]="missing()"
      [notes]="notes()"
      [ready]="ready()"
      [saveLabel]="o ? 'Salvar alterações' : 'Salvar proprietário'"
      [saving]="saving()"
      (save)="save.emit()"
      (cancelled)="cancelled.emit()"
    >
      <app-page-card title="Dados do proprietário">
        <p cardActions class="text-sm text-fg-subtle">
          <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span> obrigatório
        </p>
        <div class="@container p-4 sm:p-6">
          <div class="grid gap-5 @lg:grid-cols-2">
            <div class="@lg:col-span-2"><ng-container [ngTemplateOutlet]="p.name" /></div>
            <ng-container [ngTemplateOutlet]="p.cpf" />
            <ng-container [ngTemplateOutlet]="p.cnpj" />
            <ng-container [ngTemplateOutlet]="p.phone" />
            <ng-container [ngTemplateOutlet]="p.email" />
          </div>
        </div>
      </app-page-card>

      <app-page-card title="Endereço">
        <div class="p-4 sm:p-6">
          <p class="-mt-3 mb-5 text-sm text-pretty text-fg-muted">Opcional. Aparece no contrato quando o carro dele for alugado.</p>
          <ng-container [ngTemplateOutlet]="p.address" />
        </div>
      </app-page-card>

      <app-page-card title="Repasse">
        <div class="space-y-5 p-4 sm:p-6">
          <ng-container [ngTemplateOutlet]="p.pix" />
          <ng-container [ngTemplateOutlet]="p.frequency" />
        </div>
      </app-page-card>

      <app-page-card title="Sua taxa de administração">
        <div class="@container space-y-5 p-4 sm:p-6">
          <ng-container [ngTemplateOutlet]="p.feeKind" />
          <div class="grid gap-5 @lg:grid-cols-2">
            <ng-container [ngTemplateOutlet]="p.fee" />
            @if (example(); as e) {
              <p class="self-center text-base text-pretty text-fg-muted tabular-nums @lg:pt-6" data-fee-example>
                De {{ e.total }} recebidos, você fica com <b class="font-medium text-fg">{{ e.keeps }}</b> e repassa
                <b class="font-medium text-fg">{{ e.pays }}</b>.
              </p>
            }
          </div>
        </div>
      </app-page-card>

      <app-page-card title="Relatório e contrato">
        <div class="space-y-5 p-4 sm:p-6">
          <ng-container [ngTemplateOutlet]="p.administrator" />
          <ng-container [ngTemplateOutlet]="p.consent" />
        </div>
      </app-page-card>

      <dl summary appKvList flush dense>
        @if (o) {
          <div><dt>Carros</dt><dd>{{ o.vehicleCount }}</dd></div>
        } @else {
          <div><dt>Nome</dt><dd>{{ text('fullName') || 'Falta' }}</dd></div>
        }
        <div><dt>Repasse</dt><dd>{{ frequency() }}</dd></div>
        <div><dt>Taxa</dt><dd>{{ fee() ?? 'Falta' }}</dd></div>
        @if (o?.consentAt; as at) {
          <div><dt>Autorização LGPD</dt><dd>{{ fullDate(at) }}</dd></div>
        }
      </dl>
    </app-form-board>
  `,
})
export class OwnerFormBoard {
  readonly parts = input.required<OwnerFormParts>();
  readonly form = input.required<FormGroup>();
  /** O proprietário como o servidor o devolveu, na edição. */
  readonly stored = input<Owner | null>(null);
  readonly removingCnpj = input(false);
  readonly saving = input(false);

  readonly save = output<void>();
  readonly cancelled = output<void>();

  protected readonly fullDate = fullDate;

  /** Conta de novo a cada tecla: controles não são signals. */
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

  private readonly percent = computed(() => this.text('feeKind') === 'PERCENT');
  private readonly feeValue = computed(() =>
    this.percent() ? parsePercent(this.text('fee')) : ptBrMoneyCents(this.text('fee')),
  );
  protected readonly frequency = computed(() => payoutFrequencyLabel(this.text('payoutFrequency') as PayoutFrequency));
  protected readonly fee = computed(() => {
    const value = this.feeValue();
    return value == null
      ? null
      : feeLabel(feeTypeForSave(!this.percent()), value, this.text('payoutFrequency') as PayoutFrequency);
  });

  private readonly document = computed(() => {
    const cpf = normalizeDocument(this.text('cpf'));
    const cnpj = normalizeDocument(this.text('cnpj'));
    if ((cpf && !isValidCpf(cpf)) || (cnpj && !isValidCnpj(cnpj))) return false;
    const o = this.stored();
    return !!(cpf || cnpj || o?.cpfMasked || (o?.cnpjMasked && !this.removingCnpj()));
  });

  /** O que trava o salvar, com o nome que a tela dá a cada campo e na ordem dela. */
  protected readonly missing = computed(() => {
    const phone = phoneToSave(this.text('phone'), this.stored()?.phone);
    return [
      this.text('fullName') ? '' : 'nome',
      this.document() ? '' : 'CPF ou CNPJ',
      phone && (phone === this.stored()?.phone || nationalPhone(phone)) ? '' : 'telefone',
      this.text('pixKey') || this.stored()?.pixKeyMasked ? '' : 'chave Pix',
      this.feeValue() == null ? 'taxa' : '',
      this.text('consent') === 'true' ? '' : 'autorização do proprietário',
    ].filter(Boolean);
  });

  /** Dados, e o acerto (Pix, taxa e autorização). A edição não tem barra de etapas. */
  protected readonly progress = computed(() => {
    if (this.stored()) return [];
    const missing = this.missing();
    const data = ['nome', 'CPF ou CNPJ', 'telefone'];
    return [!missing.some((m) => data.includes(m)), !missing.some((m) => !data.includes(m))];
  });

  protected readonly notes = computed<FormNote[]>(() =>
    this.stored() ? [] : [{ label: 'Depois de salvar', text: 'Vincule os carros dele na página de cada veículo' }],
  );

  protected readonly ready = computed<FormNote>(() => {
    const fee = this.percent() ? `${this.text('fee')}%` : 'valor fixo';
    return { label: 'Repasse', text: `${this.frequency()}, ${fee}` };
  });

  protected readonly example = computed(() => {
    const value = this.feeValue();
    if (!this.percent() || value == null) return null;
    const keeps = Math.round((EXAMPLE_CENTS * value) / 10_000);
    return { total: formatBRL(EXAMPLE_CENTS), keeps: formatBRL(keeps), pays: formatBRL(EXAMPLE_CENTS - keeps) };
  });
}
