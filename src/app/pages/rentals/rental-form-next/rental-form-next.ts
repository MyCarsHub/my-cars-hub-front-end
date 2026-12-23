import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';

import { SwitchRow } from '../../../components/access-row/switch-row';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BackLink } from '../../../components/core/back-link/back-link';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { sentence } from '../../../components/core/form-board/form-board';
import { FormLoading } from '../../../components/core/form-board/form-loading';
import { StepMark } from '../../../components/core/form-board/step-mark';
import { Icon } from '../../../components/core/icon/icon';
import { IconRow } from '../../../components/core/icon-row/icon-row';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { FieldBox } from '../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { SearchSelect, SearchSelectOption } from '../../../components/search-select/search-select';
import type { SegmentedToggleOption } from '../../../components/segmented-toggle/segmented-toggle';
import { resolveValidationMessage } from '../../../services/validation-messages';
import type { RentalBillingFrequency, RentalLateFineType, RentalStatus } from '../../../types/rental.types';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { rentalStatusMeta } from '../../../utils/status-maps';
import { NOTES_MAX, firstDueHint, notesCounter } from '../rental-create/cards/terms-rules';
import { initialsOf } from '../rental-create/create-rules';
import { RentalForm } from '../rental-form';
import { dShort, periodWords, plural, weekdayLong } from '../rental-wizard/wizard-format';
import { ChoiceField } from './choice-field';
import { FormEnd } from './form-end';
import { FormNotices } from './form-notices';
import { BillingRow, ContractRow } from './origin-rows';
import { PeriodFields } from './period-fields';
import { ScheduleRows } from './schedule-rows';
import { TermsFields, TermsMessages, TermsTexts } from './terms-fields';

/** Os campos do formulário, para os cartões. */
export type RentalGroup = RentalFormNext['group'];

/**
 * O formulário do aluguel no visual novo (prancha AlugueisIdEditarTela). Só a tela: os campos, as
 * travas, a conferência no servidor, os corpos e os erros são os de `RentalForm`, herdados.
 */
@Component({
  selector: 'app-rental-form-next',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BackLink,
    BillingRow,
    ChoiceField,
    ConfirmDialog,
    ContractRow,
    DefaultPageLayout,
    FieldBox,
    FieldControl,
    FormEnd,
    FormField,
    FormLoading,
    FormNotices,
    Icon,
    IconRow,
    LoadFailed,
    PageCard,
    PeriodFields,
    ReactiveFormsModule,
    ScheduleRows,
    SearchSelect,
    StatusChip,
    StepMark,
    SwitchRow,
    TermsFields,
  ],
  templateUrl: './rental-form-next.html',
})
export class RentalFormNext extends RentalForm {
  readonly group = this.form;

  /** O formulário não é um sinal: toque, erro do servidor e trava também redesenham a tela. */
  private readonly formEvent = toSignal(this.group.events);

  protected readonly notesMax = NOTES_MAX;
  protected readonly skeleton = [[1, 2], [1, 2, 3], [1, 2]];
  protected readonly frequencies: readonly SegmentedToggleOption<RentalBillingFrequency>[] = [
    { value: 'DAILY', label: 'Por dia' },
    { value: 'WEEKLY', label: 'Por semana' },
    { value: 'MONTHLY', label: 'Por mês' },
  ];

  // ------------------------------------------------------------------ cabeçalho
  protected readonly status = computed(() => {
    const status = this.editingStatus();
    return status ? rentalStatusMeta(status as RentalStatus) : null;
  });

  protected readonly driverOptions = computed<SearchSelectOption[]>(() =>
    this.drivers().map((d) => {
      const title = formatPersonName(d.name);
      const reason = this.driverBlockReason(d);
      return { id: d.id, title, initials: initialsOf(title), busy: !!reason, busyReason: reason };
    }),
  );
  protected readonly vehicleOptions = computed<SearchSelectOption[]>(() =>
    this.vehicles().map((v) => {
      const reason = this.vehicleBlockReason(v);
      return {
        id: v.id,
        title: formatPlate(v.plate),
        subtitle: formatVehicleLabel(v.brand, v.model),
        vehicle: v,
        busy: !!reason,
        busyReason: reason,
      };
    }),
  );
  protected readonly driver = computed(
    () => this.driverOptions().find((d) => d.id === this.formValue().driverId) ?? null,
  );
  protected readonly vehicle = computed(
    () => this.vehicleOptions().find((v) => v.id === this.formValue().vehicleId) ?? null,
  );
  /** "TST-0A10, Renault Logan": o carro travado diz também qual é. */
  protected readonly vehicleText = computed(() => {
    const v = this.vehicle();
    return v ? [v.title, v.subtitle].filter(Boolean).join(', ') : 'Veículo deste aluguel';
  });
  protected readonly subtitle = computed(() => {
    if (!this.isEdit()) return 'Escolha o motorista, o carro, as datas e o valor. O resto é opcional.';
    return [this.driver()?.title, this.vehicle()?.title].filter(Boolean).join(', ');
  });

