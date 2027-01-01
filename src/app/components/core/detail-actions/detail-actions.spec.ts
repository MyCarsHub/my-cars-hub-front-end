import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { DriverDetail } from '../../../pages/drivers/driver-detail';
import { ExpenseDetail } from '../../../pages/expenses/expense-detail';
import { IncidentDetail } from '../../../pages/incidents/incident-detail';
import { InsuranceDetail } from '../../../pages/insurances/insurance-detail';
import { MaintenanceDetail } from '../../../pages/maintenances/maintenance-detail';
import { OwnerDetail } from '../../../pages/owners/owner-detail';
import { RentalDetail } from '../../../pages/rentals/rental-detail';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { DetailActions } from './detail-actions';
import { signInOwner } from '../../../services/staff-access.testing';

const said = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const items = (root: HTMLElement): string[] =>
  [...root.querySelectorAll('[role="menuitem"]')].map(said);

function openMenu(fixture: ComponentFixture<unknown>): HTMLElement {
  const root = fixture.nativeElement as HTMLElement;
  root.querySelector<HTMLElement>('app-detail-actions [aria-haspopup="menu"]')!.click();
  fixture.detectChanges();
  return root;
}

@Component({
  imports: [DetailActions],
  template: `
    <app-detail-actions
      data-today
      [editRouterLink]="edit"
      [deleteDisabled]="blocked()"
      [deleteDisabledReason]="'Tem carros'"
      (delete)="deleted = deleted + 1"
    />
    <app-detail-actions
      data-menu
      menu
      heading="Olívia"
      [editRouterLink]="edit"
      [editDisabled]="locked()"
      [deleteDisabled]="blocked()"
      [deleteDisabledReason]="'Tem carros'"
      (delete)="deleted = deleted + 1"
    >
      <button type="button" role="menuitem">Convidar</button>
    </app-detail-actions>
  `,
})
class Host {
  readonly edit = ['/x', '1', 'editar'];
  readonly blocked = signal(false);
  readonly locked = signal(false);
  deleted = 0;
}

describe('DetailActions', () => {
  function render(on: boolean) {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), ...(on ? [provideUiNextOn()] : [])],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const at = (name: string) => root.querySelector<HTMLElement>(`[data-${name}]`)!;
    return { fixture, root, host: fixture.componentInstance, at };
  }

  it('hoje: só os dois botões; o menu não ocupa lugar', () => {
    const { at } = render(false);
    expect([...at('today').querySelectorAll('a, button')].map(said)).toEqual(['Editar', 'Excluir']);
    expect(at('today').className.split(' ').sort()).toEqual(['block', 'lg:w-auto', 'w-full']);
    expect(at('menu').children).toHaveLength(0);
    expect(at('menu').className).toBe('hidden');
    expect(at('menu').hasAttribute('data-page-menu')).toBe(false);
  });

  it('visual novo: só o menu, com o Excluir por último e em vermelho', () => {
    const { fixture, root, host, at } = render(true);
    expect(at('today').children).toHaveLength(0);
    expect(at('menu').hasAttribute('data-page-menu')).toBe(true);

    openMenu(fixture);
    expect(items(root)).toEqual(['Editar', 'Convidar', 'Excluir']);
    const [edit, , remove] = root.querySelectorAll<HTMLElement>('[role="menuitem"]');
    expect(edit.getAttribute('href')).toBe('/x/1/editar');
    expect(remove.className).toContain('text-rose-600');
    remove.click();
    fixture.detectChanges();
    expect(host.deleted).toBe(1);
  });

  it('desligados continuam no menu, e o motivo do Excluir fica escrito', () => {
    const { fixture, root, host } = render(true);
    host.blocked.set(true);
    host.locked.set(true);
    openMenu(fixture);
    expect(items(root)).toEqual(['Editar', 'Convidar', 'Excluir Tem carros']);
    const [edit, , remove] = root.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    expect(edit.disabled).toBe(true);
    expect(remove.disabled).toBe(true);
    remove.click();
    expect(host.deleted).toBe(0);
  });
});

