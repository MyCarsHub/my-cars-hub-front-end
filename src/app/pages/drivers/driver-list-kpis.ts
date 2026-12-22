import { Observable } from 'rxjs';

import { rangeForPreset } from '../../components/date-range-picker/date-range-picker';
import type { ListKpis } from '../../components/lists/list-kpis/list-kpis';
import type { DriverService } from '../../services/driver.service';
import type { DriverStatus } from '../../types/driver.types';

/** As abas de Motoristas: todos (`''`), cada status e a CNH que venceu ou vence em 30 dias. */
export type DriverTab = DriverStatus | 'EXPIRING' | '';

export const DRIVER_TABS: readonly { readonly value: DriverTab; readonly label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'WORKING', label: 'Em serviço' },
  { value: 'AVAILABLE', label: 'Disponíveis' },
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
  const working = of('WORKING');
  return [
    { key: 'all', label: 'Motoristas', glyph: 'user', value: all, detail: 'Cadastrados' },
    {
      key: 'working',
      label: 'Em serviço',
      glyph: 'key',
      value: working,
      detail: 'Com carro alugado',
      parts: working !== null && all !== null ? { done: working, of: all } : null,
    },
    { key: 'available', label: 'Disponíveis', glyph: 'check', value: of('AVAILABLE'), detail: 'Sem carro' },
    {
      key: 'expiring',
      label: 'CNH vencendo',
      glyph: 'alert',
      value: of('EXPIRING'),
      detail: 'Vencida ou em até 30 dias',
      tone: (of('EXPIRING') ?? 0) > 0 ? 'danger' : 'default',
    },
  ];
}
