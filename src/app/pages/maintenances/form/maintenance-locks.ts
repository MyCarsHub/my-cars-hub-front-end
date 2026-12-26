import { type Signal, computed, inject } from '@angular/core';

import {
  type FieldsLock,
  LOCKED_WHY,
  type LockedRow,
  UNSEEN_VALUE,
} from '../../../components/form-field/locked-fields';
import { formatBrl } from '../../../pipes/brl.pipe';
import { AccessService } from '../../../services/access.service';
import { EXPENSE_PAID_BY_LABELS, paidByOrDefault } from '../../../types/expense-paid-by.types';
import type { Maintenance } from '../../../types/maintenance.types';
import { fullDate } from '../../../utils/owners-view';
import { MAINTENANCE_STATUS_META } from '../../../utils/status-maps';
import { formatKm } from '../../inspections/inspection-view';
import { formatQuantity } from '../maintenance-cost';
import { maintenanceTypeName } from '../maintenance-words';

function costRows(m: Maintenance): LockedRow[] {
  if (m.costCents === undefined) return [{ label: 'Custo', value: UNSEEN_VALUE }];
  return [
    ...(m.items ?? []).map((part) => ({
      label: part.quantity === 1 ? part.name : `${part.name}, ${formatQuantity(part.quantity)} × ${formatBrl(part.unitPriceCents)}`,
      value: formatBrl(part.totalCents),
    })),
    { label: 'Mão de obra', value: formatBrl(m.labourCostCents) },
    ...(m.surchargeCents
      ? [{ label: m.surchargeNote ? `Acréscimos, ${m.surchargeNote}` : 'Acréscimos', value: formatBrl(m.surchargeCents) }]
      : []),
    ...(m.discountCents ? [{ label: 'Desconto', value: `- ${formatBrl(m.discountCents)}` }] : []),
    { label: 'Total', value: formatBrl(m.costCents) },
    { label: 'Quem pagou', value: EXPENSE_PAID_BY_LABELS[paidByOrDefault(m.paidBy)] },
  ];
}

function serviceRows(m: Maintenance): LockedRow[] {
  return [
    { label: 'Descrição', value: m.description },
    { label: 'Tipo', value: maintenanceTypeName(m.type) },
    { label: 'Situação', value: MAINTENANCE_STATUS_META[m.status].label },
    { label: 'Data do serviço', value: fullDate(m.serviceDate) },
    { label: 'Hodômetro', value: formatKm(m.hodometerReading) ?? 'Não informado' },
    { label: 'Oficina', value: m.provider || 'Não informada' },
    { label: 'Nota fiscal', value: m.invoiceNumber || 'Não informada' },
    { label: 'Próximo serviço', value: m.nextServiceDate ? fullDate(m.nextServiceDate) : 'Não informado' },
    { label: 'Próximo hodômetro', value: formatKm(m.nextServiceHodometer) ?? 'Não informado' },
    { label: 'Observações', value: m.notes || 'Sem observações' },
  ];
}

/**
 * The edit of a maintenance has two owners: who changes Manutenções changes the service, who changes
 * Gastos corrects the cost. At creation the cost is free, so nothing is locked until it is stored.
 */
export function maintenanceLocks(stored: Signal<Maintenance | null>) {
  const access = inject(AccessService);
  return {
    cost: computed<FieldsLock | null>(() => {
      const m = stored();
      return m && !access.canChange('EXPENSES') ? { rows: costRows(m), why: LOCKED_WHY.expenses } : null;
    }),
    service: computed<FieldsLock | null>(() => {
      const m = stored();
      return m && !access.canChange('MAINTENANCE')
        ? { rows: serviceRows(m), why: 'Seu acesso só corrige o custo desta manutenção.' }
        : null;
    }),
  };
}
