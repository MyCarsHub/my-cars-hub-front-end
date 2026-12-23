import { ExpensePaidBy, EXPENSE_PAID_BY_DEFAULT, paidByOrDefault } from '../../types/expense-paid-by.types';
import { PaidByField } from '../../components/paid-by/paid-by-field';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { EMPTY, Observable, catchError, finalize, of, switchMap, tap } from 'rxjs';
import { NgTemplateOutlet } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { BackLink } from '../../components/core/back-link/back-link';
import { FormLoading } from '../../components/core/form-board/form-loading';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { StepProgress } from '../../components/core/step-progress/step-progress';
import { createProgress, progressDone } from '../../components/core/step-progress/progress';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BannerInView } from '../../components/alert-banner/banner-in-view';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { FieldBox } from '../../components/form-field/field-box';
import { FormDate } from '../../components/form-field/form-date';
import { FilterChipGroup } from '../../components/filter-chip-group/filter-chip-group';
import { LockedVehicle } from '../../components/vehicles/locked-vehicle/locked-vehicle';
import { UiNext } from '../../services/ui-next.service';
import { RentalVisit } from '../../services/rental-visit';
import { ownedErrors } from '../../services/http-errors.context';
import { RecordWrites, isAnswerLost } from '../../services/record-write';
import { routeIds } from '../../services/route-ids';
import { injectSameSession } from '../../services/still-here';
import { sendInTurn } from '../../components/documents/send-in-turn';
import { UploadHold } from '../../components/documents/upload-hold';
import { MAINTENANCE_STATUS_META } from '../../utils/status-maps';
import { ApiErrorService } from '../../services/api-error.service';
import { clearServerErrors } from '../../services/api-error';
import { NotificationService } from '../../services/notification.service';
import { MaintenancesService } from '../../services/maintenances.service';
import { VehiclesService } from '../../services/vehicles.service';
import {
  CreateMaintenanceRequest,
  MAINTENANCE_DOCUMENT_KIND_META,
  MAINTENANCE_STATUS_OPTIONS,
  MAINTENANCE_TYPE_OPTIONS,
  Maintenance,
  MaintenanceDocumentKind,
  MaintenanceItemRequest,
  MaintenanceStatus,
  MaintenanceType,
  UpdateMaintenanceRequest,
} from '../../types/maintenance.types';
import { PendingMaintenanceDoc } from './maintenance-document-upload';
import { formatDocumentSize } from '../../components/documents/document-file-rules';
import {
  PendingDocumentsBlock,
  PendingSlotView,
} from '../../components/documents/pending-documents-block';
import { formatBRL } from '../../types/dashboard.types';
import type { Vehicle, VehicleListItem } from '../../types/vehicle.types';
import { MaintenanceFormBoard } from './form/maintenance-form-board';
import { MAINTENANCE_WRITES, maintenanceName, maintenanceTypeName } from './maintenance-words';
import {
  DESCRIPTION_MESSAGES,
  HODOMETER_MESSAGES,
  type ItemGroup,
  MONEY_HINT,
  MONEY_MESSAGES,
  SERVICE_DATE_MESSAGES,
  STATUS_MESSAGES,
  TYPE_MESSAGES,
  VEHICLE_MESSAGES,
  hodometerValidator,
  moneyValidator,
  quantityValidator,
} from './form/maintenance-form-model';
import { MaintenanceItemsField } from './form/maintenance-items-field';
import {
  ITEMS_MAX,
  UNIT_PRICE_MAX_CENTS,
  computeCostBreakdown,
  formatQuantity,
  parseQuantityMilli,
  quantityMilliToNumber,
} from './maintenance-cost';
import { formatPtBrMoney, parsePtBrMoneyCents, parsePtBrNumber } from '../../utils/ptbr-number';
import { HODOMETER_DECIMALS, hodometerText } from './maintenance-hodometer';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';
import { PlatePipe } from '../../pipes/plate.pipe';
import { SearchSelect, SearchSelectOption } from '../../components/search-select/search-select';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { resolveValidationMessage } from '../../services/validation-messages';

/**
 * Índices dos cards da barra de etapas (Veículo e data, O que foi feito, Valores) que já abrem
 * prontos: Valores abre com 0,00 nos três campos, então só conta quando os de cima estão prontos
 * e a tela abre em 0%, como no canvas.
 */
