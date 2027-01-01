import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { vi } from 'vitest';

import { DashboardService } from '../../services/dashboard.service';
import { NotificationService } from '../../services/notification.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { VehiclesService } from '../../services/vehicles.service';
import type { VehicleListItem } from '../../types/vehicle.types';
import { RentalService } from '../rentals/rental.service';
import { VehiclesList } from './vehicles-list';

export const LISTED_VEHICLE: VehicleListItem = {
  id: 'v-1',
  plate: 'ABC1D23',
  type: 'CAR',
  brand: 'Fiat',
  model: 'Argo',
  yearModel: 2022,
  licensingExpiration: null,
  status: 'AVAILABLE',
  createdDate: '2024-01-01',
  sold: false,
};

interface Options {
  loading?: boolean;
  error?: string | null;
  /** Quantos carros estão sem dado do Detran. */
  missing?: Observable<number>;
}

/** Teste: a lista de veículos montada, com os serviços trocados e os gestos da tela. */
export function openVehiclesList(rows: VehicleListItem[], options: Options = {}) {
  const items = signal(rows);
  const loading = signal(options.loading ?? false);
  const error = signal<string | null>(options.error ?? null);
  const service = {
    list: vi.fn((_filters: Record<string, unknown>): Observable<unknown> =>
      of({ content: rows, page: 0, size: 20, total: rows.length }),
    ),
    count: vi.fn(() => of(5)),
    countMissingDetranData: vi.fn(() => options.missing ?? of(0)),
    remove: vi.fn((_id: string): Observable<unknown> => of(undefined)),
    updateStatus: vi.fn((_id: string, _target: string) => of(LISTED_VEHICLE)),
  };
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideUiNextOn(),
      provideRouter([]),
      provideNoopAnimations(),
      {
        provide: VehiclesService,
        useValue: {
          ...service,
          items,
          loading,
          error,
          page: signal(0),
          size: signal(20),
          total: signal(rows.length),
        },
      },
      { provide: DashboardService, useValue: { loadOverview: () => of(null) } },
      {
        provide: RentalService,
        useValue: { list: () => of({ content: [], page: 0, size: 100, total: 0 }) },
      },
      { provide: NotificationService, useValue: notify },
    ],
  });
  const fixture = TestBed.createComponent(VehiclesList);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const button = (root: ParentNode, words: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent!.trim().startsWith(words),
    );
  return {
    fixture,
    host,
    items,
    loading,
    error,
    service,
    notify,
    /** O que a última carga pediu ao servidor. */
    asked: () => service.list.mock.calls.at(-1)![0],
    records: () => host.querySelector('app-data-list')!.textContent!.replace(/\s+/g, ' '),
    cards: () => [...host.querySelectorAll<HTMLElement>('[data-card]')],
    tab: (name: string) => button(host.querySelector('app-filter-chip-group') ?? host, name),
    button: (words: string) => button(host, words),
    /** Escolhe `value` no campo `label` da folha de filtros. */
    filter: (label: string, value: string): void => {
      if (!document.querySelector('[data-list-selects]')) {
        host.querySelector<HTMLElement>('app-filter-button button')!.click();
        fixture.detectChanges();
      }
      const field = [...document.querySelectorAll('[data-list-selects] label')]
        .find((l) => l.textContent!.trim().startsWith(label))!
        .querySelector('select')!;
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      fixture.detectChanges();
    },
    /** Digita na busca e espera a pausa dela. */
    search: async (text: string): Promise<void> => {
      const box = host.querySelector<HTMLInputElement>('app-list-toolbar input[type="search"]')!;
      box.value = text;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((done) => setTimeout(done, 350));
      fixture.detectChanges();
    },
    /** Abre o menu do primeiro carro e devolve os itens. */
    menu: (): HTMLElement[] => {
      host.querySelector<HTMLElement>('[data-card] app-actions-menu button')!.click();
      fixture.detectChanges();
      return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    },
  };
}