interface PageCase {
  readonly name: string;
  readonly page: Type<unknown>;
  /** O sinal da página que guarda o registro. */
  readonly data: string;
  readonly record: Record<string, unknown>;
  readonly menu: string[];
  readonly title: string;
  readonly editHref: string | null;
}

/**
 * As sete páginas de detalhe, com o registro posto direto no sinal delas: o que interessa é a lista
 * de ações, não a carga. O que havia solto na página tem de estar no menu.
 */
const PAGES: readonly PageCase[] = [
  {
    name: 'aluguel',
    page: RentalDetail,
    data: 'rental',
    record: { id: '1', vehicleId: 'v', driverId: 'd', status: 'ACTIVE', charges: [] },
    menu: ['Editar', 'Concluir aluguel', 'Nova anotação', 'Excluir'],
    // Os nomes ainda não chegaram: o rótulo, nunca um traço solto.
    title: 'Ações do aluguel',
    editHref: '/alugueis/1/editar',
  },
  {
    name: 'motorista',
    page: DriverDetail,
    data: 'driver',
    record: {
      id: '1',
      name: 'Ana Modelo',
      status: 'AVAILABLE',
      contact: { email: 'ana@exemplo.com', phone: '' },
      document: { type: 'CPF', value: '' },
    },
    menu: ['Editar', 'Criar aluguel', 'Convidar para o aplicativo', 'Suspender', 'Excluir'],
    title: 'Ana Modelo',
    editHref: '/motoristas/1/editar',
  },
  {
    name: 'manutenção',
    page: MaintenanceDetail,
    data: 'item',
    record: {
      id: '1',
      vehicleId: 'v',
      type: 'OIL',
      description: 'Troca de óleo',
      serviceDate: '2026-12-18',
      status: 'SCHEDULED',
      items: [],
    },
    menu: ['Editar', 'Concluir', 'Cancelar manutenção', 'Excluir'],
    title: 'Troca de óleo',
    editHref: '/manutencoes/1/editar',
  },
  {
    name: 'gasto',
    page: ExpenseDetail,
    data: 'expense',
    record: { id: '1', description: 'Combustível', expenseDate: '2026-12-18', amountCents: 100 },
    menu: ['Editar', 'Excluir'],
    title: 'Combustível',
    editHref: '/gastos/1/editar',
  },
  {
    name: 'proprietário com carros',
    page: OwnerDetail,
    data: 'detail',
    record: {
      owner: { id: '1', fullName: 'Olívia Exemplo', createdDate: '2026-03-02T10:00:00' },
      vehicles: [{ id: 'v', plate: 'TST0A10', brand: 'Fiat', model: 'Uno', status: 'RENTED' }],
    },
    menu: ['Editar', 'Ver prestação de contas', 'Excluir Tire os carros deste proprietário antes de excluir.'],
    title: 'Olívia Exemplo',
    editHref: '/proprietarios/1/editar',
  },
  {
    name: 'sinistro',
    page: IncidentDetail,
    data: 'incident',
    record: {
      id: '1',
      vehicleId: 'v',
      incidentTypeLabel: 'Colisão',
      occurredAt: '2026-12-18T10:00:00',
      resolutionStatus: 'OPEN',
      insuranceStatus: 'NOT_FILED',
    },
    menu: ['Editar', 'Excluir'],
    title: 'Colisão',
    editHref: '/sinistros/1/editar',
  },
  {
    name: 'apólice ativa',
    page: InsuranceDetail,
    data: 'insurance',
    record: {
      id: '1',
      vehicleId: 'v',
      insurer: 'Seguradora Exemplo',
      status: 'ACTIVE',
      installments: [],
    },
    menu: ['Editar', 'Cancelar apólice', 'Excluir'],
    title: 'Seguradora Exemplo',
    editHref: '/seguros/1/editar',
  },
  {
    name: 'apólice cancelada, sem Editar como hoje',
    page: InsuranceDetail,
    data: 'insurance',
    record: {
      id: '1',
      vehicleId: 'v',
      insurer: 'Seguradora Exemplo',
      status: 'CANCELLED',
      installments: [],
    },
    menu: ['Excluir'],
    title: 'Seguradora Exemplo',
    editHref: null,
  },
];

