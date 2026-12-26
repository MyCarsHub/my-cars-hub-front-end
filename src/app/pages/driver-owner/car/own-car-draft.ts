import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';

import { clearServerErrors } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { lostAnswer } from '../../../services/lost-answer';
import { OwnCarService } from '../../../services/own-car.service';
import type { OwnCar } from '../../../types/own-car.types';
import { missingFields, ownCarForm } from './own-car-form';
import { type OwnCarValue, ownCarBody, ownCarValue } from './own-car.model';

const LOST_CAR =
  'Ficamos sem resposta e não sabemos se o carro foi salvo. Confira a internet e toque de novo: antes de salvar, vemos se ele já está lá.';
const LOST_CHANGE =
  'Ficamos sem resposta e não sabemos se a mudança foi salva. Confira a internet e salve outra vez: nada se repete.';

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
  /** The answer of a new car got lost: it may already be registered. */
  private unsure = false;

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
    this.saving.set(true);
    if (this.unsure) {
      // The one from before may be there: then this save changes it, instead of adding another.
      this.look((found) => {
        if (found) this.car.set(found);
        this.send(done);
      });
      return;
    }
    this.send(done);
  }

  private send(done: (car: OwnCar) => void): void {
    const form = this.form();
    const car = this.car();
    const body = ownCarBody(form.getRawValue(), car !== null);
    (car ? this.cars.update(car.id, body) : this.cars.create(body))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.unsure = false;
          this.saving.set(false);
          done(saved);
        },
        error: (err: unknown) => {
          if (lostAnswer(err)) {
            this.apiErrors.claim(err);
            this.lost(car !== null, done);
            return;
          }
          this.saving.set(false);
          const fallback = 'Não deu para salvar o carro agora. Tente de novo.';
          const { formMessage } = this.apiErrors.handleForm(err, form, fallback);
          this.failure.set(formMessage ?? 'Confira os campos marcados.');
        },
      });
  }

  /** A change can be sent twice without harm. A new car is looked up before anything else. */
  private lost(change: boolean, done: (car: OwnCar) => void): void {
    if (change) {
      this.saving.set(false);
      this.failure.set(LOST_CHANGE);
      return;
    }
    this.unsure = true;
    this.look((found) => {
      this.saving.set(false);
      if (!found) {
        this.failure.set(LOST_CAR);
        return;
      }
      this.unsure = false;
      done(found);
    });
  }

  /** Is there a car at the server? Without an answer it stays unknown, and nothing is sent. */
  private look(then: (car: OwnCar | null) => void): void {
    this.cars
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: then,
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.saving.set(false);
          this.failure.set(LOST_CAR);
        },
      });
  }
}
