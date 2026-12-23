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

import { Button } from '../../../../components/core/button/button';
import { Icon } from '../../../../components/core/icon/icon';
import { KvList } from '../../../../components/core/kv-list/kv-list';
import { PageCard } from '../../../../components/core/page-card/page-card';
import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import { createProgress } from '../../../../components/core/step-progress/progress';
import { StepProgress } from '../../../../components/core/step-progress/step-progress';
import { StickyActionBar } from '../../../../components/core/sticky-action-bar/sticky-action-bar';
import { joinPt } from '../../../../components/lists/data-list/data-list-fit';
import { VehicleThumb } from '../../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { formatPlate, formatVehicleLabel } from '../../../../utils/display-format';

/** Os campos do formulário, na ordem em que o painel os distribui. */
export interface VehicleFormParts {
  readonly plate: TemplateRef<unknown>;
  readonly type: TemplateRef<unknown>;
  readonly catalog: TemplateRef<unknown>;
  readonly years: TemplateRef<unknown>;
  readonly color: TemplateRef<unknown>;
  readonly hodometer: TemplateRef<unknown>;
  readonly drive: TemplateRef<unknown>;
  readonly owner: TemplateRef<unknown>;
  readonly renavam: TemplateRef<unknown>;
  readonly chassis: TemplateRef<unknown>;
  readonly uf: TemplateRef<unknown>;
  readonly licensing: TemplateRef<unknown>;
  /** `null` = quem abriu não cuida de foto nem de documento. */
  readonly files: TemplateRef<unknown> | null;
  readonly purchaseDate: TemplateRef<unknown>;
  readonly price: TemplateRef<unknown>;
  readonly fipe: TemplateRef<unknown>;
  readonly extras: TemplateRef<unknown>;
  readonly more: TemplateRef<unknown>;
  /** "Voltar para o aluguel depois de salvar", quando o que falta é do documento. */
  readonly returnDocs: TemplateRef<unknown>;
}

/** O que trava o salvar, com o nome que a tela dá a cada campo e na ordem dela. */
const BLOCKERS: readonly (readonly [name: string, label: string])[] = [
  ['plate', 'placa'],
  ['type', 'tipo'],
  ['brand', 'marca'],
  ['model', 'modelo'],
  ['yearManufacture', 'ano de fabricação'],
  ['yearModel', 'ano do modelo'],
  ['hodometer', 'hodômetro'],
  ['renavam', 'RENAVAM'],
  ['chassis', 'chassi'],
  ['ownerId', 'proprietário'],
  ['purchasePrice', 'valor pago'],
];

/** Opcionais aqui, pedidos para alugar e para buscar multas. */
const PENDING: readonly (readonly [name: string, label: string])[] = [
  ['renavam', 'RENAVAM'],
  ['chassis', 'chassi'],
  ['plateUf', 'UF'],
];

/** "Placa, marca e modelo". */
function sentence(items: readonly string[]): string {
  const list = joinPt(items);
  return list.charAt(0).toUpperCase() + list.slice(1);
}

const CAR_FIELDS = ['brand', 'model', 'yearManufacture', 'yearModel'];

/**
 * O cadastro e a edição do veículo no visual novo: os cartões na ordem do desenho, a barra de etapas
 * (só no cadastro), o Resumo ao lado no computador e a barra de salvar no celular.
 *
 * Os campos são os MESMOS do visual de hoje: vêm prontos em `parts`, ligados ao formulário de quem
 * usa. Aqui só se arruma o lugar deles e se lê o formulário para dizer o que falta.
 */