/** As páginas que trocam o conteúdo por esqueleto ou erro mantendo o registro antigo no sinal. */
const RELOADS: readonly Type<unknown>[] = [
  InsuranceDetail,
  DriverDetail,
  MaintenanceDetail,
  ExpenseDetail,
  IncidentDetail,
];

describe('as ações de cada detalhe', () => {
  function render(spec: PageCase, on: boolean) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: '1' }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
        ...(on ? [provideUiNextOn()] : []),
      ],
    });
    const fixture = TestBed.createComponent(spec.page);
    fixture.detectChanges();
    const page = fixture.componentInstance as Record<string, { set(value: unknown): void }>;
    page[spec.data].set(spec.record);
    page['loading'].set(false);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    sessionStorage.clear();
    signInOwner();
  });

  it.each(PAGES)('$name: tudo no menu de 3 pontos do visual novo', (spec) => {
    const { fixture, root } = render(spec, true);
    openMenu(fixture);
    expect(items(root)).toEqual(spec.menu);
    expect(said(root.querySelector('[aria-modal] h2'))).toBe(spec.title);
    const edit = root.querySelector('a[role="menuitem"][href$="/editar"]');
    expect(edit?.getAttribute('href') ?? null).toBe(spec.editHref);
    // Uma vez só: os blocos de hoje não desenham o Editar nem o Excluir.
    expect(root.querySelectorAll('[aria-label="Excluir"]')).toHaveLength(0);
    expect(said(root.querySelector('[aria-modal] header'))).not.toContain('—');
    // O menu está no cabeçalho do layout, na linha do título.
    expect(root.querySelector('app-default-page-layout header [data-page-menu]')).not.toBeNull();
  });

  it('aluguel: com os nomes carregados, a folha diz de quem é e qual o carro', () => {
    const { fixture, root } = render(PAGES[0], true);
    const page = fixture.componentInstance as Record<string, { set(value: unknown): void }>;
    page['driverNameSig'].set('BEATRIZ MODELO');
    page['vehiclePlate'].set('TST-1B11');
    page['vehicleLabel'].set('Hyundai HB20');
    fixture.detectChanges();
    openMenu(fixture);
    expect(said(root.querySelector('[aria-modal] h2'))).toBe('Beatriz Modelo');
    expect(said(root.querySelector('[aria-modal] header p'))).toBe('TST-1B11, Hyundai HB20');
  });

  it.each(PAGES.filter((p) => RELOADS.includes(p.page)))(
    '$name: enquanto recarrega, ou com erro, não oferece ações do registro antigo',
    (spec) => {
      const { fixture, root } = render(spec, true);
      const page = fixture.componentInstance as Record<string, { set(value: unknown): void }>;
      const menu = () => root.querySelector('[data-page-menu]');
      expect(menu()).not.toBeNull();
      page['loading'].set(true);
      fixture.detectChanges();
      expect(menu()).toBeNull();
      page['loading'].set(false);
      page['error'].set('Não carregou');
      fixture.detectChanges();
      expect(menu()).toBeNull();
    },
  );

  // Motorista e proprietário já não têm a tela de antes (FEAT-0939).
  const STILL_BOTH = PAGES.filter((p) => p.page !== DriverDetail && p.page !== OwnerDetail);
  it.each(STILL_BOTH)('$name: sem a chave, os botões de hoje e nenhum menu novo', (spec) => {
    const { root } = render(spec, false);
    expect(root.querySelector('[data-page-menu]')).toBeNull();
    expect(root.querySelectorAll('[aria-label="Excluir"]').length).toBeGreaterThan(0);
  });
});
