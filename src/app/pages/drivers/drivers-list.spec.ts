import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { DriversList } from './drivers-list';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import type { DriverListItem } from '../../types/driver.types';
import { everyTestAsOwner } from '../../services/staff-access.testing';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { RentalService } from '../rentals/rental.service';

everyTestAsOwner();

/** A página conta os motoristas e lê o carro de cada um, além da lista. */
const LIST_PROVIDERS = [
  provideUiNextOn(),
  provideRouter([]),
  provideNoopAnimations(),
  { provide: RentalService, useValue: { list: () => of({ content: [], total: 0 }) } },
];

/**
 * Cobre as ações (menu de 3 pontos) da listagem de motoristas:
 *  - Editar / Suspender / Excluir presentes no menu;
 *  - "Excluir" só chama o service depois da confirmação no diálogo;
 *  - erro do servidor mantém o motorista na lista e mostra a mensagem inline.
 */
describe('DriversList — menu de ações', () => {
  const driver: DriverListItem = {
    id: 'd-1',
    name: 'Maria Souza',
    email: 'maria@example.com',
    phone: '11988887777',
    licenseNumber: '12345678900',
    licenseCategory: 'B',
    licenseExpiry: '2030-01-01',
    status: 'AVAILABLE',
  };

  let items: ReturnType<typeof signal<DriverListItem[]>>;
  let removeSpy: ReturnType<typeof vi.fn>;
  let errorSpy: ReturnType<typeof vi.fn>;

  function configure(): void {
    items = signal<DriverListItem[]>([driver]);
    removeSpy = vi.fn().mockReturnValue(of(void 0));
    errorSpy = vi.fn();

    TestBed.configureTestingModule({
      imports: [DriversList],
      providers: [
        ...LIST_PROVIDERS,
        {
          provide: DriverService,
          useValue: {
            count: () => of(1),
            items,
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(1),
            list: vi.fn().mockReturnValue(of({ content: [driver], totalElements: 1 })),
            remove: removeSpy,
            changeStatus: vi.fn().mockReturnValue(of(driver)),
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: errorSpy } },
      ],
    });
  }

  /** Abre o menu de ações da linha e devolve seus itens já renderizados. */
  function openMenuItems(fixture: { nativeElement: unknown; detectChanges: () => void }): HTMLElement[] {
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('app-data-list button[aria-haspopup="menu"]')!.click();
    fixture.detectChanges();
    return Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    configure();
  });

  it('expõe Editar, Suspender e Excluir no menu', () => {
    const fixture = TestBed.createComponent(DriversList);
    fixture.detectChanges();

    const labels = openMenuItems(fixture).map((el) => el.textContent?.trim());

    expect(labels).toEqual(['Editar', 'Suspender', 'Excluir']);
  });

  it('"Editar" aponta para a rota de edição do motorista', () => {
    const fixture = TestBed.createComponent(DriversList);
    fixture.detectChanges();

    const hrefs = openMenuItems(fixture)
      .filter((el): el is HTMLAnchorElement => el.tagName === 'A')
      .map((a) => a.getAttribute('href'));

    expect(hrefs).toContain('/motoristas/d-1/editar');
  });

  it('"Excluir" abre a confirmação e NÃO chama o service antes de confirmar', () => {
    const fixture = TestBed.createComponent(DriversList);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      deletingDriver: () => DriverListItem | null;
      confirmDelete: () => void;
    };

    openMenuItems(fixture)
      .find((el) => el.textContent?.trim() === 'Excluir')
      ?.click();
    fixture.detectChanges();

    expect(component.deletingDriver()?.id).toBe('d-1');
    expect(removeSpy).not.toHaveBeenCalled();

    component.confirmDelete();
    expect(removeSpy).toHaveBeenCalledWith('d-1');
  });

  it('erro do servidor mantém o motorista na lista e mostra a mensagem inline, sem toast', () => {
    removeSpy.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Motorista possui aluguel ativo.' },
          }),
      ),
    );

    const fixture = TestBed.createComponent(DriversList);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      askDelete: (d: DriverListItem) => void;
      confirmDelete: () => void;
    };

    component.askDelete(driver);
    component.confirmDelete();
    fixture.detectChanges();

    expect(items()).toHaveLength(1);

    const banner = (fixture.nativeElement as HTMLElement).querySelector('app-alert-banner');
    expect(banner?.textContent).toContain('Motorista possui aluguel ativo.');
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

/** Atrito 11 do mapa do onboarding (07/12): a lista vazia só fala em "filtros" quando há filtro. */
describe('DriversList — lista vazia', () => {
  function mount() {
    TestBed.configureTestingModule({
      imports: [DriversList],
      providers: [
        ...LIST_PROVIDERS,
        {
          provide: DriverService,
          useValue: {
            count: () => of(0),
            items: signal<DriverListItem[]>([]),
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(0),
            list: vi.fn().mockReturnValue(of({ content: [], total: 0 })),
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(DriversList);
    fixture.detectChanges();
    return fixture;
  }

  const empty = (fixture: { nativeElement: HTMLElement }) =>
    fixture.nativeElement.querySelector('[data-empty-text]')?.textContent?.trim();

  it('sem filtro: "Nenhum motorista cadastrado." e o atalho para o primeiro', () => {
    const fixture = mount();
    expect(empty(fixture)).toBe('Nenhum motorista cadastrado.');
    expect(fixture.nativeElement.textContent).not.toContain('com esses filtros');
    expect(fixture.nativeElement.textContent).toContain('Cadastrar primeiro motorista');
  });

  it('com filtro aplicado: continua falando dos filtros', () => {
    const fixture = mount();
    (fixture.componentInstance as unknown as { statusFilter: { set(v: string): void } }).statusFilter.set(
      'SUSPENDED',
    );
    fixture.detectChanges();
    expect(empty(fixture)).toBe('Nenhum motorista encontrado com esses filtros.');
  });
});