  // ------------------------------------------------------------------ travas
  protected readonly readOnly = computed(() => {
    const status = this.editingStatus();
    return status === 'COMPLETED' || status === 'CANCELED';
  });
  protected readonly pairLocked = computed(() => this.readOnly() || this.editingStatus() === 'ACTIVE');
  protected readonly pairReason = computed(() =>
    this.readOnly() ? null : 'Não muda com o aluguel ativo.',
  );
  protected readonly planLocked = computed(() => this.readOnly() || this.scheduleEmitted());
  protected readonly readOnlyMessage = computed(() =>
    this.editingStatus() === 'CANCELED'
      ? 'Este aluguel foi cancelado. Os dados ficam só para leitura.'
      : 'Este aluguel foi concluído. Os dados ficam só para leitura.',
  );

  // ------------------------------------------------------------------ textos
  protected readonly words = computed(() => periodWords(this.billingFrequency()));
  protected readonly rateText = computed(() => `Valor de cada ${this.words().lower}`);
  /** "Vence toda quarta, o dia da retirada." */
  protected readonly rateTip = computed(() => {
    const { firstPaymentDate: first, startDate } = this.formValue();
    const day = weekdayLong(first);
    if (!day) return '';
    const every = {
      DAILY: 'todo dia',
      WEEKLY: `${day === 'sábado' || day === 'domingo' ? 'todo' : 'toda'} ${day}`,
      MONTHLY: 'a cada 30 dias',
    }[this.billingFrequency()];
    const pickupDay = this.billingFrequency() === 'WEEKLY' && weekdayLong(startDate) === day;
    return `Vence ${every}, ${pickupDay ? 'o dia da retirada' : `a partir de ${dShort(first)}`}.`;
  });
  protected readonly units = computed(() =>
    plural(this.billingUnits(), this.words().lower, this.words().lowerMany),
  );
  protected readonly length = computed(() => {
    const days = this.totalDays();
    if (!days) return '';
    const count = plural(days, 'dia', 'dias');
    return this.billingFrequency() === 'DAILY' ? `${count}.` : `${count}, ${this.units()}.`;
  });
  protected readonly totalCaption = computed(() => {
    if (this.scheduleEmitted()) return 'Total das cobranças, com descontos e acordos';
    return this.billingUnits() ? `Total previsto, ${this.units()}` : 'Total previsto';
  });
  protected readonly barCaption = computed(() =>
    this.scheduleEmitted() ? 'Total das cobranças' : this.billingUnits() ? this.units() : 'Total previsto',
  );
  protected readonly notes = computed(() => notesCounter(this.formValue().notes));

  protected readonly termsTexts = computed<TermsTexts>(() => ({
    firstPayment: firstDueHint(this.formValue().firstPaymentDate, this.billingFrequency()),
    fine: this.lateFineHint(),
    interest: this.lateInterestHint(),
    legacyInterest: this.legacyInterestNotice(),
  }));
  protected readonly termsMessages: TermsMessages = {
    firstPayment: this.firstPaymentMessages,
    fine: this.lateFineValueMessages,
    interest: this.lateInterestMessages,
    initialKm: this.initialKmMessages,
    franchise: this.franchiseKmMessages,
    extraKm: this.extraKmPriceMessages,
  };

  // ------------------------------------------------------------------ erros e etapas
  protected readonly driverError = computed(() => this.choiceError('driverId'));
  protected readonly vehicleError = computed(() => this.choiceError('vehicleId'));
  protected readonly pickupError = computed(() => {
    this.formEvent();
    if (this.pickupRequiredMissing()) return 'Informe a data e hora da retirada.';
    return this.pickupOutsidePeriod() ? this.pickupPeriodError() : this.pickupPreflightMessage();
  });
  protected readonly endBeforeStart = computed(() => {
    this.formEvent();
    return this.formHasEndBeforeStart();
  });

  /** O visto verde de cada cartão: o obrigatório dele preenchido e sem erro. */
  protected readonly done = computed<readonly boolean[]>(() => {
    this.formEvent();
    const c = this.group.controls;
    const ok = (...names: (keyof typeof c)[]): boolean => names.every((n) => !c[n].invalid);
    return [
      ok('driverId', 'vehicleId'),
      ok('startDate', 'endDate', 'pickupDate') && !this.group.errors,
      ok('caucaoReais'),
      ok('billingFrequency', 'periodRateReais'),
      ok('firstPaymentDate', 'lateFineValueInput', 'lateInterestPercent', 'initialKm', 'franchiseKm', 'extraKmPriceReais'),
      this.isEdit() || !this.useContractTemplateOn() || this.hasContractTemplate(),
      this.isEdit() || !this.automaticChargeOn() || this.asaasConnected(),
      !!this.formValue().notes.trim(),
    ];
  });

