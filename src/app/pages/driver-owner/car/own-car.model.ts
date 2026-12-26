import type { AbstractControl, ValidationErrors } from '@angular/forms';

import type { OwnCar, OwnCarBody } from '../../../types/own-car.types';
import type {
  IpvaStatus,
  VehicleFuel,
  VehicleTransmission,
  VehicleType,
} from '../../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { formatPtBrMoney } from '../../../utils/ptbr-number';
import { ptBrMoneyCents } from '../../../utils/validators/ptbr-money.validator';
import { integer } from '../../driver-finance/driver-finance.calc';

/** Old plate (AAA9999) or Mercosul (AAA9A99), already without dash. */
export const PLATE_PATTERN = /^([A-Z]{3}[0-9]{4}|[A-Z]{3}[0-9][A-Z][0-9]{2})$/;
export const CHASSIS_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;
export const RENAVAM_PATTERN = /^\d{9,11}$/;
export const KM_PATTERN = /^(\d+|\d{1,3}(\.\d{3})+)$/;

/** What the inputs hold: everything is text, masked for who reads it. */
export interface OwnCarValue {
  plate: string;
  type: VehicleType;
  brand: string;
  model: string;
  yearManufacture: string;
  yearModel: string;
  hodometer: string;
  color: string;
  fuel: VehicleFuel | '';
  transmission: VehicleTransmission | '';
  renavam: string;
  chassis: string;
  plateUf: string;
  licensingExpiration: string;
  purchaseDate: string;
  purchasePrice: string;
  ipvaAmount: string;
  ipvaDueDate: string;
  ipvaStatus: IpvaStatus | '';
}

export const EMPTY_OWN_CAR: OwnCarValue = {
  plate: '',
  type: 'CAR',
  brand: '',
  model: '',
  yearManufacture: '',
  yearModel: '',
  hodometer: '',
  color: '',
  fuel: '',
  transmission: '',
  renavam: '',
  chassis: '',
  plateUf: '',
  licensingExpiration: '',
  purchaseDate: '',
  purchasePrice: '',
  ipvaAmount: '',
  ipvaDueDate: '',
  ipvaStatus: '',
};

const money = (cents: number | null): string => (cents === null ? '' : formatPtBrMoney(cents));

export function ownCarValue(car: OwnCar): OwnCarValue {
  return {
    plate: car.plate,
    type: car.type,
    brand: car.brand,
    model: car.model,
    yearManufacture: String(car.yearManufacture),
    yearModel: String(car.yearModel),
    hodometer: car.hodometer === null ? '' : integer(car.hodometer),
    color: car.color ?? '',
    fuel: car.fuel ?? '',
    transmission: car.transmission ?? '',
    renavam: car.renavam ?? '',
    chassis: car.chassis ?? '',
    plateUf: car.plateUf ?? '',
    licensingExpiration: car.licensingExpiration ?? '',
    purchaseDate: car.purchaseDate ?? '',
    purchasePrice: money(car.purchasePrice),
    ipvaAmount: money(car.ipvaAmount),
    ipvaDueDate: car.ipvaDueDate ?? '',
    ipvaStatus: car.ipvaStatus ?? '',
  };
}

/**
 * The body of the server. Registering, what is empty goes `null`; editing, RENAVAM, chassis and
 * state go `''`, which is how the server is told to erase them.
 */
export function ownCarBody(value: OwnCarValue, editing: boolean): OwnCarBody {
  const erase = editing ? '' : null;
  return {
    plate: value.plate,
    type: value.type,
    brand: value.brand.trim(),
    model: value.model.trim(),
    yearManufacture: Number(value.yearManufacture),
    yearModel: Number(value.yearModel),
    color: value.color.trim() || null,
    fuel: value.fuel || null,
    transmission: value.transmission || null,
    hodometer: value.hodometer ? Number(value.hodometer.replace(/\D/g, '')) : null,
    renavam: value.renavam || erase,
    chassis: value.chassis || erase,
    plateUf: value.plateUf || erase,
    licensingExpiration: value.licensingExpiration || null,
    purchaseDate: value.purchaseDate || null,
    purchasePrice: ptBrMoneyCents(value.purchasePrice),
    ipvaAmount: ptBrMoneyCents(value.ipvaAmount),
    ipvaDueDate: value.ipvaDueDate || null,
    ipvaStatus: value.ipvaStatus || null,
  };
}

/** The model year is the one of manufacture or the next. */
export function yearModelRange(group: AbstractControl): ValidationErrors | null {
  const made = Number(group.get('yearManufacture')?.value || NaN);
  const model = Number(group.get('yearModel')?.value || NaN);
  if (Number.isNaN(made) || Number.isNaN(model)) return null;
  return model < made || model > made + 1 ? { yearModelRange: true } : null;
}

export const plateText = (raw: string): string =>
  raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 7);

/** "Volkswagen Polo". */
export const carName = (car: Pick<OwnCar, 'brand' | 'model'>): string =>
  formatVehicleLabel(car.brand, car.model);

/** The title shares the line of the phone with the bell and the account: a long name gets smaller. */
export function nameSize(name: string): string {
  if (name.length <= 12) return '';
  return name.length <= 16 ? 'max-sm:[&_h1]:text-head-name' : 'max-sm:[&_h1]:text-2xl';
}

export const kmText = (km: number | null): string | null =>
  km === null ? null : `${integer(km)} km`;

/** "TST-5M55, 2021, 48.180 km". */
export function carLine(car: Pick<OwnCar, 'plate' | 'yearModel' | 'hodometer'>): string {
  return [formatPlate(car.plate), car.yearModel || null, kmText(car.hodometer)]
    .filter((part) => part !== null && part !== '')
    .join(', ');
}
