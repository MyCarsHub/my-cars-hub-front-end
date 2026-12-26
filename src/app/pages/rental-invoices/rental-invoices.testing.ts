import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  type TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, expect, vi } from 'vitest';

import { stubMedia } from '../../components/core/bottom-sheet/sheet.testing';
import { markFeaturesChanged } from '../../services/features-session';
import { type Notification, NotificationService } from '../../services/notification.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type {
  RentalInvoiceIssueData,
  RentalInvoiceItem,
  RentalInvoiceMark,
  RentalInvoiceMarkResult,
  RentalInvoiceMonth,
} from '../../types/rental-invoice.types';
import { RentalInvoices } from './rental-invoices';
import { signInOwner } from '../../services/staff-access.testing';

const API = '/rental-invoices';

/** Dados fictícios de Notas do aluguel para os specs. */
export const CPF = '000.000.000-00';
export const ADDRESS = 'Rua de Teste, 100, Centro, São Paulo/SP, CEP 00000-000';

export function mark(
  noteNumber: string,
  extra: Partial<RentalInvoiceMark> = {},
): RentalInvoiceMark {
  return {
    noteNumber,
    issuedOn: '2027-01-12',
    reasonCode: null,
    reasonText: null,
    markedBy: 'Marina Exemplo',
    markedAt: '2027-01-12T12:00:00Z',
    ...extra,
  };
}

export function item(
  chargeId: string,
  driver: string | null,
  extra: Partial<RentalInvoiceItem> = {},
): RentalInvoiceItem {
  return {
    chargeId,
    scope: 'CHARGE',
    rentalId: `r-${chargeId}`,
    kind: 'RENTAL_PERIOD',
    amountCents: 68000,
    dueDate: '2027-01-18',
    paidOn: null,
    refunded: false,
    periodStart: '2027-01-18',
    periodEnd: '2027-01-24',
    competence: '2027-01-18',
    driver: { id: `d-${chargeId}`, name: driver, maskedDocument: '***.***.***-00' },
    vehicle: {
      id: `v-${chargeId}`,
      name: 'Fiat Argo Drive 1.0',
      year: 2023,
      plate: 'TST-2C12',
      thirdParty: false,
      photoUrl: null,
    },
    status: 'TO_ISSUE',
    mark: null,
    missing: [],
    chargeState: null,
    originalNotes: [],
    ...extra,
  };
}

export const CARLOS = item('c1', 'Carlos Fictício de Souza');
export const DEBORA = item('c2', 'Débora Teste Oliveira', {
  status: 'MISSING_DATA',
  missing: ['DRIVER_ADDRESS'],
});
export const BEATRIZ = item('c3', 'Beatriz Modelo Ferreira', {
  status: 'ISSUED',
  mark: mark('14'),
  paidOn: '2027-01-11',
  dueDate: '2027-01-11',
});
export const DEPOSIT = item('s1', 'Fernanda Exemplo Rocha', {
  kind: 'CAUCAO',
  amountCents: 100000,
  paidOn: '2027-01-22',
  periodStart: null,
  periodEnd: null,
});

export function month(extra: Partial<RentalInvoiceMonth> = {}): RentalInvoiceMonth {
  return {
    month: '2027-01',
    firstMonth: '2027-01',
    canManage: true,
    summary: {
      total: 3,
      toIssue: 2,
      toIssueCents: 127000,
      missingData: 1,
      issued: 1,
      notNeeded: 0,
    },
    tabs: { all: 3, toIssue: 2, missingData: 1, issued: 1, notNeeded: 0 },
    drivers: [
      { id: 'd-c1', name: 'Carlos Fictício de Souza' },
      { id: 'd-c2', name: 'Débora Teste Oliveira' },
    ],
    items: [CARLOS, DEBORA, BEATRIZ],
    separate: [DEPOSIT],
    withoutDueDate: 0,
    ...extra,
  };
}

export function issueData(
  row: RentalInvoiceItem,
  extra: Partial<RentalInvoiceIssueData> = {},
): RentalInvoiceIssueData {
  return {
    driverName: row.driver.name,
    documentType: 'CPF',
    document: CPF,
    address: ADDRESS,
    description: 'Locação do veículo Fiat Argo Drive 1.0, ano 2023, placa TST-2C12',
    amountCents: row.amountCents,
    competence: row.competence,
    serviceCode: '99.04.01',
    missing: row.missing,
    canManage: true,
    item: row,
    ...extra,
  };
}

/** A resposta do servidor a uma marca. */
export function result(
  row: RentalInvoiceItem | null,
  extra: Partial<RentalInvoiceMarkResult> = {},
): RentalInvoiceMarkResult {
  return { month: '2027-01', item: row, summary: month().summary, next: null, ...extra };
}

