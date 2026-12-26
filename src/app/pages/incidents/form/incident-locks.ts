import { type Signal, computed } from '@angular/core';

import { type FieldsLock, LOCKED_WHY, type LockedRow } from '../../../components/form-field/locked-fields';
import { formatBrl } from '../../../pipes/brl.pipe';
import { EXPENSE_PAID_BY_LABELS, paidByOrDefault } from '../../../types/expense-paid-by.types';
import { INCIDENT_FAULT_PARTY_META, type VehicleIncident } from '../../../types/vehicle-incident.types';
import { formatPersonName, formatPlate } from '../../../utils/display-format';
import { formatPhoneDisplay } from '../../../utils/phone-mask';
import { incidentMoment } from '../detail/incident-detail-board';
import { incidentRights } from '../incident-rights';

function valueRows(i: VehicleIncident): LockedRow[] {
  return [
    { label: 'Custo estimado', value: i.estimatedCostCents == null ? 'Não informado' : formatBrl(i.estimatedCostCents) },
    { label: 'Franquia', value: i.deductibleCents == null ? 'Não informada' : formatBrl(i.deductibleCents) },
    { label: 'Quem pagou', value: EXPENSE_PAID_BY_LABELS[paidByOrDefault(i.paidBy)] },
  ];
}

function reportRows(i: VehicleIncident, driver: string): LockedRow[] {
  const third = [
    formatPersonName(i.thirdPartyName),
    i.thirdPartyDocument,
    formatPhoneDisplay(i.thirdPartyPhone),
    formatPlate(i.thirdPartyPlate, { empty: '' }),
  ].filter(Boolean);
  return [
    { label: 'Tipo', value: i.incidentTypeLabel },
    { label: 'Quando', value: incidentMoment(i.occurredAt) },
    { label: 'Local', value: i.location || 'Não informado' },
    { label: 'Descrição', value: i.description },
    { label: 'Quem responde', value: INCIDENT_FAULT_PARTY_META[i.atFaultParty] },
    { label: 'Motorista', value: driver || 'Não informado' },
    ...(third.length ? [{ label: 'Terceiro', value: third.join(', ') }] : []),
    { label: 'Notas internas', value: i.notes || 'Sem notas' },
  ];
}

/**
 * The edit of an incident has two owners: who changes Vistorias changes what happened, who changes
 * Gastos corrects the values. At the registration nothing is stored yet, so nothing is locked.
 */
export function incidentLocks(stored: Signal<VehicleIncident | null>, driver: Signal<string>) {
  const can = incidentRights();
  return {
    values: computed<FieldsLock | null>(() => {
      const i = stored();
      return i && !can.values() ? { rows: valueRows(i), why: LOCKED_WHY.expenses } : null;
    }),
    report: computed<FieldsLock | null>(() => {
      const i = stored();
      return i && !can.change()
        ? { rows: reportRows(i, driver()), why: 'Seu acesso só corrige os valores deste sinistro.' }
        : null;
    }),
  };
}
