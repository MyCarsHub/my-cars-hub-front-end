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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { VehiclePicker } from '../../../components/vehicles/vehicle-picker/vehicle-picker';
import { ApiErrorService } from '../../../services/api-error.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { NotificationService } from '../../../services/notification.service';
import { RecordWrites, type WriteWords, isAnswerLost } from '../../../services/record-write';
import { UiNext } from '../../../services/ui-next.service';
import { VehicleIpvaService } from '../../../services/vehicle-ipva.service';
import type { VehiclePickerFilter } from '../../../types/fleet-finance.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { formatVehicleLabel } from '../../../utils/display-format';
import { applyPtBrMoneyMaskToControl } from '../../../utils/ptbr-money-mask';
import { ptBrMoneyCents, ptBrMoneyValidator } from '../../../utils/validators/ptbr-money.validator';
import {
  MAX_IPVA_INSTALLMENTS,
  ipvaSplitPreview,
} from '../../vehicles/components/vehicle-ipva/ipva-split';
import { brlCents, plateLabel } from '../ipva-fleet-list';

type SheetStep = 'pick' | 'generate';

const MONEY_MESSAGES: Readonly<Record<string, string>> = {
  required: 'Informe o valor.',
  moneyFormat: 'Informe um valor válido (ex.: 1.200,00).',
  min: 'O valor precisa ser maior que zero.',
};

const GENERATE: WriteWords = {
  maybe: 'As parcelas podem ter sido geradas.',
  refused: 'Não foi possível gerar as parcelas.',
};

/** "Adicionar IPVA": escolhe um carro sem IPVA no ano e gera as parcelas dele. Nos dois visuais. */
@Component({
  selector: 'app-add-ipva-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BottomSheet,
    Button,
    FieldControl,
    FormField,
    ReactiveFormsModule,
    VehiclePicker,
  ],
  templateUrl: './add-ipva-sheet.html',
})
export class AddIpvaSheet {
  readonly year = input.required<number>();
  /** As parcelas existem: a lista e os números precisam ser lidos de novo. */
  readonly added = output<void>();
  readonly closed = output<void>();

  private readonly ipva = inject(VehicleIpvaService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly writes = new RecordWrites();
  private readonly sheet = viewChild(BottomSheet);
  protected readonly next = inject(UiNext).on;

  protected readonly maxInstallments = MAX_IPVA_INSTALLMENTS;
  protected readonly moneyMessages = MONEY_MESSAGES;
  protected readonly countMessages: Readonly<Record<string, string>> = {
    required: 'Informe o número de parcelas.',
    min: `De 1 a ${MAX_IPVA_INSTALLMENTS} parcelas.`,
    max: `De 1 a ${MAX_IPVA_INSTALLMENTS} parcelas.`,
  };
  protected readonly dateMessages: Readonly<Record<string, string>> = {
    required: 'Informe a data.',
  };

  protected readonly step = signal<SheetStep>('pick');
  protected readonly chosen = signal<VehicleListItem | null>(null);
  protected readonly saving = signal(false);
  protected readonly sheetError = signal<string | null>(null);
  protected readonly generatePreview = signal<string | null>(null);

  protected readonly generateForm = this.fb.nonNullable.group({
    totalReais: ['', [ptBrMoneyValidator({ minCents: 1 })]],
    installments: [
      3,
      [Validators.required, Validators.min(1), Validators.max(MAX_IPVA_INSTALLMENTS)],
    ],
    firstDueDate: ['', [Validators.required]],
  });

  protected readonly pickerFilter = computed<VehiclePickerFilter>(() => ({
    kind: 'withoutIpvaYear',
    year: this.year(),
  }));

  protected readonly sheetTitle = computed(() =>
    this.step() === 'pick'
      ? `Adicionar IPVA de ${this.year()}`
      : `Gerar parcelas de ${this.year()}`,
  );

  protected readonly sheetSubtitle = computed(() => {
    const v = this.chosen();
    if (this.step() === 'generate' && v)
      return `${plateLabel(v.plate)}${this.next() ? ', ' : ' · '}${formatVehicleLabel(v.brand, v.model)}`;
    return 'Escolha um veículo que ainda não tem IPVA neste ano.';
  });

  constructor() {
    this.generateForm.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.updatePreview());
  }

  protected pick(vehicle: VehicleListItem): void {
    this.chosen.set(vehicle);
    this.generateForm.reset({ totalReais: '', installments: 3, firstDueDate: '' });
    this.generatePreview.set(null);
    this.sheetError.set(null);
    this.step.set('generate');
  }

  protected backToPick(): void {
    if (this.saving()) return;
    this.sheetError.set(null);
    this.step.set('pick');
  }

  protected onMoneyInput(event: Event): void {
    applyPtBrMoneyMaskToControl(event, this.generateForm.controls.totalReais);
  }

  protected submitGenerate(): void {
    const vehicle = this.chosen();
    const form = this.generateForm;
    if (!vehicle || this.saving()) return;
    if (form.invalid) {
      form.markAllAsTouched();
      return;
    }
    const raw = form.getRawValue();
    const plate = plateLabel(vehicle.plate);
    this.saving.set(true);
    this.sheetError.set(null);
    this.ipva
      .generate(
        vehicle.id,
        this.year(),
        {
          totalCents: ptBrMoneyCents(raw.totalReais) ?? 0,
          installments: Number(raw.installments),
          firstDueDate: raw.firstDueDate,
        },
        ownedErrors(),
      )
      .pipe(this.writes.answer(`IPVA de ${plate}`, GENERATE))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.notifications.success(`IPVA de ${plate} cadastrado.`);
          this.added.emit();
          const sheet = this.sheet();
          if (sheet) sheet.requestClose(true);
          else this.closed.emit();
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.sheetError.set(
            isAnswerLost(err)
              ? this.writes.failure(err, GENERATE)
              : this.apiErrors.handleForm(err, form, GENERATE.refused).formMessage,
          );
        },
      });
  }

  private updatePreview(): void {
    const raw = this.generateForm.getRawValue();
    this.generatePreview.set(
      ipvaSplitPreview(ptBrMoneyCents(raw.totalReais), Number(raw.installments), brlCents),
    );
  }
}
