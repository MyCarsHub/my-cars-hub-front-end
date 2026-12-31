import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, ReactiveFormsModule } from '@angular/forms';
import { Observable, tap } from 'rxjs';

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
import { LOCKED_WHY, LockedFields } from '../../../components/form-field/locked-fields';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { SearchSelect, SearchSelectOption } from '../../../components/search-select/search-select';
import type { SegmentedToggleOption } from '../../../components/segmented-toggle/segmented-toggle';
import { ownedErrors } from '../../../services/http-errors.context';
import { RecordWrites, WriteWords, isAnswerLost } from '../../../services/record-write';
import { SERVER_ERROR_KEY, resolveValidationMessage } from '../../../services/validation-messages';
import type {
  CreateRentalRequest,
  RentalBillingFrequency,
  RentalLateFineType,
  RentalResponseDto,
  RentalStatus,
  RentalUpdateRequest,
} from '../../../types/rental.types';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { rentalStatusMeta } from '../../../utils/status-maps';
import { unbrokenMoney } from '../../../utils/unbroken-money';
import { ptBrMoneyCents } from '../../../utils/validators/ptbr-money.validator';
import {
  NOTES_MAX,
  dueStep,
  firstDueHint,
  interestPerDayCents,
  notesCounter,
} from '../rental-create/cards/terms-rules';
import { initialsOf } from '../rental-create/create-rules';
import { periodsLabel } from '../last-period';
import { RentalForm } from '../rental-form';
import { formatBrl } from '../rental-preflight';
import { dShort, periodWords, plural, weekdayLong } from '../rental-wizard/wizard-format';
import { RentalService } from '../rental.service';
import { ChoiceField } from './choice-field';
import { FormEnd } from './form-end';
import { FormNotices } from './form-notices';
import { BillingRow, ContractRow } from './origin-rows';
import { PeriodFields } from './period-fields';
import { ScheduleRows } from './schedule-rows';
import { TermsFields, TermsMessages, TermsTexts } from './terms-fields';

const SAVE_WORDS: WriteWords = {
  maybe: 'As alterações podem ter sido salvas.',
  refused: 'Não foi possível salvar as alterações.',
};
const CREATE_WORDS: WriteWords = {
  maybe: 'O aluguel pode ter sido criado.',
  refused: 'Não foi possível criar o aluguel.',
};