  /** O que ainda trava o salvar, pelo nome que a tela dá a cada campo: o vazio e o que está errado. */
  protected readonly missing = computed(() => this.fieldsWith(true));
  protected readonly wrong = computed(() => this.fieldsWith(false));
  /** O que o servidor recusa e não tem campo aqui: "Falta o RENAVAM do TST-0K20". */
  protected readonly refused = computed(() => [
    ...this.missingLines().map(({ sentence: s }) => s.bold || s.text),
    ...this.preflightSummary().map((entry) => entry.text),
  ]);
  protected readonly limitRefused = computed(() => {
    this.formEvent();
    return this.group.controls.franchiseKm.invalid;
  });
  protected readonly toFix = computed(() => {
    const verb = this.isEdit() ? 'salvar' : 'criar';
    const lines = [
      [`Falta para ${verb}`, this.missing()],
      [`Confira para ${verb}`, this.wrong()],
    ] as const;
    return [
      ...lines.filter(([, names]) => names.length).map(([label, names]) => `${label}: ${sentence(names)}.`),
      ...this.refused().map((text) => `${text.replace(/\.$/, '')}.`),
    ];
  });

  private fieldsWith(empty: boolean): string[] {
    this.formEvent();
    const names: Record<string, string> = {
      driverId: 'motorista',
      vehicleId: 'veículo',
      startDate: 'dia da retirada',
      pickupDate: 'hora da retirada',
      endDate: 'dia da devolução',
      caucaoReais: 'caução',
      billingFrequency: 'frequência',
      periodRateReais: this.rateText().toLowerCase(),
      firstPaymentDate: 'primeira cobrança',
      lateFineValueInput: 'multa',
      lateInterestPercent: 'juros',
      initialKm: 'km na retirada',
      franchiseKm: 'limite por dia',
      extraKmPriceReais: 'preço do km a mais',
      returnFuelPolicy: 'combustível',
    };
    const c = this.group.controls;
    const out = Object.keys(names).filter((key) => {
      const control = c[key as keyof typeof c];
      return control.invalid && !!control.errors?.['required'] === empty;
    });
    if (!empty && this.group.errors?.['endBeforeStart']) out.push('endDate');
    if (!empty && this.group.errors?.['pickupOutsidePeriod']) out.push('pickupDate');
    return [...new Set(out)].map((key) => names[key]);
  }

  private choiceError(name: 'driverId' | 'vehicleId'): string | null {
    this.formEvent();
    const lost = name === 'driverId' ? this.driverUnavailableNotice() : this.vehicleUnavailableNotice();
    if (lost) {
      return name === 'driverId'
        ? 'O motorista escolhido não está livre no período informado. Escolha outro.'
        : 'O veículo escolhido não está livre no período informado. Escolha outro.';
    }
    const control = this.group.controls[name];
    if (!control.touched && !control.dirty) return null;
    return resolveValidationMessage(
      control.errors,
      name === 'driverId' ? this.driverMessages : this.vehicleMessages,
    );
  }

  /** Sem resposta não se sabe se salvou: a tela não afirma nem uma coisa nem outra. */
  protected override saveFailedText(err: HttpErrorResponse, text: string): string {
    if (![0, 502, 503, 504].includes(err.status)) return text;
    return this.isEdit()
      ? 'Não deu para confirmar se as alterações foram salvas. Confira a conexão e salve de novo.'
      : 'Não deu para confirmar se o aluguel foi criado. Veja em Aluguéis antes de criar de novo.';
  }

  // ------------------------------------------------------------------ gestos
  protected choose(name: 'driverId' | 'vehicleId', id: string): void {
    const control = this.group.controls[name];
    control.setValue(id);
    control.markAsDirty();
  }

  protected setFrequency(value: RentalBillingFrequency): void {
    this.group.controls.billingFrequency.setValue(value);
    this.group.controls.billingFrequency.markAsDirty();
  }

  protected setFineType(value: RentalLateFineType): void {
    this.group.controls.lateFineType.setValue(value);
    this.group.controls.lateFineType.markAsDirty();
    this.onLateFineTypeChange();
  }

  protected setSwitch(name: 'caucaoPaid' | 'useContractTemplate' | 'automaticCharge', on: boolean): void {
    this.group.controls[name].setValue(on);
    this.group.controls[name].markAsDirty();
  }
}
