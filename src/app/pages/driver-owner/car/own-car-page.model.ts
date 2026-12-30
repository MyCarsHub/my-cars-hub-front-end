import type { IconName } from '../../../components/core/icon/icon-set';
import type { KpiCardVariant } from '../../../components/kpi-card/kpi-card';
import type { OwnCar } from '../../../types/own-car.types';
import { brl, daysBetween, ddmmyyyy, integer, monthLabel } from '../../driver-finance/driver-finance.calc';
import type { DriverDashboardData } from '../../driver-finance/driver-finance.types';

export interface CarTile {
  readonly label: string;
  readonly icon: IconName;
  readonly variant: KpiCardVariant;
  readonly value: number | null;
  readonly hint: string;
}

/** "Dezembro". The server's month label carries the year; the page only speaks of this month. */
const month = (iso: string): string => monthLabel(iso).split(/\s/)[0].toLowerCase();

/** The month of the car in four numbers. `null` = the finance did not answer: a dash, never a zero. */
export function carTiles(
  car: OwnCar,
  data: DriverDashboardData | null,
  today: string,
): readonly CarTile[] {
  const km = data?.efficiency.km ?? 0;
  const spent = data?.totals.expenseCents ?? null;
  return [
    {
      label: 'Custou',
      icon: 'wallet',
      variant: 'primary',
      value: spent,
      hint: `Em ${month(today)}`,
    },
    {
      label: 'Sobrou',
      icon: 'trend',
      variant: 'light',
      value: data?.breakdown.leftCents ?? null,
      hint: data ? leftHint(data) : 'Sem os números agora',
    },
    {
      label: 'Por km',
      icon: 'gauge',
      variant: 'blue',
      value: km > 0 && spent !== null ? Math.round(spent / km) : null,
      hint: km > 0 ? `${integer(km)} km no mês` : 'Lance os km das corridas',
    },
    {
      label: 'IPVA',
      icon: 'receipt',
      variant: 'white',
      value: car.ipvaAmount,
      hint: ipvaHint(car),
    },
  ];
}

function leftHint({ breakdown: b }: DriverDashboardData): string {
  const from = `De ${brl(b.incomeCents)}`;
  if (b.carLeftOut) return `${from}, sem contar o custo do carro`;
  return b.carCents ? `${from}, já sem o carro` : from;
}

function ipvaHint(car: OwnCar): string {
  if (car.ipvaAmount === null) return 'Informe o valor';
  if (car.ipvaStatus === 'PAID') return 'Pago';
  return car.ipvaDueDate ? `Vence em ${ddmmyyyy(car.ipvaDueDate)}` : 'Sem vencimento';
}

export interface DueRow {
  readonly key: 'ipva' | 'licensing' | 'license';
  readonly icon: IconName;
  readonly title: string;
  readonly text: string;
  readonly late: boolean;
  readonly amount: number | null;
}

/** What has a date, the nearest first. What was never informed is not here. */
export function dueRows(car: OwnCar, licenseExpiry: string | null, today: string): readonly DueRow[] {
  const rows: (DueRow & { date: string })[] = [];
  const add = (key: DueRow['key'], icon: IconName, title: string, date: string | null, amount: number | null = null) => {
    if (!date) return;
    const days = daysBetween(today, date);
    const when = days < 0 ? 'Venceu em' : days === 0 ? 'Vence hoje,' : 'Vence em';
    rows.push({ key, icon, title, date, amount, late: days < 0, text: `${when} ${ddmmyyyy(date)}` });
  };
  if (car.ipvaStatus !== 'PAID') add('ipva', 'receipt', 'IPVA', car.ipvaDueDate, car.ipvaAmount);
  add('licensing', 'file', 'Licenciamento', car.licensingExpiration);
  add('license', 'user', 'Sua CNH', licenseExpiry);
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** What was spent this month in the categories of `Custos`. */
export function spentOn(data: DriverDashboardData | null, today: string, ...categories: string[]): string {
  if (!data) return 'Veja em Custos';
  const cents = data.expenseByCategory
    .filter((c) => categories.includes(c.category))
    .reduce((sum, c) => sum + c.totalCents, 0);
  return cents > 0 ? `${brl(cents)} em ${month(today)}` : `Nada em ${month(today)}`;
}
