import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { everyTestAsOwner } from '../../services/staff-access.testing';

import { VehiclesList } from './vehicles-list';
import { VehiclesService } from '../../services/vehicles.service';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import type { VehicleListItem } from '../../types/vehicle.types';

/**
 * Detran passo 1 na lista de Veículos (canvas 03/12): o aviso "N carros sem RENAVAM ou UF"
 * com "Ver só esses" (`missingDetranData=true`; N é o `total` da página) e o chip laranja
 * "Falta dado para consultar" na fileira de chips.
 */

function item(id: string, missingDetranData?: boolean, sold = false): VehicleListItem {
  return {
    id,
    plate: `ABC1D2${id.slice(-1)}`,
    type: 'CAR',
    brand: 'Fiat',
    model: 'Argo',
    yearModel: 2023,
    licensingExpiration: null,
    status: 'AVAILABLE',
    createdDate: '2026-01-01',
    sold,
    ...(missingDetranData === undefined ? {} : { missingDetranData }),
  };
}

everyTestAsOwner();

describe('VehiclesList — Detran passo 1', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<VehiclesList>>;
  let listSpy: ReturnType<typeof vi.fn>;
  let countSpy: ReturnType<typeof vi.fn>;
  let notifyError: ReturnType<typeof vi.fn>;

  async function setup(count: Observable<number>, items: VehicleListItem[]): Promise<void> {
    listSpy = vi.fn().mockReturnValue(of({ content: items, page: 0, size: 20, total: items.length }));
    countSpy = vi.fn().mockReturnValue(count);
    notifyError = vi.fn();
    await TestBed.configureTestingModule({
      imports: [VehiclesList],
      providers: [
        provideRouter([]),
        ApiErrorService,
        {
          provide: VehiclesService,
          useValue: {
            items: signal(items),
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(items.length),
            list: listSpy,
            countMissingDetranData: countSpy,
            remove: vi.fn().mockReturnValue(of(void 0)),
            updateStatus: vi.fn(),
          },
        },
        {
          provide: NotificationService,
          useValue: { error: notifyError, warning: vi.fn(), info: vi.fn(), success: vi.fn() },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VehiclesList);
    fixture.detectChanges();
  }

  function banner(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-detran-banner]');
  }

  function toggle(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('[data-detran-only-toggle]') as HTMLButtonElement;
  }

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('mostra o aviso com a contagem do back e "Ver só esses"', async () => {
    await setup(of(47), [item('v1', true)]);
    expect(countSpy).toHaveBeenCalledTimes(1);
    const text = banner()?.textContent ?? '';
    expect(text).toContain('47 carros sem RENAVAM ou UF:');
    expect(text).toContain('complete para ligar a consulta');
    expect(toggle().textContent?.trim()).toBe('Ver só esses');
    expect(banner()!.getAttribute('role')).toBe('status');
  });

  it('desenho do canvas: fundo tingido, sem borda, com o ícone (i)', async () => {
    await setup(of(2), [item('v1', true)]);
    const el = banner()!;
    expect(el.className).toContain('bg-sky-100');
    expect(el.className).not.toMatch(/(^|\s)border(\s|-)/);
    const icon = el.querySelector('svg');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.querySelector('circle')).not.toBeNull();
  });

  it('singular para um carro', async () => {
    await setup(of(1), [item('v1', true)]);
    expect(banner()?.textContent).toContain('1 carro sem RENAVAM ou UF:');
  });

  it('sem carro faltando, não há aviso', async () => {
    await setup(of(0), [item('v1', false)]);
    expect(banner()).toBeNull();
  });

  it('contagem que falhou: sem aviso e sem toast (o erro é reivindicado)', async () => {
    vi.useFakeTimers();
    const error = new HttpErrorResponse({ status: 404, error: { message: 'x' } });
    await setup(throwError(() => error), [item('v1', false)]);
    expect(banner()).toBeNull();
    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('"Ver só esses" recarrega com missingDetranData=true; "Mostrar todos" volta', async () => {
    await setup(of(3), [item('v1', true)]);
    expect(listSpy.mock.calls[0][0].missingDetranData).toBeUndefined();

    toggle().click();
    fixture.detectChanges();
    expect(listSpy.mock.calls.at(-1)![0]).toMatchObject({ missingDetranData: true, page: 0 });
    expect(toggle().textContent?.trim()).toBe('Mostrar todos');
    expect(toggle().getAttribute('aria-pressed')).toBe('true');

    toggle().click();
    fixture.detectChanges();
    expect(listSpy.mock.calls.at(-1)![0].missingDetranData).toBeUndefined();
    expect(toggle().textContent?.trim()).toBe('Ver só esses');
  });

  it('modo Vendidos esconde o aviso e desliga o recorte', async () => {
    await setup(of(3), [item('v1', true)]);
    toggle().click();
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { onSoldFilterChange: (s: boolean) => void })
      .onSoldFilterChange(true);
    fixture.detectChanges();
    expect(banner()).toBeNull();
    expect(listSpy.mock.calls.at(-1)![0]).toMatchObject({ sold: true });
    expect(listSpy.mock.calls.at(-1)![0].missingDetranData).toBeUndefined();
  });

  it('chip laranja "Falta dado para consultar" só no carro com dado faltando', async () => {
    await setup(of(1), [item('v1', true), item('v2', false), item('v3')]);
    const chips = fixture.nativeElement.querySelectorAll('[data-detran-missing-chip]');
    expect(chips.length).toBe(1);
    expect(chips[0].textContent.trim()).toBe('Falta dado para consultar');
    expect(chips[0].className).toContain('bg-primary-50');
  });

  it('carro vendido nunca acende o chip, mesmo se o dado chegar marcado', async () => {
    await setup(of(0), [item('v9', true, true)]);
    expect(fixture.nativeElement.querySelectorAll('[data-detran-missing-chip]').length).toBe(0);
  });
});
