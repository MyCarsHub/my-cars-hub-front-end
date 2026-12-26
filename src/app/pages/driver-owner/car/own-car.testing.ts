import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { DateField } from '../../../components/core/date-field/date-field';
import type { OwnCar } from '../../../types/own-car.types';

export const OWN_CAR: OwnCar = {
  id: 'car-1',
  plate: 'TST5M55',
  type: 'CAR',
  brand: 'Volkswagen',
  model: 'Polo',
  yearManufacture: 2020,
  yearModel: 2021,
  color: 'Branco',
  fuel: 'FLEX',
  transmission: 'MANUAL',
  hodometer: 48180,
  renavam: '12345678901',
  chassis: null,
  plateUf: 'SP',
  licensingExpiration: null,
  purchaseDate: null,
  purchasePrice: null,
  ipvaAmount: 144000,
  ipvaDueDate: '2027-01-15',
  ipvaStatus: 'PENDING',
};

/** Chooses a day in the date field with this id: its input changes with the width of the screen. */
export function pickDate(fixture: ComponentFixture<unknown>, id: string, day: string): void {
  const field = fixture.debugElement
    .queryAll(By.directive(DateField))
    .map((el) => el.componentInstance as DateField)
    .find((date) => date.controlId() === id);
  if (!field) throw new Error(`#${id} is not on the screen`);
  field.value.set(day);
}

export function typeIn(host: HTMLElement, id: string, value: string): void {
  const el = host.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`);
  if (!el) throw new Error(`#${id} is not on the screen`);
  el.value = value;
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
}
