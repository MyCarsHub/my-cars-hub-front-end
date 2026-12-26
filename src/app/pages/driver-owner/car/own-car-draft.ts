import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';

import { clearServerErrors } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { OwnCarService } from '../../../services/own-car.service';
import type { OwnCar } from '../../../types/own-car.types';
import { missingFields, ownCarForm } from './own-car-form';
import { type OwnCarValue, ownCarBody, ownCarValue } from './own-car.model';

/** The car being filled in, in the sign-up or in "Meu carro". Provided by the component that draws it. */
@Injectable()
export class OwnCarDraft {
  private readonly cars = inject(OwnCarService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  /** The car being edited; `null` = a new one. */
  readonly car = signal<OwnCar | null>(null);
  readonly form = signal(ownCarForm());
  readonly saving = signal(false);
  readonly failure = signal<string | null>(null);

  private readonly event = toSignal(
    toObservable(this.form).pipe(switchMap((form) => form.events)),
  );
  readonly value = computed<OwnCarValue>(() => {
    this.event();
    return this.form().getRawValue();
  });
  readonly missing = computed(() => {
    this.event();
    return missingFields(this.form());
  });

  edit(car: OwnCar): void {
    this.car.set(car);
    this.form.set(ownCarForm(ownCarValue(car)));
  }

  save(done: (car: OwnCar) => void): void {
    if (this.saving()) return;
    const form = this.form();
    clearServerErrors(form);
    this.failure.set(null);
    if (form.invalid) {
      form.markAllAsTouched();
      this.failure.set('Confira os campos marcados.');
      return;
    }
    const car = this.car();
    const body = ownCarBody(form.getRawValue(), car !== null);
    this.saving.set(true);
    (car ? this.cars.update(car.id, body) : this.cars.create(body))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.saving.set(false);
          done(saved);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const fallback = 'Não deu para salvar o carro agora. Tente de novo.';
          const { formMessage } = this.apiErrors.handleForm(err, form, fallback);
          this.failure.set(formMessage ?? 'Confira os campos marcados.');
        },
      });
  }
}
