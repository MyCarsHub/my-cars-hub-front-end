import { computed, signal } from '@angular/core';
import type { AbstractControl, ValidatorFn } from '@angular/forms';

import { type FieldsLock, LOCKED_WHY, type LockedRow } from '../../components/form-field/locked-fields';
import type {
  RentalBillingFrequency,
  RentalLateFineType,
  RentalResponseDto,
} from '../../types/rental.types';
import { formatPtBrMoney } from '../../utils/ptbr-number';
import { ptBrMoneyCents } from '../../utils/validators/ptbr-money.validator';
import { basisPointsToPercent, toBrDate } from './rental-form-rules';
import { rentalMoneyRows } from './rental-money-rows';
import { rentalRights } from './rental-rights';
import { periodWords } from './rental-wizard/wizard-format';
import { type MoneyLocks, standardTerms } from './standard-terms';

/** What only who changes charges may change in a stored rental (the same list as the server). */
const LOCKED_ON_EDIT = [
  'vehicleId',
  'driverId',
  'startDate',
  'endDate',
  'firstPaymentDate',
  'billingFrequency',
  'periodRateReais',
  'caucaoReais',
  'caucaoPaid',
  'lateFineType',
  'lateFineValueInput',
  'lateInterestPercent',
  'extraKmPriceReais',
] as const;

/** Taking the deposit away cancels its charge, which is a separate permission. */
export const DEPOSIT_KEPT = 'Só quem pode cancelar cobranças tira a caução.';

type LockableControls = Readonly<
  Record<(typeof LOCKED_ON_EDIT)[number] | 'automaticCharge', AbstractControl>
> & {
  readonly vehicleId: AbstractControl<string>;
  readonly billingFrequency: AbstractControl<RentalBillingFrequency>;
};

/** What the locked fields send: the stored values, exactly as they came. */
interface KeptMoney {
  readonly caucaoPaid?: boolean;
  readonly lateFineType?: RentalLateFineType | null;
  readonly lateFineValue?: number | null;
  readonly extraKmPrice?: number | null;
}

/** The money of the rental in the fields of `RentalForm`; without one, empty and valid but for the value. */
function moneyValues(rental: RentalResponseDto | null) {
  const type: RentalLateFineType = rental?.lateFineType ?? 'PERCENT';
  const interest = rental?.lateInterestPercentPerMonth;
  return {
    periodRateReais: rental ? formatPtBrMoney(rental.periodRate) : '',
    caucaoReais: rental ? formatPtBrMoney(rental.caucaoAmount) : '',
    caucaoPaid: false,
    lateFineType: type,
    lateFineValueInput:
      type === 'FIXED'
        ? formatPtBrMoney(rental?.lateFineValue ?? 0)
        : basisPointsToPercent(rental?.lateFineValue ?? null),
    lateInterestPercent: interest ? formatPtBrMoney(Math.round(interest * 100)) : '',
    extraKmPriceReais: rental?.extraKmPrice ? formatPtBrMoney(rental.extraKmPrice) : '',
    automaticCharge: rental?.automaticCharge === true,
  };
}

/**
 * Which fields of the rental form this access only reads. Without charges to change, an edit reads
 * who, when and how much, and a new rental repeats the money of the last one of the car
 * (`standardTerms`). For everybody else everything here is `null` and the form is the one of always.
 *
 * Create it in an injection context.
 */
export function rentalFormLocks(
  controls: LockableControls,
  editing: () => boolean,
  names: { readonly driver: () => string; readonly vehicle: () => string },
  fill: (values: ReturnType<typeof moneyValues>) => void,
) {
  const can = rentalRights();
  const stored = signal<RentalResponseDto | null>(null);
  const standard = standardTerms(controls, () => !editing(), (rental) => {
    fill(moneyValues(rental));
    // A choice already made: the default of the Asaas integration does not replace it.
    controls.automaticCharge.markAsDirty();
  });

  const held = computed(() => (can.charge() ? null : stored()));
  const lock = (rows: readonly LockedRow[]): FieldsLock => ({ rows, why: LOCKED_WHY.charges });
  const when = (r: RentalResponseDto): LockedRow[] => [
    { label: 'Início', value: toBrDate(r.startDate) ?? '' },
    { label: 'Fim', value: toBrDate(r.endDate) ?? '' },
  ];

  const keepsDeposit = computed(
    () => editing() && can.charge() && !can.forgive() && (stored()?.caucaoAmount ?? 0) > 0,
  );
  const depositStays: ValidatorFn = ({ value }: AbstractControl<string>) =>
    keepsDeposit() && (ptBrMoneyCents(value) ?? 0) <= 0 ? { depositKept: true } : null;

  const money = computed<MoneyLocks | null>(() => {
    const r = held();
    if (!r) return standard.locks();
    const rows = rentalMoneyRows(r);
    const frequency = { label: 'Frequência', value: periodWords(r.billingFrequency).per };
    return {
      rate: lock([frequency, ...rows.rate]),
      deposit: lock(rows.deposit),
      late: lock(rows.late),
      extraKm: lock(rows.extraKm),
      billing: lock(rows.billing),
    };
  });

  return {
    money,
    /** An edit whose person, dates and money are only read. */
    held: computed(() => held() !== null),
    dates: computed(() => {
      const r = held();
      return r ? lock(when(r)) : null;
    }),
    /** Vehicle, driver and dates in one group. */
    contract: computed(() => {
      const r = held();
      if (!r) return null;
      return lock([
        { label: 'Veículo', value: names.vehicle() || 'Veículo deste aluguel' },
        { label: 'Motorista', value: names.driver() || 'Motorista deste aluguel' },
        ...when(r),
      ]);
    }),
    firstPayment: computed(() => {
      const r = held();
      return r
        ? lock([{ label: 'Primeira cobrança', value: toBrDate(r.firstPaymentDate) ?? 'Sem data' }])
        : null;
    }),
    depositHint: computed(() => (keepsDeposit() ? DEPOSIT_KEPT : null)),
    problem: standard.problem,
    failed: standard.failed,
    retry: standard.retry,
    /** The stored rental arrived: what this access does not change stops being a field. */
    hold(rental: RentalResponseDto): void {
      stored.set(rental);
      controls.caucaoReais.addValidators(depositStays);
      if (can.charge()) return;
      for (const name of LOCKED_ON_EDIT) controls[name].disable();
    },
    /** An edit sends the locked values exactly as they came; `null` keeps the stored price. */
    keptOnEdit(): KeptMoney {
      const r = held();
      if (!r) return {};
      return {
        caucaoPaid: r.caucaoPaid,
        lateFineType: r.lateFineType,
        lateFineValue: r.lateFineValue,
        extraKmPrice: null,
      };
    },
    /** A repeated price goes along even without a limit of km: the server compares it. */
    keptOnCreate(): Pick<KeptMoney, 'extraKmPrice'> {
      const r = standard.rental();
      return r ? { extraKmPrice: r.extraKmPrice ?? null } : {};
    },
  };
}
