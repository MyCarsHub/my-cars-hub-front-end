import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { ReportsService } from '../../../services/reports.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { VehiclesService } from '../../../services/vehicles.service';
import type { ReportsOverviewResponse } from '../../../types/reports.types';
import { ReportsBoard } from './reports-board';

const REPORT: ReportsOverviewResponse = {
  from: '2026-12-01',
  to: '2026-12-30',
  financial: {
    grossRevenueCents: 1_820_000, accruedRevenueCents: 430_000, revenueByGateway: [], operatingCostCents: 690_000,
    netProfitCents: 1_130_000, monthlyRevenue: [],
  },
  vehicleRanking: { topProfitable: [], topUnprofitable: [] },
  driverRanking: {
    topRevenue: [],
    topProblematic: [
      { driverId: 'd1', name: 'Rafael Exemplo', unpaidFinesCents: 0, unpaidChargesCents: 30_000, totalProblematicCents: 100_000, lossCents: 70_000 },
    ],
  },
  operations: { activeRentalsCount: 0, completedRentalsCount: 0, canceledRentalsCount: 0, fleetOccupancyRate: 0 },
};

function board(report: ReportsOverviewResponse): HTMLElement {
  TestBed.configureTestingModule({
    providers: [
      provideUiNextOn(),
      { provide: ReportsService, useValue: {} },
      { provide: VehiclesService, useValue: { list: () => of({ content: [] }) } },
    ],
  });
  const fixture = TestBed.createComponent(ReportsBoard);
  fixture.componentRef.setInput('report', report);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  [...host.querySelectorAll('button')].find((b) => b.textContent!.includes('Quem deve'))!.click();
  fixture.detectChanges();
  return host;
}
const flat = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ');

describe('Perda in Relatórios', () => {
  it('has its own card, and the driver who owes shows it in the parts', () => {
    const host = board({
      ...REPORT,
      losses: { totalCents: 70_000, drivers: [{ driverId: 'd1', name: 'Rafael Exemplo', chargesCount: 1, lossCents: 70_000 }] },
    });
    expect(flat(host.querySelector('[data-report-loss]'))).toMatch(/Perda.*R\$ 700,00.*Não entra em Recebido.*Rafael Exemplo/);
    expect(flat(host)).toContain('Cobranças R$ 300,00, perda R$ 700,00');
    expect(flat(host.querySelector('[data-report-cards]'))).not.toContain('700,00');
  });

  it('an older server: no card, and the line of before', () => {
    const [row] = REPORT.driverRanking.topProblematic;
    const host = board({
      ...REPORT,
      driverRanking: { topRevenue: [], topProblematic: [{ ...row, lossCents: undefined }] },
    });
    expect(host.querySelector('[data-report-loss]')).toBeNull();
    expect(flat(host)).toContain('Multas R$ 0,00 · Cobranças R$ 300,00');
  });
});