/** Um campo travado nunca é `invalid`, mas o servidor pode recusar o que está nele. */
function isWrong(control: AbstractControl): boolean {
  return control.invalid || !!control.errors?.[SERVER_ERROR_KEY];
}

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
    LockedFields,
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
  private readonly rentals = inject(RentalService);
  private readonly writes = new RecordWrites();
  /** Quem salvou pela barra está no fim da página: o motivo no topo é levado até a vista. */
  private readonly showsError = effect(() => {
    if (this.error()) this.revealError();
  });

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
  protected readonly pairLocked = computed(
    () => this.readOnly() || this.editingStatus() === 'ACTIVE' || this.locks.held(),
  );
  protected readonly pairReason = computed(() => {
    if (this.readOnly()) return null;
    return this.editingStatus() === 'ACTIVE' ? 'Não muda com o aluguel ativo.' : LOCKED_WHY.charges;
  });
  /** What the terms card reads as text: the first due date only in an edit. */
  protected readonly termsLocks = computed(() => {
    const money = this.locks.money();
    return money && { firstPayment: this.locks.firstPayment(), late: money.late, extraKm: money.extraKm };
  });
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
    this.lastUnknown()
      ? plural(this.totalDays(), 'dia', 'dias')
      : periodsLabel(this.billingUnits(), this.words(), this.lastPartial()),
  );
  protected readonly length = computed(() => {
    const days = this.totalDays();
    if (!days) return '';
    const count = plural(days, 'dia', 'dias');
    // Por dia, ou com menos de um período cobrado por dias, as duas contas são a mesma.
    return this.units() === count ? `${count}.` : `${count}, ${this.units()}.`;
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
    firstPaymentTip: `A primeira cobrança vence nessa data. As outras vêm ${dueStep(this.billingFrequency())} a partir dela.`,
    fine:
      this.formValue().lateFineType === 'FIXED'
        ? unbrokenMoney(this.lateFineHint())
        : 'Percentual sobre o valor de cada cobrança atrasada.',
    interest: this.interestText(),
    legacyInterest: this.legacyInterestNotice(),
  }));
  /** Quanto custa cada dia de atraso; sem juros ou sem valor, a faixa que o servidor aceita. */
  private readonly interestText = computed(() => {
    const { lateInterestPercent, periodRateReais } = this.formValue();
    const day = interestPerDayCents(lateInterestPercent, ptBrMoneyCents(periodRateReais) ?? 0);
    return unbrokenMoney(day === null ? this.lateInterestHint() : `Cerca de ${formatBrl(day)} por dia de atraso.`);
  });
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
  /** Travados, não têm campo: a recusa do servidor (outro aluguel no período) aparece na linha. */
  protected readonly lockedPair = computed(() => [
    { testId: 'driver-locked', title: this.driver()?.title ?? 'Motorista deste aluguel', error: this.driverError() },
    { testId: 'vehicle-locked', title: this.vehicleText(), error: this.vehicleError() },
  ]);
  protected readonly pickupError = computed(() => {
    this.formEvent();
    if (this.pickupOutsidePeriod()) return this.pickupPeriodError();
    const { errors, touched } = this.group.controls.pickupDate;
    return touched ? resolveValidationMessage(errors, { required: 'Informe a data e hora da retirada.' }) : null;
  });
  protected readonly endBeforeStart = computed(() => {
    this.formEvent();
    return this.formHasEndBeforeStart();
  });

  /** O visto verde de cada cartão: o obrigatório dele preenchido e sem erro. */
  protected readonly done = computed<readonly boolean[]>(() => {
    this.formEvent();
    const c = this.group.controls;
    const ok = (...names: (keyof typeof c)[]): boolean => names.every((n) => !isWrong(c[n]));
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
      ...[this.locks.problem()].filter((text) => text !== null),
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
      // A value that comes from the last rental of the car is not a field to fill in.
      if (key === 'periodRateReais' && this.locks.problem()) return false;
      return isWrong(control) && !!control.errors?.['required'] === empty;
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

  // ------------------------------------------------------------------ envio
  // A falha tem uma mensagem só, na página; quem já saiu é avisado com o nome do aluguel.
  protected override fetchRental(id: string): Observable<RentalResponseDto> {
    return this.rentals.getById(id, ownedErrors());
  }

  protected override sendUpdate(id: string, payload: RentalUpdateRequest): Observable<RentalResponseDto> {
    const name = `Aluguel de ${this.subtitle()}`;
    return this.rentals.update(id, payload, ownedErrors()).pipe(this.writes.answer(name, SAVE_WORDS));
  }

  protected override sendCreate(payload: CreateRentalRequest): Observable<RentalResponseDto> {
    const clearDraft = this.draftService.clearer();
    return this.rentals.create(payload, ownedErrors()).pipe(
      tap(() => this.dropDraft(clearDraft)),
      this.writes.answer('Novo aluguel', CREATE_WORDS),
    );
  }

  /** Sem resposta não se sabe se salvou: a tela não afirma nem uma coisa nem outra. */
  protected override claimLostAnswer(err: HttpErrorResponse): boolean {
    if (!isAnswerLost(err)) return false;
    this.chargeConfirmOpen.set(false);
    this.error.set(
      this.isEdit()
        ? this.writes.failure(err, SAVE_WORDS, 'Confira a conexão e salve de novo.')
        : this.writes.failure(err, CREATE_WORDS, 'Veja em Aluguéis antes de criar de novo.'),
    );
    return true;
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
