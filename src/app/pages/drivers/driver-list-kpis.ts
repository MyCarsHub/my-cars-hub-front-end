import { Observable } from 'rxjs';

import { rangeForPreset } from '../../components/date-range-picker/date-range-picker';
import { type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import type { DriverService } from '../../services/driver.service';
import type { DriverStatus } from '../../types/driver.types';

/** As abas de Motoristas: todos (`''`), cada status e a CNH que venceu ou vence em 30 dias. */
export type DriverTab = DriverStatus | 'EXPIRING' | '';

export const DRIVER_TABS: readonly { readonly value: DriverTab; readonly label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'WORKING', label: 'Em serviço' },
  { value: 'AVAILABLE', label: 'Livres' },
  { value: 'EXPIRING', label: 'CNH vencendo' },
  { value: 'SUSPENDED', label: 'Suspensos' },
];

/** O último dia da aba "CNH vencendo" (hoje é o primeiro dos 30), no fuso da empresa. */
export function expiringUntil(): string {
  return rangeForPreset('next30d')?.to ?? '';
}

export function driverTotalSources(
  service: Pick<DriverService, 'count'>,
): Record<DriverTab, Observable<number>> {
  return {
    '': service.count(),
    WORKING: service.count({ status: 'WORKING' }),
    AVAILABLE: service.count({ status: 'AVAILABLE' }),
    SUSPENDED: service.count({ status: 'SUSPENDED' }),
    EXPIRING: service.count({ licenseExpiryBefore: expiringUntil() }),
  };
}

export function driverKpis(of: (key: DriverTab) => number | null): ListKpis {
  const all = of('');
  return [
    { key: 'all', label: 'Motoristas', icon: 'users', value: all, detail: 'Cadastrados' },
    {
      key: 'working',
      label: 'Em serviço',
      icon: 'key',
      value: of('WORKING'),
      detail: 'Com carro alugado',
      parts: partsOf(of('WORKING'), all),
    },
    {
      key: 'available',
      label: 'Livres',
      icon: 'user',
      value: of('AVAILABLE'),
      detail: 'Sem carro',
      parts: partsOf(of('AVAILABLE'), all),
    },
    {
      key: 'expiring',
      label: 'CNH vencendo',
      icon: 'alert',
      value: of('EXPIRING'),
      // Conta também a que já venceu.
      detail: 'Em até 30 dias',
      parts: partsOf(of('EXPIRING'), all),
    },
  ];
}