/** A tela montada, com o servidor falso. Chamar uma vez dentro do `describe`. */
export function invoicesPage() {
  let fixture: ComponentFixture<RentalInvoices>;
  let http: HttpTestingController;
  let host: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-01-25T15:00:00Z') });
    sessionStorage.clear();
    localStorage.clear();
    signInOwner();
    sessionStorage.setItem('features', '["RENTAL_INVOICES","NEW_INTERFACE"]');
    markFeaturesChanged();
  });
  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function setup(query: Record<string, string> = {}): void {
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    mount();
  }
  /** Outra vez a mesma tela, na mesma sessão. */
  function mount(): void {
    fixture = TestBed.createComponent(RentalInvoices);
    host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  const isList = (r: { url: string; method: string }) => r.url.endsWith(API) && r.method === 'GET';
  const list = (): TestRequest => http.expectOne(isList);
  const lists = (): TestRequest[] => http.match(isList);
  const issue = (id: string): TestRequest =>
    http.expectOne((r) => r.url.endsWith(`${API}/${id}/issue-data`));
  const issues = (): TestRequest[] => http.match((r) => r.url.endsWith('/issue-data'));
  const writes = (): TestRequest[] => http.match((r) => r.method !== 'GET');

  function answer(page: RentalInvoiceMonth): void {
    list().flush(page);
    fixture.detectChanges();
  }
  function reply(request: TestRequest, body: object | string | null, status = 200): void {
    request.flush(body, { status, statusText: status === 200 ? 'OK' : 'Error' });
    fixture.detectChanges();
    fixture.detectChanges();
  }

  const q = <T extends HTMLElement>(sel: string): T | null => host.querySelector<T>(sel);
  const id = (name: string): HTMLElement | null => q(`[data-testid="${name}"]`);
  const text = (): string => (host.textContent ?? '').replace(/\s+/g, ' ');
  function click(el: HTMLElement | null | undefined): void {
    expect(el, 'elemento a clicar').toBeTruthy();
    el?.click();
    fixture.detectChanges();
  }
  /** O primeiro nome de cada linha; a tabela e o cartão mostram as mesmas. */
  const names = (): string[] => [
    ...new Set(
      [...host.querySelectorAll('[data-invoice-open]')].map(
        (b) => b.textContent?.trim().split(' ')[0] ?? '',
      ),
    ),
  ];
  function openRow(name: string): void {
    click(
      [...host.querySelectorAll<HTMLElement>('[data-invoice-open]')].find((b) =>
        b.textContent?.includes(name),
      ),
    );
  }
  function openNote(row: RentalInvoiceItem): void {
    openRow((row.driver.name ?? 'Motorista').split(' ')[0]);
    issue(row.chargeId).flush(issueData(row));
    fixture.detectChanges();
  }
  /** O mesmo que os 3 pontos da linha. */
  function open(row: RentalInvoiceItem, step: 'note' | 'mark' | 'skip' = 'note'): void {
    fixture.componentInstance['open'](row, step);
    fixture.detectChanges();
  }
  function type(testId: string, value: string): void {
    const input = id(testId) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  function search(value: string): void {
    fixture.componentInstance['onQuery'](value);
    fixture.detectChanges();
  }
  function pickReason(at = 0): void {
    const radio = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')].at(at);
    click(radio);
    radio?.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }
  /** Carlos aberto, número 17, Salvar tocado: o pedido está a caminho. */
  function saveCarlos(): TestRequest {
    open(CARLOS, 'mark');
    type('invoice-number', '17');
    click(id('invoice-save'));
    return http.expectOne((r) => r.url.endsWith(`${API}/c1/issued`));
  }
  function chipOf(name: string): string {
    const row = [...host.querySelectorAll('[data-row]')].find((r) => r.textContent?.includes(name));
    return row?.querySelector('app-status-chip')?.textContent?.trim() ?? '(sem linha)';
  }
  const toasts = (): Notification[] => TestBed.inject(NotificationService).notifications();
  const said = (): string[] => toasts().map((n) => n.message);
  /** O que o jsdom não anima some no tempo da saída da folha. */
  function settle(): void {
    vi.advanceTimersByTime(1500);
    fixture.detectChanges();
  }
  const wide = (): void => stubMedia('min-width: 90rem', 'min-width: 80rem', 'min-width: 64rem');

  return {
    get fixture() {
      return fixture;
    },
    get http() {
      return http;
    },
    get host() {
      return host;
    },
    setup,
    mount,
    list,
    lists,
    issue,
    issues,
    writes,
    answer,
    reply,
    q,
    id,
    text,
    click,
    names,
    openRow,
    openNote,
    open,
    type,
    search,
    pickReason,
    saveCarlos,
    chipOf,
    toasts,
    said,
    settle,
    wide,
  };
}
