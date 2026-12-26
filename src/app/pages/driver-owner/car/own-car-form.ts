import { FormControl, FormGroup, type ValidatorFn, Validators } from '@angular/forms';

import {
  VEHICLE_FUEL_OPTIONS,
  VEHICLE_TRANSMISSION_OPTIONS,
  VEHICLE_TYPE_OPTIONS,
} from '../../../types/vehicle.types';
import { BR_UFS } from '../../../utils/br-ufs';
import { IPVA_STATUS_OPTIONS } from '../../../utils/status-maps';
import { ptBrMoneyValidator } from '../../../utils/validators/ptbr-money.validator';
import {
  CHASSIS_PATTERN,
  EMPTY_OWN_CAR,
  KM_PATTERN,
  type OwnCarValue,
  PLATE_PATTERN,
  RENAVAM_PATTERN,
  yearModelRange,
} from './own-car.model';

export type OwnCarKey = keyof OwnCarValue;
export type OwnCarForm = FormGroup<{ [K in OwnCarKey]: FormControl<OwnCarValue[K]> }>;

/** One field of the car, in the words of the screen. */
export interface CarField {
  readonly key: OwnCarKey;
  readonly label: string;
  readonly kind: 'text' | 'plate' | 'digits' | 'km' | 'money' | 'code' | 'date' | 'select';
  readonly required?: boolean;
  readonly placeholder?: string;
  readonly hint?: string;
  readonly max?: number;
  readonly options?: readonly { readonly value: string; readonly label: string }[];
  readonly messages?: Readonly<Record<string, string>>;
  /** Takes the whole line. */
  readonly wide?: boolean;
}

const YEAR = { pattern: 'Ano com 4 números.', min: 'Ano inválido.', max: 'Ano inválido.' };

export const CAR_FIELDS: readonly CarField[] = [
  {
    key: 'plate',
    label: 'Placa',
    kind: 'plate',
    required: true,
    wide: true,
    placeholder: 'ABC1D23',
    messages: { required: 'Informe a placa.', pattern: 'Placa inválida. Confira no documento.' },
  },
  {
    key: 'brand',
    label: 'Marca',
    kind: 'text',
    required: true,
    max: 60,
    placeholder: 'Volkswagen',
    messages: { required: 'Informe a marca.' },
  },
  {
    key: 'model',
    label: 'Modelo',
    kind: 'text',
    required: true,
    max: 80,
    placeholder: 'Polo 1.0',
    messages: { required: 'Informe o modelo.' },
  },
  {
    key: 'yearManufacture',
    label: 'Ano de fabricação',
    kind: 'digits',
    required: true,
    max: 4,
    placeholder: '2020',
    messages: { ...YEAR, required: 'Informe o ano.' },
  },
  {
    key: 'yearModel',
    label: 'Ano do modelo',
    kind: 'digits',
    required: true,
    max: 4,
    placeholder: '2021',
    messages: { ...YEAR, required: 'Informe o ano.' },
  },
  {
    key: 'hodometer',
    label: 'Quilometragem',
    kind: 'km',
    wide: true,
    placeholder: '48.180',
    messages: { pattern: 'Só números.' },
  },
];

export const DOCUMENT_FIELDS: readonly CarField[] = [
  {
    key: 'renavam',
    label: 'RENAVAM',
    kind: 'digits',
    max: 11,
    placeholder: '9 a 11 números',
    messages: { pattern: 'O RENAVAM tem de 9 a 11 números.' },
  },
  {
    key: 'plateUf',
    label: 'Estado da placa',
    kind: 'select',
    options: BR_UFS.map((uf) => ({ value: uf, label: uf })),
  },
];

export const IPVA_FIELDS: readonly CarField[] = [
  {
    key: 'ipvaAmount',
    label: 'Valor do IPVA',
    kind: 'money',
    placeholder: '0,00',
    messages: { ptBrMoney: 'Valor inválido.' },
  },
  { key: 'ipvaDueDate', label: 'Vencimento do IPVA', kind: 'date' },
  { key: 'ipvaStatus', label: 'Situação do IPVA', kind: 'select', options: IPVA_STATUS_OPTIONS, wide: true },
];

/** Only in the edit: what the sign-up does not ask. */
export const DETAIL_FIELDS: readonly CarField[] = [
  { key: 'type', label: 'Tipo', kind: 'select', required: true, options: VEHICLE_TYPE_OPTIONS },
  { key: 'color', label: 'Cor', kind: 'text', max: 40, placeholder: 'Branco' },
  { key: 'fuel', label: 'Combustível', kind: 'select', options: VEHICLE_FUEL_OPTIONS },
  { key: 'transmission', label: 'Câmbio', kind: 'select', options: VEHICLE_TRANSMISSION_OPTIONS },
];

export const PAPER_FIELDS: readonly CarField[] = [
  {
    key: 'chassis',
    label: 'Chassi',
    kind: 'code',
    max: 17,
    placeholder: '17 letras e números',
    messages: { pattern: 'O chassi tem 17 letras e números, sem I, O e Q.' },
  },
  { key: 'licensingExpiration', label: 'Licenciamento vence em', kind: 'date' },
];

export const PURCHASE_FIELDS: readonly CarField[] = [
  { key: 'purchaseDate', label: 'Data da compra', kind: 'date' },
  {
    key: 'purchasePrice',
    label: 'Valor da compra',
    kind: 'money',
    placeholder: '0,00',
    messages: { ptBrMoney: 'Valor inválido.' },
  },
];

const of = <T extends string>(value: T, ...validators: ValidatorFn[]): FormControl<T> =>
  new FormControl(value, { nonNullable: true, validators });
const text = (...validators: ValidatorFn[]): FormControl<string> => of<string>('', ...validators);
const year = () =>
  text(Validators.required, Validators.pattern(/^\d{4}$/), Validators.min(1900), Validators.max(2100));

export function ownCarForm(value: OwnCarValue = EMPTY_OWN_CAR): OwnCarForm {
  const form: OwnCarForm = new FormGroup(
    {
      plate: text(Validators.required, Validators.pattern(PLATE_PATTERN)),
      type: of(EMPTY_OWN_CAR.type, Validators.required),
      brand: text(Validators.required, Validators.maxLength(60)),
      model: text(Validators.required, Validators.maxLength(80)),
      yearManufacture: year(),
      yearModel: year(),
      hodometer: text(Validators.pattern(KM_PATTERN)),
      color: text(Validators.maxLength(40)),
      fuel: of(EMPTY_OWN_CAR.fuel),
      transmission: of(EMPTY_OWN_CAR.transmission),
      renavam: text(Validators.pattern(RENAVAM_PATTERN)),
      chassis: text(Validators.pattern(CHASSIS_PATTERN)),
      plateUf: text(),
      licensingExpiration: text(),
      purchaseDate: text(),
      purchasePrice: text(ptBrMoneyValidator({ optional: true })),
      ipvaAmount: text(ptBrMoneyValidator({ optional: true })),
      ipvaDueDate: text(),
      ipvaStatus: of(EMPTY_OWN_CAR.ipvaStatus),
    },
    { validators: yearModelRange },
  );
  form.setValue(value);
  return form;
}

/** The required fields still empty, as the screen calls them. */
export function missingFields(form: OwnCarForm): string[] {
  return CAR_FIELDS.filter((f) => f.required && !form.controls[f.key].value).map((f) =>
    f.label.toLowerCase(),
  );
}