@Component({
  selector: 'app-vehicle-form-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    Icon,
    KvList,
    NgTemplateOutlet,
    PageCard,
    StatusChip,
    StepProgress,
    StickyActionBar,
    VehicleThumb,
  ],
  host: {
    // `--field-fill`: Marca, Modelo, datas e listas com o fundo dos outros campos.
    // Travado (vendido) parece travado: os campos nativos vêm de quem usa, sem esse estado.
    class:
      'block space-y-stack [--field-fill:var(--color-surface-muted)] [&_:is(input,select,textarea):disabled]:opacity-60 [&_:is(input,select,textarea):disabled]:cursor-not-allowed',
  },
  templateUrl: './vehicle-form-board.html',
})
export class VehicleFormBoard {
  readonly parts = input.required<VehicleFormParts>();
  readonly form = input.required<FormGroup>();
  readonly editing = input(false);
  /** 1º carro (`?ativacao=1`): só os obrigatórios, sem barra de etapas (o caminho já tem a dele). */
  readonly compact = input(false);
  readonly activation = input(false);
  readonly photoUrl = input<string | null>(null);
  readonly companyName = input('');
  readonly ownerName = input('');
  /** Quantos arquivos de quantos tipos; `null` = não há o que contar. */
  readonly files = input<{ readonly done: number; readonly total: number } | null>(null);
  readonly saving = input(false);
  readonly disabled = input(false);
  readonly lockReason = input<string | null>(null);

  readonly save = output<void>();
  readonly cancelled = output<void>();
  readonly skipped = output<void>();

  /** Conta de novo a cada tecla: controles não são signals. */
  private readonly version = toSignal(
    toObservable(this.form).pipe(
      switchMap((form) => form.events.pipe(startWith(null))),
      map(() => ({})),
    ),
    { initialValue: {} },
  );

  private readonly raw = computed(() => {
    this.version();
    return this.form().getRawValue() as Record<string, string | number | boolean | null>;
  });

  protected text(name: string): string {
    return String(this.raw()[name] ?? '').trim();
  }

  protected readonly missing = computed(() => {
    this.version();
    const form = this.form();
    const labels = BLOCKERS.filter(([name]) => form.get(name)?.invalid).map(([, label]) => label);
    const range = form.hasError('yearModelRange') && !labels.includes('ano do modelo');
    return range ? [...labels, 'ano do modelo'] : labels;
  });

  protected readonly pending = computed(() =>
    PENDING.filter(([name]) => !this.text(name)).map(([, label]) => label),
  );

  private readonly steps = computed(() => {
    this.version();
    const form = this.form();
    const ok = (names: readonly string[]) => names.every((name) => !form.get(name)?.invalid);
    return [
      ok(['plate', 'type']),
      ok(CAR_FIELDS) && !form.hasError('yearModelRange'),
      this.pending().length === 0 && ok(['renavam', 'chassis', 'ownerId']),
    ];
  });

  protected readonly progress = computed(() => createProgress(this.steps()));

  protected readonly marks = computed(() =>
    this.steps().map((done, i) => ({ done, number: i + 1 })),
  );

  protected readonly pendingText = computed(() => {
    const list = sentence(this.pending());
    if (list) return list;
    return this.editing() && !this.lockReason() ? 'Nenhum. Pode alugar e buscar multas.' : 'Nenhum';
  });

  protected readonly missingText = computed(() => sentence(this.missing()));

  protected readonly plate = computed(() => (this.text('plate') ? formatPlate(this.text('plate')) : ''));
  protected readonly car = computed(() =>
    this.text('brand') || this.text('model')
      ? formatVehicleLabel(this.text('brand'), this.text('model'))
      : '',
  );
  protected readonly year = computed(() =>
    [...new Set([this.text('yearManufacture'), this.text('yearModel')].filter(Boolean))].join(' / '),
  );
  protected readonly owner = computed(() =>
    this.raw()['documentOwnerIsCompany']
      ? this.companyName() || 'Minha empresa'
      : this.ownerName() || 'Outra pessoa ou empresa',
  );

  protected readonly picture = computed(() => ({
    photoUrl: this.photoUrl(),
    type: this.text('type') === 'MOTORCYCLE' ? ('MOTORCYCLE' as const) : ('CAR' as const),
    model: this.text('model'),
    color: this.text('color'),
  }));

  protected readonly saveLabel = computed(() =>
    this.editing() ? 'Salvar alterações' : 'Cadastrar veículo',
  );
  protected readonly barLabel = computed(() => {
    if (this.saving()) return 'Salvando…';
    return this.editing() ? 'Salvar' : 'Cadastrar';
  });
}
