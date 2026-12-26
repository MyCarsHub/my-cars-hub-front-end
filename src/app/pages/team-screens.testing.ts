import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { FEATURES_SESSION_KEY } from '../services/feature-flags.service';
import { PermissionSet, jwt, signInStaff } from '../services/staff-access.testing';
import { lookProviders } from '../services/ui-next.testing';
import { AdjustmentDetail } from './adjustments/adjustment-detail';
import { AdjustmentsList } from './adjustments/adjustments-list';
import { DriverDetail } from './drivers/driver-detail';
import { DriversList } from './drivers/drivers-list';
import { ExpenseDetail } from './expenses/expense-detail';
import { ExpensesList } from './expenses/expenses-list';
import { FinancingDetail } from './financings/financing-detail';
import { FinancingsList } from './financings/financings-list';
import { FineDetail } from './fines/fine-detail';
import { FinesList } from './fines/fines-list';
import { IncidentDetail } from './incidents/incident-detail';
import { IncidentsList } from './incidents/incidents-list';
import { InspectionReview } from './inspections/inspection-review';
import { InspectionsList } from './inspections/inspections-list';
import { InsuranceDetail } from './insurances/insurance-detail';
import { InsurancesList } from './insurances/insurances-list';
import { IpvaFleet } from './ipva/ipva-fleet';
import { MaintenanceDetail } from './maintenances/maintenance-detail';
import { MaintenancesList } from './maintenances/maintenances-list';
import { NotesPage } from './notes/notes-page';
import { OwnerDetail } from './owners/owner-detail';
import { OwnersList } from './owners/owners-list';
import { PayoutPeriods } from './owners/payouts/payout-periods';
import { OwnerStatement } from './owners/statement/owner-statement';
import { RentalInvoices } from './rental-invoices/rental-invoices';
import { RentalDetail } from './rentals/rental-detail';
import { RentalsList } from './rentals/rentals-list';
import { teamServer } from './team-server.testing';
import { VehicleDetail } from './vehicles/vehicle-detail';
import { GerenciaReimbursements } from './vehicles/vehicle-gerencia/gerencia-reimbursements';
import { VehiclesList } from './vehicles/vehicles-list';

/** Test: every screen that a person of the team opens, by the path of the app. */
export const SCREENS = {
  '/alugueis': RentalsList,
  '/alugueis/r1': RentalDetail,
  '/veiculos': VehiclesList,
  '/veiculos/v1': VehicleDetail,
  '/veiculos/v1/gerencia/reembolsos': GerenciaReimbursements,
  '/motoristas': DriversList,
  '/motoristas/d1': DriverDetail,
  '/manutencoes': MaintenancesList,
  '/manutencoes/m1': MaintenanceDetail,
  '/vistorias': InspectionsList,
  '/vistorias/p1': InspectionReview,
  '/sinistros': IncidentsList,
  '/sinistros/s1': IncidentDetail,
  '/ajustes': AdjustmentsList,
  '/ajustes/a1': AdjustmentDetail,
  '/multas': FinesList,
  '/multas/f1': FineDetail,
  '/gastos': ExpensesList,
  '/gastos/e1': ExpenseDetail,
  '/seguros': InsurancesList,
  '/seguros/n1': InsuranceDetail,
  '/financiamentos': FinancingsList,
  '/financiamentos/g1': FinancingDetail,
  '/ipva': IpvaFleet,
  '/proprietarios': OwnersList,
  '/proprietarios/o1': OwnerDetail,
  '/proprietarios/repasses': PayoutPeriods,
  '/proprietarios/o1/repasse': OwnerStatement,
  '/notas-do-aluguel': RentalInvoices,
  '/anotacoes': NotesPage,
} as const satisfies Record<string, Type<unknown>>;

export type Screen = keyof typeof SCREENS;
export type Person = PermissionSet | 'OWNER' | 'MANAGER';

/** A page with a clock or an open reading never becomes stable: the wait has an end. */
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The keys a company has today. */
const FEATURES = ['NEW_INTERFACE', 'RENTAL_INVOICES', 'CHARGES_FLEX'];

const words = (el: Element): string =>
  (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();

export interface OpenScreen {
  readonly el: HTMLElement;
  readonly asked: readonly string[];
  readonly refused: readonly string[];
  readonly unknown: readonly string[];
  /** The links and buttons of the page, in order, and the words of each menu. */
  readonly actions: readonly string[];
  readonly menus: readonly (readonly string[])[];
  /** The amounts written on the page. */
  readonly money: readonly string[];
  readonly text: string;
}

/** Opens `screen` as `person`, with the real services and `teamServer` on the other side. */
export async function openScreen(
  screen: Screen,
  person: Person,
  {
    newLook = true,
    query = '',
    ...server
  }: {
    newLook?: boolean;
    query?: string;
    empty?: boolean;
    change?: Record<string, object>;
  } = {},
): Promise<OpenScreen> {
  sessionStorage.clear();
  const runsIt = person === 'OWNER' || person === 'MANAGER';
  if (runsIt) {
    sessionStorage.setItem('token', jwt({ sub: 'u1', role: person, companyId: 'c1' }));
    sessionStorage.setItem('selectedRole', person);
  } else {
    signInStaff(person);
    sessionStorage.setItem('selectedRole', 'STAFF');
  }
  sessionStorage.setItem('selectedCompanyId', 'c1');
  sessionStorage.setItem(FEATURES_SESSION_KEY, JSON.stringify(FEATURES));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      ...lookProviders(newLook),
      provideNoopAnimations(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([route(screen), { path: '**', children: [] }]),
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const back = teamServer(http, runsIt ? null : person, server);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(screen + query);
  for (let round = 0; round < 8; round++) {
    harness.detectChanges();
    const more = back.answer();
    await Promise.race([harness.fixture.whenStable(), pause(20)]);
    await pause(0);
    harness.detectChanges();
    if (!more && round > 2) break;
  }
  // A page that sends the person elsewhere leaves nothing here.
  const el = (harness.routeNativeElement ?? document.createElement('div')) as HTMLElement;
  const triggers = [...el.querySelectorAll<HTMLElement>('app-actions-menu button[aria-haspopup]')];
  const actions = [...el.querySelectorAll('a, button')]
    .filter((node) => !node.closest('app-actions-menu'))
    .map((node) => {
      const href = node.getAttribute('href');
      return href ? `${words(node)} -> ${href}` : words(node);
    });
  const menus = triggers.map((trigger) => {
    trigger.click();
    TestBed.tick();
    const items = [...document.querySelectorAll('[role="menuitem"]')].map(words);
    trigger.click();
    TestBed.tick();
    return items;
  });
  const text = (el.textContent ?? '').replace(/\s+/g, ' ');
  return {
    el,
    asked: [...back.asked].sort(),
    refused: [...back.refused].sort(),
    unknown: [...back.unknown].sort(),
    actions,
    menus,
    money: text.match(/R\$\s?[\d.,]+/g) ?? [],
    text,
  };
}

/** `/x/r1` opens with `:id`, so the page reads it as in the app. */
function route(screen: Screen) {
  const path = screen
    .slice(1)
    .split('/')
    .map((part) => (/^[a-z]1$/.test(part) ? ':id' : part))
    .join('/');
  return { path, component: SCREENS[screen] as Type<unknown> };
}
