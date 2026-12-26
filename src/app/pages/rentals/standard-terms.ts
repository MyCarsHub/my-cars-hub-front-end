import { computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { AbstractControl } from '@angular/forms';
import { type Observable, Subject, catchError, map, merge, of, startWith, switchMap } from 'rxjs';

import type { FieldsLock, LockedRow } from '../../components/form-field/locked-fields';
import { LOCKED_WHY } from '../../components/form-field/locked-fields';
import { ApiErrorService } from '../../services/api-error.service';
import type { RentalBillingFrequency, RentalResponseDto } from '../../types/rental.types';
import { rentalMoneyRows } from './rental-money-rows';
import { rentalRights } from './rental-rights';
import { periodWords } from './rental-wizard/wizard-format';
import { RentalService } from './rental.service';

/** The new rental repeats the money of this one, or why there is none to repeat. */
type Standard =
  | { readonly kind: 'waiting' | 'reading' | 'none' | 'old-interest' | 'failed' }
  | { readonly kind: 'found'; readonly rental: RentalResponseDto };

export interface MoneyLocks {
  readonly rate: FieldsLock;
  readonly deposit: FieldsLock;
  readonly late: FieldsLock;
  readonly extraKm: FieldsLock;
  readonly billing: FieldsLock;
}

/**
 * A new rental made by who does not change charges: the server only takes the money of the last
 * rental of the same car, billed the same way (`RentalStaffFields` there). The form is filled with
 * it (`fill(null)` while there is none) and shows it as text. For everybody else nothing is read
 * and nothing is locked.
 *
 * Create it in an injection context. `active` says whether this form is creating now.
 */
export function standardTerms(
  choice: {
    readonly vehicleId: AbstractControl<string>;
    readonly billingFrequency: AbstractControl<RentalBillingFrequency>;
  },
  active: () => boolean,
  fill: (rental: RentalResponseDto | null) => void,
) {
  const rentals = inject(RentalService);
  const apiErrors = inject(ApiErrorService);
  const can = rentalRights();
  const again = new Subject<void>();
  const standard = signal<Standard>({ kind: 'waiting' });
  const frequency = signal<RentalBillingFrequency>(choice.billingFrequency.value);
  const locked = computed(() => active() && !can.charge());

  const read = (vehicleId: string, billed: RentalBillingFrequency): Observable<Standard> =>
    rentals.list({ vehicleId, size: 100 }, { apart: true }).pipe(
      map((page) => page.content.find((r) => r.billingFrequency === billed)),
      switchMap((last) => (last ? rentals.getById(last.id) : of(null))),
      map((rental): Standard => {
        if (!rental) return { kind: 'none' };
        // Interest in reais per day is from before: a new rental does not take it any more.
        return rental.dailyInterestAmount ? { kind: 'old-interest' } : { kind: 'found', rental };
      }),
      catchError((err: unknown) => {
        apiErrors.claim(err);
        return of<Standard>({ kind: 'failed' });
      }),
      startWith<Standard>({ kind: 'reading' }),
    );

  let asked = '';
  merge(choice.vehicleId.valueChanges, choice.billingFrequency.valueChanges, again.pipe(map(() => 'again')))
    .pipe(
      startWith('start'),
      map((event) => ({
        again: event === 'again',
        vehicleId: choice.vehicleId.value,
        billed: choice.billingFrequency.value,
      })),
      switchMap((now): Observable<Standard | null> => {
        if (!locked()) return of(null);
        const key = `${now.vehicleId}|${now.billed}`;
        frequency.set(now.billed);
        if (key === asked && !now.again && standard().kind !== 'reading') return of(null);
        asked = key;
        return now.vehicleId ? read(now.vehicleId, now.billed) : of<Standard>({ kind: 'waiting' });
      }),
      takeUntilDestroyed(),
    )
    .subscribe((next) => {
      if (!next) return;
      standard.set(next);
      fill(next.kind === 'found' ? next.rental : null);
    });

  /** Why there is no money to show yet; `null` when it is found. */
  const problem = computed<string | null>(() => {
    const by = periodWords(frequency()).per.toLowerCase();
    const first = 'Quem pode mexer em cobranças cria este aluguel.';
    switch (standard().kind) {
      case 'waiting':
        return 'Escolha o veículo. Os valores são os do último aluguel dele.';
      case 'reading':
        return 'Buscando os valores do último aluguel deste veículo.';
      case 'none':
        return `Este veículo ainda não tem aluguel ${by}, então não há valor para seguir. ${first}`;
      case 'old-interest':
        return `O último aluguel deste veículo cobra juros em reais por dia, e um aluguel novo não aceita isso. ${first}`;
      case 'failed':
        return 'Não foi possível buscar os valores do último aluguel deste veículo.';
      default:
        return null;
    }
  });

  const locks = computed<MoneyLocks | null>(() => {
    if (!locked()) return null;
    const now = standard();
    const rows = now.kind === 'found' ? rentalMoneyRows(now.rental) : null;
    const lock = (part: readonly LockedRow[] | undefined, why: string): FieldsLock => ({ rows: part ?? [], why });
    const same = rows ? 'Igual ao último aluguel deste veículo.' : 'Aparece junto com o valor do aluguel.';
    return {
      rate: lock(rows?.rate, problem() ?? `${same} ${LOCKED_WHY.charges}`),
      deposit: lock(rows?.deposit, same),
      late: lock(rows?.late, same),
      extraKm: lock(rows?.extraKm, same),
      billing: lock(rows?.billing, same),
    };
  });

  return {
    locks,
    /** The rental whose money is repeated; `null` while there is none or nothing is locked. */
    rental: computed(() => {
      const now = standard();
      return locked() && now.kind === 'found' ? now.rental : null;
    }),
    problem: computed(() => (locked() ? problem() : null)),
    failed: computed(() => locked() && standard().kind === 'failed'),
    retry: (): void => again.next(),
  };
}