const PROGRESS_PREFILLED: ReadonlySet<number> = new Set([2]);

@Component({
  selector: 'app-maintenance-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PlatePipe,
    VehicleLabelPipe,
    ReactiveFormsModule,
    DefaultPageLayout,
    StepProgress,
    AlertBanner, BannerInView,
    LoadFailed,
    FormField, FieldControl, FormDate,
    PendingDocumentsBlock,
    PaidByField,
    SearchSelect, RouterLink,
    BackLink, FieldBox, FilterChipGroup, FormLoading, MaintenanceFormBoard, LockedVehicle, MaintenanceItemsField, NgTemplateOutlet,
  ],
  templateUrl: './maintenance-form.html',
  // Cartões das telas de criação (`rc-page`, `rc-card`, `rc-ch`, `rc-cb`), como no Novo motorista.
  styleUrl: '../../components/core/create-card/create-card.css',
})
export class MaintenanceForm implements OnInit {
  private readonly maintenancesService = inject(MaintenancesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly visit = new RentalVisit();
  private readonly writes = new RecordWrites(this.visit);
  private readonly sameSession = injectSameSession();
  protected readonly next = inject(UiNext).on;

  protected readonly typeOptions = MAINTENANCE_TYPE_OPTIONS.flatMap(({ value, label }) =>
    value === '' ? [] : [{ value, label: this.next() ? maintenanceTypeName(value) : label }],
  );
  protected readonly statusOptions = MAINTENANCE_STATUS_OPTIONS.filter((o) => o.value !== '');

  protected readonly statusChips = (['SCHEDULED', 'IN_PROGRESS', 'DONE', 'CANCELED'] as const).map((value) => ({
    value,
    label: MAINTENANCE_STATUS_META[value].label,
  }));

  protected readonly editingId = signal<string | null>(null);
  protected readonly isEdit = computed(() => this.editingId() !== null);

  /**
   * A tela foi ABERTA como edição (a rota trouxe id), diferente de `isEdit()`,
   * que passa a ser verdadeiro assim que a manutenção é criada.
   *
   * A distinção não é estilística e é o que faz o reenvio funcionar: depois de
   * um cadastro cujo anexo falhou, `editingId` já está preenchido; se o bloco de
   * documentos fosse escondido por `isEdit()`, ele sumiria da tela exatamente no
   * momento em que o usuário precisa dele para reenviar o que faltou.
   */
  private readonly startedAsEdit = signal(false);

  /** O bloco de anexos só existe no CADASTRO — na edição quem anexa é o detalhe. */
  protected readonly showDocuments = computed(() => !this.startedAsEdit());

  /** A barra de etapas também é só do cadastro: em Editar não aparece, como no Novo motorista. */
  protected readonly showProgress = computed(() => !this.startedAsEdit());

  /** Arquivos escolhidos e ainda NÃO enviados. Some da fila conforme sobem. */
  protected readonly pendingDocs = signal<PendingMaintenanceDoc[]>([]);

  /** Contador local para o `uid` — sem `Math.random`, sem `Date.now`. */
  private pendingSeq = 0;

  /**
   * Um slot por tipo, na visão do `PendingDocumentsBlock` compartilhado
   * (FIX-0233). UMA nota fiscal por manutenção (decisão estrita do usuário):
   * escolher de novo SUBSTITUI a pendente; para mais notas, o caminho é
   * registrar manutenções POR EVENTO. `sent` é sempre falso aqui porque a fila
   * REMOVE o que sobe (`documentsStep`) — não há slot trancado neste form.
   */
  protected readonly documentSlots = computed<PendingSlotView[]>(() =>
    (
      [
        {
          kind: 'NOTA_FISCAL',
          hint: 'Uma por manutenção. Para mais notas, registre manutenções por evento.',
        },
        { kind: 'OTHER', hint: 'Qualquer outro arquivo da manutenção.' },
      ] as const
    ).map((def) => ({
      kind: def.kind,
      label: MAINTENANCE_DOCUMENT_KIND_META[def.kind],
      hint: this.next() ? (def.kind === 'NOTA_FISCAL' ? 'Uma por manutenção.' : '') : def.hint,
      optionalNote: this.next() && def.kind === 'NOTA_FISCAL' ? 'Falta anexar' : undefined,
      files: this.pendingDocs()
        .filter((d) => d.kind === def.kind)
        .map((d) => ({
          id: d.uid,
          name: d.file.name,
          sizeText: formatDocumentSize(d.file.size),
          sent: false,
          blob: d.file,
        })),
      sent: false,
    })),
  );
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly upload = new UploadHold();
  protected readonly error = signal<string | null>(null);
  /** O servidor não respondeu: a mensagem leva a pessoa a conferir antes de repetir. */
  protected readonly lost = signal(false);
  /** A leitura do registro falhou: o formulário não aparece (FIX-0983). */
  protected readonly loadError = signal<string | null>(null);

  /** A frota no cadastro; na edição, só o carro da manutenção. */
  protected readonly vehicles = signal<(Vehicle | VehicleListItem)[]>([]);

  protected readonly form = this.fb.nonNullable.group({
    vehicleId: ['', [Validators.required]],
    type: ['PREVENTIVE' as MaintenanceType, [Validators.required]],
    description: ['', [Validators.required, Validators.maxLength(300)]],
    serviceDate: ['', [Validators.required]],
    // Texto, não número — ver `hodometerValidator`. Vazio é o "ainda não sei", e é o
    // único valor inicial que já round-trips na gramática que o campo aceita de volta.
    hodometerReading: ['', [hodometerValidator(false)]],
    /**
     * Peças. Começa VAZIO de propósito: peça é opcional, e uma linha em branco
     * obrigatória diria o contrário ao usuário logo na abertura da tela.
     */
    items: this.fb.array<ItemGroup>([]),
    // Texto, não número — ver `moneyValidator`. `'0,00'` é o zero escrito na mesma
    // gramática que o campo aceita de volta, então o valor inicial já round-trips.
    // `Validators.min(0)` saiu porque não tinha o que fazer aqui: `parseFloat` de
    // '1.500,50' é 1.5, então o `min` antigo aprovava justamente o valor corrompido.
    // Número negativo agora é recusado pela própria gramática.
    labourReais: ['0,00', [moneyValidator()]],
    discountReais: ['0,00', [moneyValidator()]],
    surchargeReais: ['0,00', [moneyValidator()]],
    surchargeNote: ['', [Validators.maxLength(120)]],
    provider: ['', [Validators.maxLength(120)]],
    invoiceNumber: ['', [Validators.maxLength(60)]],
    nextServiceDate: [''],
    nextServiceHodometer: ['', [hodometerValidator(false)]],
    status: ['SCHEDULED' as MaintenanceStatus, [Validators.required]],
    notes: [''],
    paidBy: [EXPENSE_PAID_BY_DEFAULT as ExpensePaidBy],
  });

  protected get items() {
    return this.form.controls.items;
  }

  /**
   * Espelha `form.valueChanges` para que o resumo abaixo recompute sob OnPush.
   * Reactive forms não são signals; este é o mesmo gatilho usado no `rental-form`.
   */
  private readonly formValue = toSignal(this.form.valueChanges);

  /**
   * O total ao vivo. Lê os controles direto — `formValue()` existe só como
   * dependência que dispara o recálculo a cada mudança do formulário.
   */
  protected readonly breakdown = computed(() => {
    this.formValue();
    return this.readBreakdown();
  });

  protected readonly lineTotalLabels = computed(() =>
    this.breakdown().lineTotals.map((cents) => formatBRL(cents)),
  );
  protected readonly itemsTotalLabel = computed(() => formatBRL(this.breakdown().itemsCents));
  protected readonly totalLabel = computed(() => formatBRL(this.breakdown().totalCents));

  /**
   * O backend recusa desconto maior que `peças + mão de obra + acréscimos` — um total
   * negativo não é um custo. Mostrado antes do round-trip.
   */
  protected readonly discountExceedsBase = computed(() => this.breakdown().totalCents < 0);

  /** Muda a cada evento do form (valor, status, validade): faz o `progress` reler os campos. */
  private readonly formEvents = toSignal(this.form.events, { initialValue: null });

  /**
   * "Etapa X de 3": conta só os cards com campo obrigatório. Pronto = nenhum campo do card
   * inválido; o veículo desabilitado na edição não conta como pendente. Valores também exige
   * o desconto dentro do total, a mesma trava do envio.
   */
  protected readonly cardsDone = computed(() => {
    this.formEvents();
    const c = this.form.controls;
    const vehicleAndDate = [c.vehicleId, c.serviceDate, c.status, c.hodometerReading].every(
      (ctrl) => !ctrl.invalid,
    );
    const work = [c.type, c.description, c.items].every((ctrl) => !ctrl.invalid);
    const values =
      [c.labourReais, c.discountReais, c.surchargeReais, c.surchargeNote].every(
        (ctrl) => !ctrl.invalid,
      ) && this.readBreakdown().totalCents >= 0;
    return progressDone([vehicleAndDate, work, values], PROGRESS_PREFILLED);
  });
  protected readonly progress = computed(() => createProgress(this.cardsDone()));

  /**
   * Veículo na criação: a mesma lista com busca do Novo aluguel (placa + modelo), em vez do
   * `<select>` nativo que no iPhone abre a roda do iOS. Na edição o veículo fica travado e o
   * template mantém o `<select>` desabilitado.
   */
  protected readonly vehicleOptions = computed<SearchSelectOption[]>(() =>
    this.vehicles().map((v) => ({
      id: v.id,
      title: formatPlate(v.plate),
      subtitle: formatVehicleLabel(v.brand, v.model),
    })),
  );

  protected readonly vehicleIdValue = computed(() => {
    this.formEvents();
    return this.form.controls.vehicleId.value;
  });

  /** O carro escolhido, para o Resumo e para a linha travada da edição. */
  protected readonly car = computed(() => this.vehicles().find((v) => v.id === this.vehicleIdValue()) ?? null);
  protected readonly plate = computed(() => formatPlate(this.car()?.plate, { empty: '' }));

  /** Mesma regra do `app-form-field`: o erro só aparece depois de tocado ou alterado. */
  protected readonly vehicleError = computed<string | null>(() => {
    this.formEvents();
    const ctrl = this.form.controls.vehicleId;
    if (!ctrl.touched && !ctrl.dirty) return null;
    return resolveValidationMessage(ctrl.errors, this.vehicleMessages);
  });

  protected onVehicleChange(id: string): void {
    const ctrl = this.form.controls.vehicleId;
    ctrl.setValue(id);
    ctrl.markAsDirty();
  }

  /** Fechar a lista marca o campo como visitado (o erro de obrigatório passa a valer). */
  protected onVehicleClosed(): void {
    this.form.controls.vehicleId.markAsTouched();
  }

  /** Espelha o status escolhido para o template reagir sem lógica inline. */
  protected readonly currentStatus = signal<MaintenanceStatus>('SCHEDULED');

  /**
   * O backend só exige o hodômetro quando a manutenção já foi realizada
   * (`status = DONE`); agendada/em andamento/cancelada aceitam null.
   */
  protected readonly hodometerRequired = computed(() => this.currentStatus() === 'DONE');

  /**
   * A dica ENSINA a gramática que o campo aceita — o ponto é milhar, como no detalhe.
   * Um campo que mostra `150.000 km` e não diz que aceita `150.000` de volta é o
   * começo do defeito que este arquivo conserta.
   */
  protected readonly hodometerHint = computed(() => {
    if (this.next()) {
      return this.hodometerRequired() ? 'No momento do serviço.' : 'Só é pedido quando o serviço terminar.';
    }
    return this.hodometerRequired()
      ? 'Leitura no momento do serviço, em km inteiros. Ex: 150.000'
      : 'Só é exigido quando o status for “Concluída”. Deixe em branco se ainda não sabe. Ex: 150.000';
  });

  /** Dica do hodômetro previsto — a mesma gramática, o mesmo exemplo. */
  protected readonly nextHodometerHint = 'Km inteiros. Ex: 150.000';

  protected readonly moneyHint = MONEY_HINT;
  protected readonly vehicleMessages = VEHICLE_MESSAGES;
  protected readonly typeMessages = TYPE_MESSAGES;
  protected readonly descriptionMessages = DESCRIPTION_MESSAGES;
  protected readonly serviceDateMessages = SERVICE_DATE_MESSAGES;
  protected readonly statusMessages = STATUS_MESSAGES;
  protected readonly hodometerMessages = HODOMETER_MESSAGES;
  protected readonly moneyMessages = MONEY_MESSAGES;

  /** A manutenção como o servidor a devolveu, na edição. */
  protected readonly stored = signal<Maintenance | null>(null);

  ngOnInit(): void {
    this.form.controls.status.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((status) => this.onStatusChange(status));
    this.applyHodometerValidators(this.form.controls.status.value);

    this.visit.startsOver(
      this.vehicles, this.stored, this.pendingDocs, this.upload.going, this.loading, this.saving, this.error, this.lost, this.loadError,
    );
    routeIds(this.route).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((id) => this.open(id));
  }

  /** O endereço pode ir de uma edição para outra sem recriar a tela: nada da primeira fica na segunda. */
  private open(id: string | null): void {
    this.visit.leave();
    this.editingId.set(id);
    this.startedAsEdit.set(id !== null);
    if (id) {
      this.items.clear();
      this.form.reset();
      this.form.controls.vehicleId.disable();
      this.load(id);
      return;
    }
    this.vehiclesService.list({ size: 500, sort: 'plate_asc' }).pipe(this.visit.whileOpen()).subscribe({
      next: (res) => this.vehicles.set(res.content ?? []),
      error: () => this.vehicles.set([]),
    });
  }

  private loadVehicle(id: string): void {
    // A foto só entra no visual novo, que mostra o carro travado.
    const read = this.next() ? this.vehiclesService.getOne(id, { includePhoto: true }) : this.vehiclesService.getOne(id);
    read.pipe(this.visit.whileOpen()).subscribe({
      next: (vehicle) => this.vehicles.set([vehicle]),
      error: () => this.vehicles.set([]),
    });
  }

  private newItemGroup(name = '', quantity = '1', unitPriceReais = '0,00'): ItemGroup {
    return this.fb.nonNullable.group({
      name: [name, [Validators.required, Validators.maxLength(120)]],
      quantity: [quantity, [quantityValidator]],
      // Zero é legítimo (peça de cortesia, item incluso no serviço). O teto espelha a
      // regra de serviço do backend e existe como guarda-corpo técnico, não como
      // limite comercial — o usuário só o encontra se tentar ultrapassá-lo. Ele agora
      // é conferido em CENTAVOS, dentro do validador, e não em reais fracionários.
      unitPriceReais: [unitPriceReais, [moneyValidator(UNIT_PRICE_MAX_CENTS)]],
    }) as ItemGroup;
  }

  protected addItem(): void {
    if (this.items.length >= ITEMS_MAX) return;
    this.items.push(this.newItemGroup());
  }

  /**
   * Remover a ÚLTIMA linha é permitido: peça é opcional, então zero peça precisa ser
   * alcançável pelo formulário.
   */
  protected removeItem(index: number): void {
    this.items.removeAt(index);
  }

  /**
   * Centavos do texto digitado. Texto inválido vale `0` AQUI porque o total ao vivo
   * não pode explodir enquanto a pessoa ainda está no meio de uma digitação; a recusa
   * de verdade é do validador, que mostra a mensagem e bloqueia o envio. O total nunca
   * é a única evidência de que algo está errado.
   */
  private centsOf(value: string): number {
    return parsePtBrMoneyCents(value).scaled ?? 0;
  }

  /**
   * Km do texto digitado. `null` para vazio E para inválido — mas o inválido nunca
   * chega ao payload, porque `submit()` só passa com o formulário válido e o validador
   * já barrou a string fora da gramática. Aqui `null` significa "sem leitura".
   */
  private kmOf(value: string): number | null {
    if (value === null || value === undefined || String(value).trim() === '') return null;
    return parsePtBrNumber(value, HODOMETER_DECIMALS).scaled;
  }

  private readBreakdown() {
    const lines = this.items.controls.map((group) => ({
      quantityMilli: parseQuantityMilli(group.controls.quantity.value) ?? 0,
      unitPriceCents: this.centsOf(group.controls.unitPriceReais.value),
    }));

    return computeCostBreakdown({
      lines,
      labourCents: this.centsOf(this.form.controls.labourReais.value),
      discountCents: this.centsOf(this.form.controls.discountReais.value),
      surchargeCents: this.centsOf(this.form.controls.surchargeReais.value),
    });
  }

  protected load(id = this.editingId() ?? ''): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.maintenancesService.getOne(id, this.next() ? ownedErrors() : undefined).pipe(this.visit.whileOpen()).subscribe({
      next: (m) => {
        this.items.clear();
        for (const item of m.items ?? []) {
          this.items.push(
            // Formatado pelo mesmo módulo que o campo lê de volta: o que a edição
            // carrega é exatamente o que a edição aceita.
            this.newItemGroup(
              item.name,
              formatQuantity(item.quantity),
              formatPtBrMoney(item.unitPriceCents),
            ),
          );
        }

        this.form.patchValue({
          vehicleId: m.vehicleId,
          type: m.type,
          description: m.description,
          serviceDate: m.serviceDate,
          hodometerReading: hodometerText(m.hodometerReading),
          labourReais: formatPtBrMoney(m.labourCostCents),
          discountReais: formatPtBrMoney(m.discountCents),
          surchargeReais: formatPtBrMoney(m.surchargeCents),
          surchargeNote: m.surchargeNote ?? '',
          provider: m.provider ?? '',
          invoiceNumber: m.invoiceNumber ?? '',
          nextServiceDate: m.nextServiceDate ?? '',
          nextServiceHodometer: hodometerText(m.nextServiceHodometer),
          status: m.status,
          notes: m.notes ?? '',
          paidBy: paidByOrDefault(m.paidBy),
        });
        this.stored.set(m);
        this.onStatusChange(m.status);
        this.loading.set(false);
        this.loadVehicle(m.vehicleId);
      },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(this.apiErrors.messageFor(err, 'Manutenção não encontrada.'));
        this.loading.set(false);
      },
    });
  }

  /** As peças do payload. Lista vazia é válida e APAGA as peças no PUT full-replace. */
  private itemsPayload(): MaintenanceItemRequest[] {
    return this.items.controls.map((group) => ({
      name: group.controls.name.value.trim(),
      quantity: quantityMilliToNumber(parseQuantityMilli(group.controls.quantity.value) ?? 0),
      unitPriceCents: this.centsOf(group.controls.unitPriceReais.value),
    }));
  }

  protected submit(): void {
    if (this.saving() || this.upload.holds()) return;
    this.lost.set(false);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Verifique os campos destacados e tente novamente.');
      return;
    }
    if (this.discountExceedsBase()) {
      this.form.controls.discountReais.markAsTouched();
      this.error.set('O desconto não pode ser maior que peças + mão de obra + acréscimos.');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    clearServerErrors(this.form);
    const raw = this.form.getRawValue();
    const items = this.itemsPayload();
    const labourCostCents = this.centsOf(raw.labourReais);
    const discountCents = this.centsOf(raw.discountReais);
    const surchargeCents = this.centsOf(raw.surchargeReais);
    const surchargeNote = raw.surchargeNote?.trim() || null;

    if (this.isEdit()) {
      const payload: UpdateMaintenanceRequest = {
        type: raw.type,
        description: raw.description.trim(),
        serviceDate: raw.serviceDate,
        hodometerReading: this.hodometerForUpdate(raw.hodometerReading),
        items,
        labourCostCents,
        discountCents,
        surchargeCents,
        surchargeNote,
        provider: raw.provider?.trim() || null,
        invoiceNumber: raw.invoiceNumber?.trim() || null,
        nextServiceDate: raw.nextServiceDate || null,
        nextServiceHodometer: this.kmOf(raw.nextServiceHodometer),
        status: raw.status,
        notes: raw.notes?.trim() || null,
        paidBy: raw.paidBy,
      };
      this.saveChildren(this.maintenancesService.update(this.editingId()!, payload, ownedErrors()), payload.description);
    } else {
      const payload: CreateMaintenanceRequest = {
        vehicleId: raw.vehicleId,
        type: raw.type,
        description: raw.description.trim(),
        serviceDate: raw.serviceDate,
        hodometerReading: this.kmOf(raw.hodometerReading),
        items,
        labourCostCents,
        discountCents,
        surchargeCents,
        surchargeNote,
        provider: raw.provider?.trim() || null,
        invoiceNumber: raw.invoiceNumber?.trim() || null,
        nextServiceDate: raw.nextServiceDate || null,
        nextServiceHodometer: this.kmOf(raw.nextServiceHodometer),
        // Sempre explícito: omitir faria o backend assumir DONE e exigir hodômetro.
        status: raw.status,
        notes: raw.notes?.trim() || null,
        paidBy: raw.paidBy,
      };
      this.saveChildren(this.maintenancesService.create(payload, ownedErrors()), payload.description);
    }
  }

  protected setStatus(status: MaintenanceStatus): void {
    const ctrl = this.form.controls.status;
    ctrl.setValue(status);
    ctrl.markAsDirty();
  }

  private onStatusChange(status: MaintenanceStatus): void {
    this.currentStatus.set(status);
    this.applyHodometerValidators(status);
  }

  private applyHodometerValidators(status: MaintenanceStatus): void {
    const ctrl = this.form.controls.hodometerReading;
    // Um validador só, parametrizado: a gramática é a mesma nos dois estados, o que
    // muda é apenas se o vazio é aceito.
    ctrl.setValidators([hodometerValidator(status === 'DONE')]);
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * O PUT é replace total: um null enviado por descuido apagaria a leitura já
   * gravada. Só propaga null quando o usuário de fato mexeu no campo.
   */
  private hodometerForUpdate(value: string): number | null {
    const km = this.kmOf(value);
    if (km !== null) return km;
    if (this.form.controls.hodometerReading.pristine) return this.stored()?.hodometerReading ?? null;
    return null;
  }

  /**
   * Encadeia os anexos DEPOIS do save da manutenção, porque no cadastro a
   * entidade ainda não tem id: o `storage_path` é `{entidade}/{id}/…` e a FK
   * exige a linha do pai. Logo o upload não pode ser síncrono com o formulário
   * — é obrigatoriamente salvar primeiro, subir depois.
   *
   * `editingId` é promovido assim que a manutenção é salva. Sem isso, um
   * segundo submit depois de falha de anexo dispararia outro POST e cadastraria
   * a manutenção DUPLICADA; com o id setado o reenvio vira PUT da mesma
   * manutenção + retry só dos arquivos que faltaram.
   *
   * O filho trata o próprio erro e completa com `EMPTY`: uma falha de anexo NÃO
   * navega e NÃO cai no handler da manutenção, porque o POST/PUT já passou e o
   * usuário precisa saber que a manutenção existe.
   */
  private saveChildren(save$: Observable<Maintenance>, description: string): void {
    const name = maintenanceName(description);
    const watch = this.writes.watch();
    const same = this.sameSession();
    save$
      .pipe(
        tap((m) => {
          this.editingId.set(m.id);
          // A manutenção agora EXISTE, então a tela passou a ser edição de fato
          // e o veículo deixa de ser editável — igual ao caminho de edição por
          // rota (ngOnInit). Sem isto o select continuaria habilitado enquanto o
          // PUT do reenvio NÃO carrega `vehicleId`: o usuário trocaria o veículo,
          // salvaria, veria sucesso e a troca seria descartada em silêncio.
          this.form.controls.vehicleId.disable();
        }),
        switchMap((m) => this.documentsStep(m, name, watch.left, same)),
        finalize(() => watch.stop()),
        // Sair da tela no meio não derruba o pedido nem a nota que falta subir; só a resposta é ignorada.
        this.writes.answer(name, MAINTENANCE_WRITES.save),
      )
      .subscribe({
        // `saving` fica: até o detalhe abrir, outro toque mandaria tudo de novo.
        next: (m) => this.onSaved(m.id),
        error: (err: HttpErrorResponse) => this.handleError(err),
      });
  }

  /**
   * Sobe os pendentes UM A UM (`concatMap`, não `mergeMap`): o backend valida
   * tamanho, allowlist e magic bytes por requisição e conta o teto de 20 anexos
   * por manutenção, então disparar tudo em paralelo tornaria a mensagem de teto
   * não-determinística e o progresso ilegível.
   *
   * Cada sucesso REMOVE o seu item da fila. É essa remoção que faz o reenvio
   * mandar só o que faltou: sem ela, uma falha no terceiro arquivo faria o
   * retry subir o primeiro e o segundo de novo, duplicando anexo — e anexo
   * duplicado aqui é nota fiscal repetida no custo da manutenção.
   */
  private documentsStep(m: Maintenance, name: string, left: () => boolean, same: () => boolean): Observable<Maintenance> {
    if (this.pendingDocs().length === 0) return of(m);
    return sendInTurn(
      this.pendingDocs(),
      (doc) => this.maintenancesService.uploadDocument(m.id, doc.kind, doc.file, ownedErrors()),
      (doc) => this.pendingDocs.update((list) => list.filter((d) => d.uid !== doc.uid)),
      same,
    ).pipe(
      switchMap(() => (same() ? of(m) : EMPTY)),
      catchError((err: HttpErrorResponse) => {
        if (!left()) this.handleDocumentsError(err);
        else if (same() && err.status !== 401) {
          this.notifications.error(`${name} foi salva, mas um arquivo pode não ter subido. ${this.documentError(err, 'Confira nos documentos dela.')}`);
        }
        return EMPTY;
      }),
    );
  }

  private documentError(err: HttpErrorResponse, check?: string): string {
    this.apiErrors.claim(err);
    if (err.status === 413) return 'O arquivo passou do limite de 10MB.';
    return this.writes.failure(err, MAINTENANCE_WRITES.file, check);
  }

  /**
   * A manutenção FOI criada e o anexo não. A mensagem diz as duas coisas, nesta
   * ordem, porque o usuário que só lê "falhou" acha que perdeu o cadastro
   * inteiro e cadastra de novo.
   */
  private handleDocumentsError(err: HttpErrorResponse): void {
    this.saving.set(false);
    const faltando = this.pendingDocs().length;
    const detalhe = this.documentError(err, 'Confira antes de repetir.');
    const plural = faltando === 1 ? 'arquivo continua' : 'arquivos continuam';
    this.error.set(
      `A manutenção foi salva. ${detalhe} ${faltando} ${plural} na lista — ` +
        'toque em salvar de novo para reenviar só o que faltou.',
    );
  }

  /**
   * Arquivo VÁLIDO escolhido no `PendingDocumentsBlock` (regras de formato e
   * tamanho já passaram lá; a recusa chega por `onDocRejected`).
   *
   * UMA nota por manutenção (FIX-0233): escolher de novo SUBSTITUI a pendente
   * do mesmo tipo — nunca uma segunda linha. Trocar "acrescenta" por
   * "substitui" também subsume a antiga guarda de duplicata por nome+tamanho.
   */
  protected onDocFilePicked(picked: { kind: string; file: File }): void {
    const kind = picked.kind as MaintenanceDocumentKind;
    this.error.set(null);
    const existing = this.pendingDocs().find((d) => d.kind === kind);
    if (existing) {
      this.pendingDocs.update((list) =>
        list.map((d) => (d.uid === existing.uid ? { ...d, file: picked.file } : d)),
      );
      return;
    }
    this.pendingSeq += 1;
    const uid = `pend-${this.pendingSeq}`;
    this.pendingDocs.update((list) => [...list, { uid, file: picked.file, kind }]);
  }

  /** Recusa das regras compartilhadas (formato/tamanho): banner do form. */
  protected onDocRejected(message: string): void {
    this.error.set(message);
  }

  protected removePendingDoc(uid: number | string): void {
    if (this.saving()) return;
    this.pendingDocs.update((list) => list.filter((d) => d.uid !== uid));
  }

  private onSaved(id: string): void {
    this.notifications.success('Manutenção salva.');
    this.router.navigate(['/manutencoes', id]);
  }

  /**
   * Backend `fieldErrors` land inline under the matching control; only the leftover
   * goes to the form banner. Never a toast — `handleForm` claims the error.
   *
   * `items[0].name` chega aqui como caminho e o `applyFieldErrors` já o resolve para
   * `items.0.name`, então o erro cai na LINHA certa do `FormArray` sem trabalho extra.
   */
  private handleError(err: HttpErrorResponse): void {
    this.saving.set(false);
    if (isAnswerLost(err)) {
      this.lost.set(true);
      this.error.set(this.writes.failure(err, MAINTENANCE_WRITES.save, 'Confira antes de salvar de novo.'));
      return;
    }
    const { formMessage } = this.apiErrors.handleForm(err, this.form, MAINTENANCE_WRITES.save.refused);
    this.error.set(formMessage);
  }

  protected cancel(): void {
    if (this.isEdit()) {
      this.router.navigate(['/manutencoes', this.editingId()]);
    } else {
      this.router.navigate(['/manutencoes']);
    }
  }
}
