import { FormControl, FormGroup, Validators } from '@angular/forms';

import type { DriverFine, DriverFineBody } from '../../../types/driver-fine.types';
import type { FineSeverity, FineStatus } from '../../../types/fine.types';
import { ptBrMoneyCents, ptBrMoneyValidator } from '../../../utils/validators/ptbr-money.validator';
import { formatPtBrMoney } from '../../../utils/ptbr-number';

const text = (value: string, ...validators: ReturnType<typeof Validators.maxLength>[]) =>
  new FormControl(value, { nonNullable: true, validators });

export function ownFineForm(today: string, fine: DriverFine | null = null) {
  const hour = fine?.infractionDate.slice(11, 16) ?? '';
  return new FormGroup({
    description: text(fine?.description ?? '', Validators.required, Validators.maxLength(300)),
    severity: new FormControl<FineSeverity | ''>(fine?.severity ?? '', {
      nonNullable: true,
      validators: Validators.required,
    }),
    amount: text(
      fine ? formatPtBrMoney(fine.amountCents) : '',
      Validators.required,
      ptBrMoneyValidator({ optional: true }),
    ),
    day: text(fine?.infractionDate.slice(0, 10) ?? today, Validators.required),
    // The server keeps midnight when nobody told the hour.
    hour: text(hour === '00:00' ? '' : hour),
    dueDate: text(fine?.dueDate ?? ''),
    location: text(fine?.location ?? '', Validators.maxLength(200)),
    infractionCode: text(fine?.infractionCode ?? '', Validators.maxLength(20)),
    status: new FormControl<FineStatus>(fine?.status ?? 'PENDING', { nonNullable: true }),
    paidDate: text(fine?.paidDate ?? ''),
    notes: text(fine?.notes ?? '', Validators.maxLength(500)),
  });
}

export type OwnFineForm = ReturnType<typeof ownFineForm>;

export function missingOf(form: OwnFineForm): string[] {
  const { description, severity, amount, day } = form.controls;
  return [
    description.value.trim() ? '' : 'o que foi',
    severity.value ? '' : 'gravidade',
    amount.value ? '' : 'valor',
    day.value ? '' : 'dia',
  ].filter(Boolean);
}

/** `null` = a required field is still empty. The points are left to the server: they follow the severity. */
export function ownFineBody(form: OwnFineForm, before: DriverFine | null): DriverFineBody | null {
  const v = form.getRawValue();
  const amountCents = ptBrMoneyCents(v.amount);
  if (!v.severity || !amountCents) return null;
  return {
    description: v.description.trim(),
    infractionDate: `${v.day}T${v.hour || '00:00'}:00`,
    amountCents,
    severity: v.severity,
    points: before && before.severity === v.severity ? before.points : null,
    infractionCode: v.infractionCode.trim() || null,
    location: v.location.trim() || null,
    dueDate: v.dueDate || null,
    status: v.status,
    paidDate: v.status === 'PAID' ? v.paidDate || null : null,
    notes: v.notes.trim() || null,
  };
}
